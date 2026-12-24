/**
 * useWeeklyReport — Datos y cálculos para WeeklyReportView
 *
 * KPIs del día (totalBuckets, totalEarnings, costPerBin) provienen
 * de weeklySeries → computePerPicker + computeKPIs para garantizar
 * paridad exacta con el tab Analytics (useHarvestMetrics).
 *
 * Pago y horas: Edge Function calculate-payroll; si falla, el mismo cálculo
 * (pay.ts, complemento por día) en el cliente. Gráficos: analyticsService.
 */
import { useState, useEffect, useMemo } from 'react';
import { translate, useTranslation } from '@/i18n';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { payrollService, PickerBreakdown } from '@/services/payroll.service';
import { analyticsService } from '@/services/analytics.service';
import { addDaysYMD, startOfWeekNZ, nzMidnight, nzEndOfDay, todayNZST } from '@/utils/nzst';
import { dailyTotals } from '@/utils/weeklyReportDays';
import { TrendDataPoint, DayMeta } from '@/components/charts/TrendLineChart';
import { logger } from '@/utils/logger';
import { Picker } from '@/types';
import { supabase } from '@/services/supabase';
import { attendanceRowOf, payForRange, pieceRateOn, nzDateOf, PAY_RULES, type ContractRates, type DailyPieceRate } from '@/services/harvestMetrics';
import { companyMinWageOn, contractRateOn, minWageFloorOn, paidByTheHour, round2, type PastRate, type PayDay } from '@/services/harvestMetrics/pay';
import { tonsToBuckets } from '@/services/harvestMetrics/buckets';
import { pieceRatesRepository } from '@/repositories/piece-rates.repository';
import { contractRatesByPerson, getContractRates } from '@/repositories/pay-rates.repository';
import { findTeamLeader } from '@/services/harvestMetrics/roster';
import { fetchAllRows } from '@/utils/fetchAllRows';

export interface TeamRanking {
    /** null = sin team leader */
    leaderId: string | null;
    name: string;
    buckets: number;
    hours: number;
    earnings: number;
    count: number;
    bpa: number;
}

export interface WeeklyReportData {
    // Raw data
    pickers: PickerBreakdown[];
    binsTrend: TrendDataPoint[];
    workforceTrend: TrendDataPoint[];
    isLoading: boolean;
    /** No se pudo leer el pago de la semana, o los gráficos: se dice, no se enseñan ceros */
    payFailed: boolean;
    trendsFailed: boolean;
    retry: () => void;

    // Aggregations
    totalBuckets: number;
    totalHours: number;
    totalEarnings: number;
    avgBPA: number;
    costPerBin: number;
    dailyBinTarget: number | undefined;

    // Team data
    teamRankings: TeamRanking[];

    // Day detail
    selectedDayMeta: DayMeta | null;
    setSelectedDayMeta: React.Dispatch<React.SetStateAction<DayMeta | null>>;

    // Export state
    showExportModal: boolean;
    setShowExportModal: React.Dispatch<React.SetStateAction<boolean>>;

    // Context
    orchard: { id: string; name?: string; total_rows?: number } | null;
    crew: Picker[];

    // Actions
    openProfile: (pickerId: string) => void;
}

interface WeekAttendanceRow {
    picker_id: string;
    orchard_id?: string | null;
    date: string;
    check_in: string | null;
    check_out: string | null;
    break_start?: string | null;
    break_minutes?: number | null;
    corrected_at?: string | null;
}

interface WeekBucketRow {
    picker_id: string;
    orchard_id?: string | null;
    variety?: string | null;
    scanned_at: string;
    quality_grade?: string | null;
}

