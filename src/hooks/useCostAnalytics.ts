/**
 * useCostAnalytics — Data loading and cost calculations for CostAnalyticsView
 *
 * KPIs del día: desde useHarvestMetrics (misma fuente que DashboardView — Zustand store).
 * Tendencia histórica (7 días): getDailyTrendsV2 desde bucket_records (NZ timezone-aware).
 */
import { useState, useEffect, useMemo } from 'react';
import { useTranslation } from '@/i18n';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { PickerBreakdown } from '@/services/payroll.service';
import { analyticsService } from '@/services/analytics.service';
import { TrendDataPoint, DayMeta } from '@/components/charts/TrendLineChart';
import { logger } from '@/utils/logger';
import { useHarvestMetrics } from '@/hooks/useHarvestMetrics';
import { round2 } from '@/services/harvestMetrics/pay';
import type { PickerMetrics } from '@/services/harvestMetrics';
import { addDaysYMD, todayNZST } from '@/utils/nzst';

/** Lo que enseña la pantalla de cada persona. `hourly_rate` = su mínimo por hora hoy */
const breakdownOf = (m: PickerMetrics): PickerBreakdown => ({
    picker_id: m.pickerId,
    picker_name: m.pickerName,
    buckets: m.bins,
    hours_worked: m.hoursWorked,
    piece_rate_earnings: m.pieceRateEarnings,
    holiday_premium: m.holidayPremium,
    hourly_rate: m.minWage,
    minimum_required: round2(m.hoursWorked * m.minWage),
    top_up_required: m.topUp,
    total_earnings: m.earned,
    is_below_minimum: m.topUp > 0,
});

export interface TeamCost {
    teamLeader: string;
    teamLeaderId: string;
    pickers: number;
    totalBuckets: number;
    totalHours: number;
    totalEarnings: number;
    costPerBin: number;
}

export function useCostAnalytics() {
    const { locale, t } = useTranslation();
    const orchardId = useHarvestStore(s => s.orchard?.id);
    const settings = useHarvestStore(s => s.settings);
    const crew = useHarvestStore(s => s.crew);
    const openPickerProfile = useHarvestStore(s => s.openPickerProfile);
    const contracts = useHarvestStore(s => s.contractRates);
    const contractsPending = useHarvestStore(s => s.contractsStatus === 'loading');

    // KPIs del día desde la fuente única de verdad (Zustand store, no Edge Function)
    const { kpis, perPicker, perTeam, efficiency } = useHarvestMetrics();

    const [isLoading, setIsLoading] = useState(true);
    const [costTrend, setCostTrend] = useState<TrendDataPoint[]>([]);
    const [selectedDayMeta, setSelectedDayMeta] = useState<DayMeta | null>(null);
    // La tendencia no se pudo leer: se dice, no «sin datos»
    const [trendFailed, setTrendFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);

    const breakEven = settings?.piece_rate;

    // Los ajustes de pago que necesita la tendencia (precio y mínimo; los precios
    // de cada día los carga getDailyPay desde piece_rates)
    const pieceRate = settings?.piece_rate;
    const minWageRate = settings?.min_wage_rate;
    const minWageHistory = settings?.min_wage_history;

    // Tendencia histórica 7 días — sólo este fetch sigue siendo async.
    // Coste por cubeta de cada día = pago del día (complemento incluido) / cubetas,
    // con el mismo cálculo que la nómina (getDailyPay). Sin ajustes de pago aún
    // cargados no se pide nada: el gráfico enseña su estado vacío. Con los contratos
    // aún en camino se espera: son miles de cubetas y se bajaban dos veces.
    useEffect(() => {
        if (!orchardId || pieceRate === undefined || minWageRate === undefined) { setIsLoading(false); return; }
        if (contractsPending) return;
        let cancelled = false;
        setIsLoading(true);

        const load = async () => {
            const endDateNZ = todayNZST();
            const startDateNZ = addDaysYMD(endDateNZ, -6);
            const trends = await analyticsService.getDailyTrendsV2(
                orchardId, startDateNZ, endDateNZ, pieceRate,
                { piece_rate: pieceRate, min_wage_rate: minWageRate, min_wage_history: minWageHistory, contracts },
            );
            if (cancelled) return;
            setTrendFailed(false);
            // La etiqueta del eje es el día de la semana en el idioma de la app; la fecha va en meta
            const weekdayFmt = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'Pacific/Auckland' });
            setCostTrend(trends.costPerBin.map(p => ({
                ...p,
                label: p.meta?.date === endDateNZ ? t('dashboard.wage.today') : weekdayFmt.format(new Date(`${p.label}T12:00:00+12:00`)),
            })));
        };
        load()
            .catch(e => {
                logger.warn('[CostAnalytics] Trends failed:', e);
                if (!cancelled) setTrendFailed(true);
            })
            .finally(() => { if (!cancelled) setIsLoading(false); });
        return () => { cancelled = true; };
    }, [orchardId, locale, t, pieceRate, minWageRate, minWageHistory, contracts, contractsPending, attempt]);

    // Mapear PickerMetrics → PickerBreakdown para compatibilidad con UI existente
    const pickers = useMemo<PickerBreakdown[]>(() => perPicker.map(breakdownOf), [perPicker]);

    // Aggregates — desde kpis (ya computados por el hook)
    const totalBuckets = kpis.totalBins;
    const totalEarnings = kpis.totalLabour;
    const totalPieceRate = kpis.totalPieceRate;
    const totalTopUp = kpis.minWageTopUp;
    const totalHolidayPremium = kpis.holidayPremium;
    const costPerBin = kpis.costPerBin;

    // Team costs — desde perTeam (ya computado por el hook)
    const teamCosts = useMemo<TeamCost[]>(() =>
        perTeam.map(team => ({
            teamLeader: team.teamLeaderName ?? t('panel.picker.unassigned'),
            teamLeaderId: team.teamLeaderId,
            pickers: team.pickerCount,
            totalBuckets: team.totalBins,
            totalHours: team.totalHours,
            totalEarnings: team.totalEarnings,
            costPerBin: team.costPerBin,
        })),
        [perTeam, t]
    );

    // Efficiency ranking — desde efficiency (ya ordenado por el hook)
    const sortedByEfficiency = useMemo<PickerBreakdown[]>(() => efficiency.map(breakdownOf), [efficiency]);

    const maxCostPerBin = Math.max(...teamCosts.map(t => t.costPerBin), costPerBin || 1);

    const openProfile = (pickerId: string) => {
        const picker =
            crew.find(c => c.picker_id === pickerId) ||
            crew.find(c => c.id === pickerId);
        if (picker) {
            openPickerProfile(picker.id);
        } else {
            openPickerProfile(pickerId);
        }
    };

    return {
        isLoading, pickers, costTrend, selectedDayMeta, setSelectedDayMeta,
        trendFailed, retryTrend: () => setAttempt(n => n + 1),
        breakEven, totalBuckets, totalEarnings, totalPieceRate, totalHolidayPremium, totalTopUp, costPerBin,
        teamCosts, sortedByEfficiency, maxCostPerBin, openProfile,
    };
}
