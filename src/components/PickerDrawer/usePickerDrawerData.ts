/**
 * usePickerDrawerData — Fuente única de datos para el PickerDrawer.
 *
 * Los metrics de "hoy" vienen de useHarvestMetrics().perPicker — MISMA fuente que
 * Dashboard Top 10 y Analytics. Garantiza paridad de números en todos los entry points.
 *
 * El historial (14 días) se obtiene async via picker-history.service.
 */
import { useMemo, useState, useEffect, useCallback } from 'react';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { useHarvestMetrics } from '@/hooks/useHarvestMetrics';
import { pickerHistoryService, type PickerHistory } from '@/services/picker-history.service';
import { logger } from '@/utils/logger';
import type { Picker } from '@/types';
import { PAY_RULES } from '@/services/harvestMetrics/pay';
import { computePerPicker, type PickerMetrics } from '@/services/harvestMetrics';
import { useTodayPieceRate } from '@/hooks/useTodayPieceRate';
import { rowOfPerson } from '@/services/harvestMetrics/rowTeams';

export interface PickerTodayData {
    bins: number;
    hoursWorked: number;
    earned: number;
    pieceRateEarnings: number;
    /** Plus de festivo; cubetas + plus + complemento = ganado */
    holidayPremium: number;
    topUp: number;
    costPerBin: number;
    /** true cuando el picker no tiene scans hoy (muestra empty state en lugar de ceros) */
    empty: boolean;
}

export interface PickerDrawerData {
    picker: Picker | undefined;
    today: PickerTodayData;
    history: PickerHistory | null;
    isHistoryLoading: boolean;
    /** No se pudo leer el historial: no es «sin historial» */
    historyFailed: boolean;
    reloadHistory: () => void;
    /** Pago y cubetas de hoy de toda la plantilla (el panel de un team leader usa los de su equipo) */
    perPicker: PickerMetrics[];
    role: 'picker' | 'team_leader' | 'runner';
    /** Mínimo por hora de ESTA persona hoy: empresa, legal o su contrato */
    minWage: number;
    pieceRate: number;
}

/**
 * Hook centralizado de datos para el PickerDrawer.
 * Recibe el pickerId (nullable) y retorna todos los datos necesarios para renderizar.
 */
export function usePickerDrawerData(pickerId: string | null): PickerDrawerData {
    const metrics = useHarvestMetrics();
    const crew = useHarvestStore(s => s.crew);
    const rowAssignments = useHarvestStore(s => s.rowAssignments);
    const settings = useHarvestStore(s => s.settings);
    const orchardId = useHarvestStore(s => s.orchard?.id);
    const orchardName = useHarvestStore(s => s.orchard?.name ?? null);

    const [history, setHistory] = useState<PickerHistory | null>(null);
    const [isHistoryLoading, setIsHistoryLoading] = useState(false);
    const [historyFailed, setHistoryFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const reloadHistory = useCallback(() => setAttempt(n => n + 1), []);

    // Fetch history async cuando cambia el picker seleccionado
    useEffect(() => {
        // Lo de la persona anterior no se queda mientras llega (ni si llega tarde)
        setHistory(null);
        setHistoryFailed(false);
        if (!pickerId || !orchardId) return;
        let current = true;
        setIsHistoryLoading(true);
        pickerHistoryService
            .getPickerHistory(pickerId, orchardId, 14, orchardName ?? undefined)
            .then(data => { if (current) setHistory(data); })
            .catch((e: unknown) => {
                logger.error('[usePickerDrawerData] history fetch failed', e);
                if (current) setHistoryFailed(true);
            })
            .finally(() => { if (current) setIsHistoryLoading(false); });
        return () => { current = false; };
    }, [pickerId, orchardId, orchardName, attempt]);

    const picker = useMemo(
        () => (pickerId ? crew.find(c => c.id === pickerId) : undefined),
        [crew, pickerId]
    );

    // Precio de HOY de la variedad de su fila, la misma en que se apuntan sus cubetas (o el general)
    const { rate: pieceRate } = useTodayPieceRate(picker && rowOfPerson(rowAssignments, picker));

    const pickerMetrics = useMemo(
        () => metrics.perPicker.find(p => p.pickerId === pickerId),
        [metrics.perPicker, pickerId]
    );
    // Team leader y runner no están en perPicker: sus horas, con las mismas reglas (salida, descanso, dos turnos)
    const staffHours = useMemo(
        () => picker?.role && picker.role !== 'picker'
            ? computePerPicker([{ ...picker, role: 'picker' }], [], settings, metrics.now)[0]?.hoursWorked ?? 0
            : 0,
        [picker, settings, metrics.now]
    );

    const today: PickerTodayData = useMemo(() => {
        if (!pickerMetrics) {
            return {
                bins: 0,
                hoursWorked: staffHours,
                earned: 0,
                pieceRateEarnings: 0,
                holidayPremium: 0,
                topUp: 0,
                costPerBin: 0,
                empty: true,
            };
        }
        return {
            bins: pickerMetrics.bins,
            hoursWorked: pickerMetrics.hoursWorked,
            earned: pickerMetrics.earned,
            pieceRateEarnings: pickerMetrics.pieceRateEarnings,
            holidayPremium: pickerMetrics.holidayPremium,
            topUp: pickerMetrics.topUp,
            costPerBin: pickerMetrics.costPerBin,
            empty: false,
        };
    }, [pickerMetrics, staffHours]);

    const rawRole = picker?.role ?? 'picker';
    const role: 'picker' | 'team_leader' | 'runner' =
        rawRole === 'team_leader' || rawRole === 'runner' ? rawRole : 'picker';

    const minWage = pickerMetrics?.minWage ?? Math.max(settings?.min_wage_rate ?? 0, PAY_RULES.minWageFloor);

    return {
        picker,
        today,
        history,
        isHistoryLoading,
        historyFailed,
        reloadHistory,
        perPicker: metrics.perPicker,
        role,
        minWage,
        pieceRate,
    };
}