/** Desglose semanal por picker con el cálculo único (complemento por día). */
export function buildWeekBreakdown(params: {
    attendance: ReadonlyArray<WeekAttendanceRow>;
    buckets: ReadonlyArray<WeekBucketRow>;
    crew: ReadonlyArray<Pick<Picker, 'id' | 'name'> & Partial<Pick<Picker, 'role'>>>;
    pieceRate: number;
    minWage: number;
    /** Mínimos anteriores: cada día, el que valía */
    minWageHistory?: ReadonlyArray<PastRate> | null;
    /** Precios por día (piece_rates) del rango; sin ellos, pieceRate */
    dailyRates?: ReadonlyArray<DailyPieceRate>;
    contracts?: ContractRates;
    /** Días que se cuentan. Los datos traen uno más por cada lado: un turno de noche acaba al día siguiente */
    range?: { from: string; to: string };
    now?: Date;
}): PickerBreakdown[] {
    const dailyRates = params.dailyRates ?? [];
    const company = [{ min_wage_rate: params.minWage, min_wage_history: params.minWageHistory }];
    const minWage = (pickerId: string, date: string) => Math.max(companyMinWageOn(company, date), minWageFloorOn(date), contractRateOn(params.contracts?.get(pickerId) ?? [], date));
    const rows = payForRange({
        // Igual que nómina (tope de 14 h salvo corrección posterior a la salida)
        attendance: params.attendance.map(attendanceRowOf),
        buckets: params.buckets.map(b => ({
            pickerId: b.picker_id,
            scannedAt: b.scanned_at,
            qualityGrade: b.quality_grade,
            orchardId: b.orchard_id,
            variety: b.variety,
            // Precio del día de la cubeta: un cambio de hoy no reescribe el lunes
            pieceRate: pieceRateOn(dailyRates, b.orchard_id, b.variety, nzDateOf(b.scanned_at), params.pieceRate),
        })),
        pieceRate: params.pieceRate,
        minWage,
        now: params.now,
    });
    const { range } = params;
    return rows.flatMap(r => {
        const days = range ? r.dayDetails.filter(d => d.date >= range.from && d.date <= range.to) : r.dayDetails;
        if (days.length === 0) return [];
        const sum = (of: (d: PayDay) => number) => days.reduce((s, d) => round2(s + of(d)), 0);
        const hours = sum(d => d.hours);
        const pieceEarnings = sum(d => d.pieceEarnings);
        const person = params.crew.find(c => c.id === r.pickerId);
        return [{
            picker_id: r.pickerId,
            picker_name: person?.name || translate('common.unknown'),
            buckets: sum(d => d.buckets),
            hours_worked: hours,
            piece_rate_earnings: pieceEarnings,
            holiday_premium: sum(d => d.holidayPremium),
            hourly_rate: hours > 0 ? round2(pieceEarnings / hours) : 0,
            minimum_required: sum(d => d.hours * minWage(r.pickerId, d.date) * (d.isPublicHoliday ? PAY_RULES.publicHolidayMultiplier : 1)),
            top_up_required: sum(d => d.topUp),
            total_earnings: sum(d => d.total),
            is_below_minimum: days.some(d => d.belowMinimum),
            hourly: paidByTheHour(person?.role),
            estimated_days: days.filter(d => d.estimated).length,
            days,
        }];
    });
}

/** Totales de la semana a partir del desglose por picker. */
export function summarizeBreakdown(pickers: ReadonlyArray<PickerBreakdown>) {
    let hours = 0, earnings = 0, buckets = 0;
    for (const p of pickers) {
        hours = round2(hours + p.hours_worked);
        earnings = round2(earnings + p.total_earnings);
        buckets += p.buckets;
    }
    return {
        paidBuckets: buckets,
        totalHours: hours,
        totalEarnings: earnings,
        costPerBin: buckets > 0 ? round2(earnings / buckets) : 0,
        avgBPA: hours > 0 ? Math.round((buckets / hours) * 10) / 10 : 0,
    };
}

/** Reparto por team leader (por su id: dos pueden llamarse igual), el de más cubetas por hora primero */
export function rankTeams(
    pickers: ReadonlyArray<Pick<PickerBreakdown, 'picker_id' | 'buckets' | 'hours_worked' | 'total_earnings'>>,
    crew: Array<Pick<Picker, 'id' | 'name'> & Partial<Picker>>,
    noLeader: string,
): TeamRanking[] {
    const teams = new Map<string | null, TeamRanking>();
    for (const p of pickers) {
        // picker_breakdown.picker_id es el id de la persona (UUID), no su código
        const leader = findTeamLeader(crew as Picker[], crew.find(c => c.id === p.picker_id) as Picker | undefined);
        const leaderId = leader?.id ?? null;
        const team = teams.get(leaderId) ?? { leaderId, name: leader?.name ?? noLeader, buckets: 0, hours: 0, earnings: 0, count: 0, bpa: 0 };
        teams.set(leaderId, {
            ...team,
            buckets: team.buckets + p.buckets,
            hours: round2(team.hours + p.hours_worked),
            earnings: round2(team.earnings + p.total_earnings),
            count: team.count + 1,
        });
    }
    return [...teams.values()]
        .map(team => ({ ...team, bpa: team.hours > 0 ? team.buckets / team.hours : 0 }))
        .sort((a, b) => b.bpa - a.bpa);
}

