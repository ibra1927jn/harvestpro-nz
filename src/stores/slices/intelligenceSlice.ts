/**
 * intelligenceSlice - Stats & Payroll
 *
 * Recalculates payroll estimates and harvest stats. Sin avisos de descansos: se
 * calculaban con 120 minutos seguidos fijos, porque nadie apunta los de 10 min.
 * Reads crew, buckets, and settings from global state via get().
 */
import { StateCreator } from 'zustand';
import type { HarvestStoreState, IntelligenceSlice, HarvestStats } from '../storeTypes';
import { computeKPIs, computePerPicker, shiftHours } from '@/services/harvestMetrics';
import { bucketsToTons } from '@/services/harvestMetrics/buckets';
import { selectPresentPickers } from '@/services/harvestMetrics/roster';
import type { BucketRecord } from '@/types';

// --- Default State ---
const defaultStats: HarvestStats = {
    totalBuckets: 0,
    payEstimate: 0,
    tons: 0,
    velocity: 0,
    goalVelocity: 0,
    binsFull: 0,
};

// --- Slice Creator ---
export const createIntelligenceSlice: StateCreator<
    HarvestStoreState,
    [],
    [],
    IntelligenceSlice
> = (set, get) => ({
    contractsStatus: 'loading',
    payroll: { totalPiece: 0, totalMinimum: 0, finalTotal: 0 },
    notifications: [],
    stats: defaultStats,

    recalculateIntelligence: () => {
        const state = get();
        const { crew, settings } = state;
        // Una sola hora para todo el recálculo: antes se formateaba 4-5 veces por persona
        const now = new Date();

        // 1. Pago estimado de hoy — MISMO cálculo que Análisis/Payroll (pay.ts):
        //    horas del fichaje (descanso no pagado), plus de festivo y complemento
        //    al mínimo (o a la tarifa de su contrato) por día.
        //    Cubetas: las del servidor + las escaneadas aquí que aún no han subido (las rechazadas no cuentan).
        const activeCrew = crew.filter(p => p.status !== 'archived');
        const pendingLocal: BucketRecord[] = state.buckets
            .filter(b => !b.synced && !b.failed)
            .map(b => ({
                id: b.id, picker_id: b.picker_id, bin_id: '', timestamp: b.timestamp,
                scanned_at: b.timestamp, quality_grade: b.quality_grade, orchard_id: b.orchard_id,
            }));
        const perPicker = computePerPicker(activeCrew, [...state.bucketRecords, ...pendingLocal], settings, now, state.contractRates);
        const metricsById = new Map(perPicker.map(m => [m.pickerId, m]));

        const kpis = computeKPIs(perPicker);
        const payroll = {
            totalPiece: kpis.totalPieceRate,
            totalMinimum: kpis.minWageTopUp,
            finalTotal: kpis.totalLabour,
        };

        // 2. Sync stats — totalBuckets y presentCount se derivan aquí para que
        //    todo el estado de inteligencia quede en un único lugar consistente.
        //    bucketRecords = baldes del servidor (hoy); buckets = ScannedBucket del scanner local
        // Cubetas = las mismas del panel (escaneos válidos, sin rechazos ni duplicar
        // los escaneos locales ya sincronizados). Presentes = pickers fichados hoy.
        const totalBuckets = kpis.totalBins;
        const presentCount = selectPresentPickers(crew).length;
        const tons = bucketsToTons(totalBuckets);

        // 3. Cubetas y horas de hoy de CADA persona, calculadas aquí una vez. Todas
        //    las pantallas que leen picker.total_buckets_today / picker.hours ven
        //    lo mismo que el panel y la nómina (antes: contador de BD siempre a 0).
        let crewChanged = false;
        const enrichedCrew = crew.map(p => {
            const m = metricsById.get(p.id);
            const bins = m?.bins ?? 0;
            const hrs = m?.hoursWorked ?? shiftHours({
                checkIn: p.check_in, checkOut: p.check_out,
                breakStart: p.break_start, breakMinutes: p.break_minutes, now,
            }).hours;
            if (p.total_buckets_today === bins && p.hours === hrs) return p;
            crewChanged = true;
            return { ...p, total_buckets_today: bins, hours: hrs };
        });

        set({
            ...(crewChanged ? { crew: enrichedCrew } : {}),
            payroll,
            presentCount,
            stats: {
                ...state.stats,
                totalBuckets,
                tons,
                payEstimate: payroll.finalTotal,
            },
        });
    },
});
