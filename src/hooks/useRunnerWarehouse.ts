/**
 * useRunnerWarehouse — datos del Almacén del runner.
 *
 *   - mis solicitudes de transporte (las que pedí yo, activas), con estado;
 *   - pedir recogida de los bins llenos del almacén (crea una solicitud real,
 *     en cola si no hay red) y cancelar una pendiente;
 *   - bins del huerto agrupados por zona, llenos primero;
 *   - «mis solicitudes» en vivo: realtime de transport_requests del huerto
 *     (filtro orchard_id), solo recarga si el cambio es de una solicitud mía,
 *     y junta los cambios seguidos en una recarga a los 2 s (como useLogistics);
 *   - bins: refresco cada 60 s y al volver a primer plano.
 * El canal `logistics-realtime` de useLogistics solo existe en la página de
 * Logística; el runner no la monta, así que aquí va un canal propio (uno por
 * dispositivo, una tabla, filtrado por huerto).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/services/supabase';
import { useAuth } from '@/context/AuthContext';
import {
    fetchBinInventory,
    fetchTransportRequests,
    createTransportRequest,
    cancelTransportRequest,
    type BinInventory,
    type TransportRequest,
} from '@/services/logistics-dept.service';
import { savedCopyAt } from '@/services/savedCopy';
import { safeUUID } from '@/utils/uuid';
import { logger } from '@/utils/logger';

export const WAREHOUSE_REFRESH_MS = 60_000;
/** Espera para juntar varios cambios de realtime en una recarga de mis solicitudes */
export const MY_REQUESTS_DEBOUNCE_MS = 2000;
/** Zona con la que Logística ve en «Solicitudes» una recogida pedida desde el almacén */
export const WAREHOUSE_ZONE = 'Warehouse';

export interface ZoneBins {
    zone: string;
    bins: BinInventory[];
    full: number;
    empty: number;
}

/** Bins por zona, zonas con más llenos primero; dentro de la zona, llenos primero */
export function groupBinsByZone(bins: ReadonlyArray<BinInventory>): ZoneBins[] {
    const byZone = new Map<string, BinInventory[]>();
    for (const b of bins) {
        const list = byZone.get(b.zone) ?? [];
        list.push(b);
        byZone.set(b.zone, list);
    }
    const order: Record<BinInventory['status'], number> = { full: 0, in_transit: 1, filling: 2, at_warehouse: 3, empty: 4 };
    return [...byZone.entries()]
        .map(([zone, list]) => ({
            zone,
            bins: [...list].sort((a, b) => (order[a.status] - order[b.status]) || a.bin_code.localeCompare(b.bin_code)),
            full: list.filter(b => b.status === 'full').length,
            empty: list.filter(b => b.status === 'empty').length,
        }))
        .sort((a, b) => (b.full - a.full) || a.zone.localeCompare(b.zone));
}

