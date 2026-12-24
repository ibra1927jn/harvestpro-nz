/**
 * useLogistics — Data loading + realtime for the LogisticsDept page
 *
 * Extracts data fetching and Supabase Realtime subscriptions from
 * LogisticsDept.tsx following the usePayroll pattern.
 */
import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/services/supabase';
import {
    fetchLogisticsSummary, fetchFleet, fetchBinInventory,
    fetchTransportRequests, fetchTransportHistory,
    type LogisticsSummary, type Tractor, type BinInventory,
    type TransportRequest, type TransportLog
} from '@/services/logistics-dept.service';
import { savedCopyAt } from '@/services/savedCopy';
import { logger } from '@/utils/logger';
import { reloadWhenLiveAgain } from '@/utils/liveAgain';

/** Espera para juntar varios cambios de realtime en una recarga */
export const LOGISTICS_REFRESH_DEBOUNCE_MS = 2000;

type LogisticsPart = 'requests' | 'fleet' | 'bins';
type ReadPart = LogisticsPart | 'summary';
/** De qué tablas sale cada parte (para saber si la contestó la copia del móvil) */
const TABLES: Record<ReadPart, string[]> = {
    fleet: ['fleet_vehicles'], bins: ['bins'], requests: ['transport_requests'], summary: ['bins', 'fleet_vehicles', 'transport_requests'],
};
/** 'failed' = no se ha podido leer nunca (vacío no es «no hay»); 'stale' = se ve lo último leído */
type PartStatus = Partial<Record<ReadPart, 'ok' | 'stale' | 'failed'>>;

export interface UseLogisticsResult {
    summary: LogisticsSummary;
    tractors: Tractor[];
    bins: BinInventory[];
    requests: TransportRequest[];
    history: TransportLog[];
    isLoading: boolean;
    /** La última carga falló en algo: lo que se ve es lo último que se pudo leer */
    loadFailed: boolean;
    /** Cómo fue la última lectura de cada parte (requests incluye el historial) */
    status?: PartStatus;
    /** Entre lo que falló están las solicitudes o los viajes de hoy: sin ellos no hay resumen */
    requestsFailed: boolean;
    reload: () => Promise<void>;
    /** Vuelve a leer flota y resumen (tras guardar un vehículo) */
    refreshFleet: () => Promise<void>;
    /** Vuelve a leer bins y resumen (tras cambiar un bin) */
    refreshBins: () => Promise<void>;
}

export function useLogistics(): UseLogisticsResult {
    const [summary, setSummary] = useState<LogisticsSummary>({
        fullBins: 0, emptyBins: 0, activeTractors: 0, pendingRequests: 0, binsInTransit: 0,
    });
    const [tractors, setTractors] = useState<Tractor[]>([]);
    const [bins, setBins] = useState<BinInventory[]>([]);
    const [requests, setRequests] = useState<TransportRequest[]>([]);
    const [history, setHistory] = useState<TransportLog[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    const [status, setStatus] = useState<PartStatus>({});
    const loadFailed = Object.values(status).some(s => s !== 'ok');

    /**
     * Carga lo pedido y pinta lo que llegó. Lo que falla (sin cobertura) se queda
     * como estaba: una lista vacía parecería que no hay flota ni solicitudes.
     */
    const load = useCallback(async (want: Partial<Record<LogisticsPart, boolean>>) => {
        const jobs: [ReadPart, Promise<unknown>][] = [['summary', fetchLogisticsSummary().then(setSummary)]];
        if (want.fleet) jobs.push(['fleet', fetchFleet().then(setTractors)]);
        if (want.bins) jobs.push(['bins', fetchBinInventory().then(setBins)]);
        // Una solicitud completada pasa al historial: van juntos
        if (want.requests) jobs.push(['requests', Promise.all([
            fetchTransportRequests().then(setRequests),
            fetchTransportHistory().then(setHistory),
        ])]);
        const results = await Promise.all(jobs.map(async ([part, job]) => {
            try {
                await job;
                return [part, true] as const;
            } catch (err) {
                logger.warn(`[Logistics] Failed to load ${part}:`, err);
                return [part, false] as const;
            }
        }));
        setStatus(prev => {
            const next = { ...prev };
            for (const [part, ok] of results) next[part] = ok ? (savedCopyAt(...TABLES[part]) ? 'stale' : 'ok') : prev[part] && prev[part] !== 'failed' ? 'stale' : 'failed';
            return next;
        });
    }, []);

    const reload = useCallback(async () => {
        await load({ fleet: true, bins: true, requests: true });
        setIsLoading(false);
    }, [load]);
    const refreshFleet = useCallback(() => load({ fleet: true }), [load]);
    const refreshBins = useCallback(() => load({ bins: true }), [load]);

    useEffect(() => {
        void reload();

        // Realtime: los cambios que llegan seguidos (asignar, completar, varias
        // peticiones a la vez) se juntan en una sola recarga a los 2 s. Antes
        // cada evento lanzaba 2 consultas más el resumen de 3.
        let pending: Partial<Record<LogisticsPart, boolean>> = {};
        let timer: ReturnType<typeof setTimeout> | null = null;
        const flush = () => {
            timer = null;
            const want = pending;
            pending = {};
            void load(want);
        };
        const schedule = (what: LogisticsPart) => {
            pending[what] = true;
            if (!timer) timer = setTimeout(flush, LOGISTICS_REFRESH_DEBOUNCE_MS);
        };
        // Tras un corte el servidor no reenvía lo que pasó mientras tanto: se vuelve a cargar
        const channel = supabase
            .channel('logistics-realtime')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'transport_requests' }, () => schedule('requests'))
            .on('postgres_changes', { event: '*', schema: 'public', table: 'fleet_vehicles' }, () => schedule('fleet'))
            // Bins que cambian los runners al escanear (o otro puesto de Logística)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'bins' }, () => schedule('bins'))
            .subscribe(reloadWhenLiveAgain(() => void reload()));

        return () => {
            if (timer) clearTimeout(timer);
            supabase.removeChannel(channel);
        };
    }, [reload, load]);

    const requestsFailed = !!status.requests && status.requests !== 'ok';
    return { summary, tractors, bins, requests, history, isLoading, loadFailed, status, requestsFailed, reload, refreshFleet, refreshBins };
}