export function useWeeklyReport(): WeeklyReportData {
    const { t, locale } = useTranslation();
    const orchardId = useHarvestStore(s => s.orchard?.id);
    const orchard = useHarvestStore(s => s.orchard);
    const settings = useHarvestStore(s => s.settings);
    const crew = useHarvestStore(s => s.crew);
    const openPickerProfile = useHarvestStore(s => s.openPickerProfile);

    // «Daily Target (tons)» de Ajustes ya es por día
    const dailyBinTarget = settings?.target_tons ? tonsToBuckets(settings.target_tons) : undefined;

    const [pickers, setPickers] = useState<PickerBreakdown[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [payFailed, setPayFailed] = useState(false);
    const [trendsFailed, setTrendsFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [binsTrend, setBinsTrend] = useState<TrendDataPoint[]>([]);
    const [workforceTrend, setWorkforceTrend] = useState<TrendDataPoint[]>([]);
    const [selectedDayMeta, setSelectedDayMeta] = useState<DayMeta | null>(null);
    const [showExportModal, setShowExportModal] = useState(false);

    useEffect(() => {
        // Lo que llegue tarde de otro huerto no pisa el de la pantalla
        let cancelled = false;
        const load = async () => {
            if (!orchardId) { setIsLoading(false); return; }
            setIsLoading(true);
            setPayFailed(false);
            setTrendsFailed(false);
            setSelectedDayMeta(null);
            // Si una de las dos lecturas falla, que no quede lo del huerto anterior
            setPickers([]);
            setBinsTrend([]);
            setWorkforceTrend([]);
            const payrollPromise = payrollService.calculateThisWeek(orchardId)
                .then(result => { if (!cancelled) setPickers(result.picker_breakdown); })
                .catch(async (e) => {
                    logger.warn('[WeeklyReport] Payroll edge function failed — activating client-side fallback:', e);
                    try {
                        // Fallback: mismo cálculo que la Edge Function (pay.ts), día a día.
                        const range = { from: startOfWeekNZ(), to: todayNZST() };
                        const readFrom = addDaysYMD(range.from, -1);
                        const readTo = addDaysYMD(range.to, 1);

                        const [bucketRows, attendanceRows, dailyRates, contracts] = await Promise.all([
                            fetchAllRows<WeekBucketRow>((from, to) => supabase
                                .from('bucket_records')
                                .select('picker_id, orchard_id, variety, scanned_at, quality_grade')
                                .eq('orchard_id', orchardId)
                                .is('deleted_at', null)
                                .gte('scanned_at', nzMidnight(readFrom))
                                .lte('scanned_at', nzEndOfDay(readTo))
                                // (scanned_at, id): el índice ya da el orden, sin reordenar la semana en cada página
                                .order('scanned_at')
                                .order('id')
                                .range(from, to)),
                            fetchAllRows<WeekAttendanceRow>((from, to) => supabase
                                .from('daily_attendance')
                                .select('picker_id, orchard_id, date, check_in, check_out, break_start, break_minutes, corrected_at')
                                .eq('orchard_id', orchardId)
                                .is('deleted_at', null)
                                .gte('date', readFrom)
                                .lte('date', readTo)
                                .order('id')
                                .range(from, to)),
                            pieceRatesRepository.loadRange(readFrom, readTo, orchardId),
                            getContractRates(),
                        ]);
                        if (cancelled) return;

                        const breakdown = buildWeekBreakdown({
                            attendance: attendanceRows,
                            buckets: bucketRows,
                            crew,
                            pieceRate: settings?.piece_rate ?? 6.5,
                            minWage: settings?.min_wage_rate ?? 0,
                            minWageHistory: settings?.min_wage_history,
                            dailyRates,
                            contracts: contractRatesByPerson(contracts),
                            range,
                        });
                        setPickers(breakdown);
                        logger.info(`[WeeklyReport] Client-side fallback: ${breakdown.length} pickers computed`);
                    } catch (fallbackErr) {
                        logger.error('[WeeklyReport] Both edge function and fallback failed:', fallbackErr);
                        if (!cancelled) setPayFailed(true);
                    }
                });
            const trendsPromise = (async () => {
                // Formateador de weekday localizado para convertir 'YYYY-MM-DD' → 'Mon', 'Lun', etc.
                // new Date(date + 'T00:00:00Z') = medianoche UTC = mediodía NZ NZST (UTC+12) → día NZ correcto.
                const weekdayFmt = new Intl.DateTimeFormat(locale, {
                    timeZone: 'Pacific/Auckland',
                    weekday: 'short',
                });
                const trends = await analyticsService.getDailyTrendsV2(orchardId, startOfWeekNZ(), todayNZST());
                if (cancelled) return;

                const applyLabel = <T extends { label: string }>(pts: T[]) =>
                    pts.map(p => ({ ...p, label: weekdayFmt.format(new Date(p.label + 'T00:00:00Z')) }));
                setBinsTrend(applyLabel(trends.totalBins));
                setWorkforceTrend(applyLabel(trends.workforceSize));

            })().catch(e => {
                logger.warn('[WeeklyReport] Trends failed:', e);
                if (!cancelled) setTrendsFailed(true);
            });
            await Promise.allSettled([payrollPromise, trendsPromise]);
            if (!cancelled) setIsLoading(false);
        };
        load();
        return () => { cancelled = true; };
    // crew y settings NO son dependencias intencionales: el re-fetch solo debe dispararse
    // cuando cambia el orchard o el idioma. El fallback usa crew/settings del momento de
    // la llamada (stale closure aceptable — crew ya está hidratado cuando el fallback activa).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [orchardId, locale, attempt]);

    // KPIs semanales. Cubetas: las del gráfico (getDailyTrendsV2).
    // Horas, pago y coste por cubeta: suma del desglose por picker, calculado
    // día a día con pay.ts (incluye el complemento al mínimo).
    const { paidBuckets, totalHours, totalEarnings, costPerBin, avgBPA } = useMemo(
        () => summarizeBreakdown(pickers),
        [pickers],
    );
    const totalBuckets = useMemo(
        () => trendsFailed ? paidBuckets : binsTrend.reduce((sum, pt) => sum + pt.value, 0),
        [binsTrend, trendsFailed, paidBuckets],
    );

    // Al tocar un día: su coste por cubeta y su complemento, los de la nómina
    const dayPay = useMemo(() => new Map(dailyTotals(pickers).map(d => [d.date, d])), [pickers]);
    const [binsWithPay, workforceWithPay] = useMemo(() => [binsTrend, workforceTrend].map(points => points.map(p => {
        const d = dayPay.get(p.meta?.date ?? '');
        return d ? { ...p, meta: { ...p.meta, topUpCost: d.topUp, ...(d.buckets > 0 ? { costPerBin: round2(d.total / d.buckets) } : {}) } } : p;
    })), [binsTrend, workforceTrend, dayPay]);

    const teamRankings = useMemo(() => rankTeams(pickers, crew, t('panel.picker.unassigned')), [pickers, crew, t]);

    const openProfile = (pickerId: string) => {
        // bucket_records.picker_id == pickers.id (UUID) — mismo ID que espera openPickerProfile
        openPickerProfile(pickerId);
    };

    return {
        pickers, binsTrend: binsWithPay, workforceTrend: workforceWithPay, isLoading,
        payFailed, trendsFailed, retry: () => setAttempt(n => n + 1),
        totalBuckets, totalHours, totalEarnings, avgBPA, costPerBin, dailyBinTarget,
        teamRankings,
        selectedDayMeta, setSelectedDayMeta,
        showExportModal, setShowExportModal,
        orchard, crew,
        openProfile,
    };
}