export function useRunnerWarehouse() {
    const { appUser } = useAuth();
    const orchardId = appUser?.orchard_id ?? undefined;
    const userId = appUser?.id;
    const userName = appUser?.full_name;

    const [bins, setBins] = useState<BinInventory[]>([]);
    const [requests, setRequests] = useState<TransportRequest[]>([]);
    const [loading, setLoading] = useState(true);
    /** La última carga falló: lo que se ve es lo último que se pudo leer */
    const [loadFailed, setLoadFailed] = useState(false);
    /** ¿Se han leído alguna vez? Vacío sin leer no es «no hay» */
    const [binsRead, setBinsRead] = useState(false);
    const [requestsRead, setRequestsRead] = useState(false);

    const reload = useCallback(async () => {
        if (!orchardId) { setLoading(false); return; }
        // Sin cobertura se queda lo último que se vio: vaciar la lista parecería
        // que no hay bins ni solicitudes
        const results = await Promise.allSettled([
            fetchBinInventory(orchardId).then(b => { setBins(b); setBinsRead(true); }),
            fetchTransportRequests(orchardId).then(r => { setRequests(r); setRequestsRead(true); }),
        ]);
        const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
        if (failed.length > 0) logger.warn('[RunnerWarehouse] reload failed', failed.map(f => f.reason));
        setLoadFailed(failed.length > 0 || !!savedCopyAt('bins', 'transport_requests'));
        setLoading(false);
    }, [orchardId]);

    useEffect(() => {
        void reload();
        const id = setInterval(() => { if (document.visibilityState === 'visible') void reload(); }, WAREHOUSE_REFRESH_MS);
        const onVisible = () => { if (document.visibilityState === 'visible') void reload(); };
        document.addEventListener('visibilitychange', onVisible);
        return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVisible); };
    }, [reload]);

    // Realtime: cambios de solicitudes del huerto; solo las mías disparan recarga
    useEffect(() => {
        if (!orchardId || !userId) return;
        let timer: ReturnType<typeof setTimeout> | null = null;
        const flush = () => {
            timer = null;
            fetchTransportRequests(orchardId)
                .then(r => { setRequests(r); setRequestsRead(true); })
                .catch(e => logger.warn('[RunnerWarehouse] realtime refresh failed', e));
        };
        const channel = supabase
            .channel(`runner-transport-${orchardId}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'transport_requests', filter: `orchard_id=eq.${orchardId}` }, payload => {
                const row = (payload.new ?? {}) as { requested_by?: string };
                const old = (payload.old ?? {}) as { requested_by?: string };
                if (row.requested_by !== userId && old.requested_by !== userId) return;
                if (!timer) timer = setTimeout(flush, MY_REQUESTS_DEBOUNCE_MS);
            })
            .subscribe();
        return () => {
            if (timer) clearTimeout(timer);
            supabase.removeChannel(channel);
        };
    }, [orchardId, userId]);

    const myRequests = useMemo(() => requests.filter(r => r.requested_by === userId), [requests, userId]);
    const zones = useMemo(() => groupBinsByZone(bins), [bins]);

    /**
     * Pide que recojan los bins llenos del almacén: solicitud de transporte real
     * (cola offline, igual que «pedir bins vacíos» en Logística) que aparece al
     * momento en «mis solicitudes». Al subirla, el servidor avisa a Logística (o
     * al manager si no hay nadie de Logística).
     */
    const requestPickup = useCallback(async (fullBins: number): Promise<TransportRequest> => {
        if (!orchardId || !userId) throw new Error('No orchard or user for the pickup request');
        const request: TransportRequest = {
            id: safeUUID(),
            requested_by: userId,
            requester_name: userName || 'Runner',
            zone: WAREHOUSE_ZONE,
            bins_count: Math.max(1, fullBins),
            priority: 'high',
            status: 'pending',
            created_at: new Date().toISOString(),
            notes: 'Full bins at the warehouse need a pickup',
        };
        await createTransportRequest({
            id: request.id,
            orchard_id: orchardId,
            requested_by: request.requested_by,
            requester_name: request.requester_name,
            zone: request.zone,
            bins_count: request.bins_count,
            priority: request.priority,
            notes: request.notes,
        });
        // Optimista: ya está en la cola; el sondeo la reconcilia con el servidor
        setRequests(prev => [request, ...prev.filter(r => r.id !== request.id)]);
        return request;
    }, [orchardId, userId, userName]);

    const cancelMine = useCallback(async (request: TransportRequest) => {
        if (request.requested_by !== userId || request.status !== 'pending') return;
        await cancelTransportRequest(request.id);
        // Optimista: la cola offline lo manda cuando pueda
        setRequests(prev => prev.map(r => r.id === request.id ? { ...r, status: 'cancelled' } : r));
    }, [userId]);

    const statusOf = (read: boolean) => (read ? 'ok' : loading ? 'loading' : loadFailed ? 'failed' : 'ok');
    return { bins, zones, myRequests, loading, loadFailed, binsStatus: statusOf(binsRead), requestsStatus: statusOf(requestsRead), reload, requestPickup, cancelMine };
}
