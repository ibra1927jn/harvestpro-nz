/**
 * useLeave — ausencias para el pase de lista, Equipos y Nómina, y las que pidió
 * el team leader (con las que siguen en la cola sin red).
 *
 * Sin React Query a propósito: estas pantallas (y sus tests) no siempre van
 * dentro del QueryClientProvider. Caché pequeña por clave, compartida entre
 * componentes, con una consulta cada 5 min como mucho. El servicio se importa
 * en diferido (no va en el bundle inicial).
 *
 * El pase de lista y Equipos solo saben que la persona está de permiso: el tipo
 * lo pide Nómina, y el motivo y la nota de RRHH no se descargan aquí.
 */
import { ON_LEAVE_KEY } from '@/services/deviceOwner';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { LeaveOnDay, LeaveRequest, QueuedLeaveRequest } from '@/services/leave.service';
import { leaveByPickerOn } from '@/services/leaveLogic';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { addDaysYMD, todayNZST } from '@/utils/nzst';
import { logger } from '@/utils/logger';

/** Las ausencias cambian poco */
export const LEAVE_STALE_MS = 5 * 60_000;

const cache = new Map<string, { at: number; data: unknown; pending?: Promise<unknown> }>();
const listeners = new Set<() => void>();

async function cached<T>(key: string, maxAgeMs: number, load: () => Promise<T>): Promise<T> {
    const hit = cache.get(key);
    if (hit?.pending) return hit.pending as Promise<T>;
    if (hit && Date.now() - hit.at < maxAgeMs) return hit.data as T;
    const pending = load().then(
        data => { cache.set(key, { at: Date.now(), data }); return data; },
        (e: unknown) => { cache.delete(key); throw e; },
    );
    cache.set(key, { at: hit?.at ?? 0, data: hit?.data, pending });
    return pending;
}

/** Tras pedir una ausencia: se vuelve a leer todo lo de ausencias */
export function invalidateLeave(): void {
    cache.clear();
    listeners.forEach(l => l());
}

/** Solo para tests */
export function __resetLeaveCache(): void {
    cache.clear();
}

function useInvalidationTick(): number {
    const [tick, setTick] = useState(0);
    useEffect(() => {
        const l = () => setTick(n => n + 1);
        listeners.add(l);
        return () => { listeners.delete(l); };
    }, []);
    return tick;
}

const EMPTY_LEAVES: LeaveOnDay[] = [];

/**
 * Última lista leída en este móvil, para el pase de lista sin señal (el service
 * worker no guarda ausencias). Solo quién y qué días, y solo para quien la leyó.
 */
interface SavedLeaveList { userId: string; orchardId: string; leaves: LeaveOnDay[] }
const currentUserId = () => useHarvestStore.getState().currentUser?.id;

function saveList(orchardId: string, leaves: LeaveOnDay[]): void {
    const userId = currentUserId();
    if (!userId) return;
    const saved: SavedLeaveList = { userId, orchardId, leaves };
    try {
        localStorage.setItem(ON_LEAVE_KEY, JSON.stringify(saved));
    } catch { /* sin sitio: solo se pierde la marca sin señal */ }
}

function readSavedList(orchardId: string): LeaveOnDay[] {
    try {
        const saved = JSON.parse(localStorage.getItem(ON_LEAVE_KEY) ?? 'null') as SavedLeaveList | null;
        return saved && saved.userId === currentUserId() && saved.orchardId === orchardId ? saved.leaves : EMPTY_LEAVES;
    } catch {
        return EMPTY_LEAVES;
    }
}

/** Ausencia aprobada de hoy de cada persona del huerto. `withType`: también el tipo (Nómina) */
export function useLeaveOnDay(orchardId: string | undefined, { withType = false } = {}): Map<string, LeaveOnDay> {
    const ymd = todayNZST();
    const tick = useInvalidationTick();
    const [leaves, setLeaves] = useState<LeaveOnDay[]>(EMPTY_LEAVES);

    useEffect(() => {
        if (!orchardId) return;
        let cancelled = false;
        // Lo último leído sale ya: con mala señal la respuesta puede tardar medio minuto
        if (!withType) setLeaves(readSavedList(orchardId));
        cached(`day|${orchardId}|${ymd}|${withType}`, LEAVE_STALE_MS, async () => {
            const { leaveService } = await import('@/services/leave.service');
            const data = await leaveService.listOnDay(ymd, orchardId, withType);
            if (!withType) saveList(orchardId, data);
            return data;
        })
            .then(data => { if (!cancelled) setLeaves(data); })
            .catch(e => {
                logger.warn('[useLeaveOnDay] could not load leave:', e);
                if (!cancelled) setLeaves(readSavedList(orchardId));
            });
        return () => { cancelled = true; };
    }, [orchardId, ymd, tick, withType]);

    return useMemo(() => leaveByPickerOn(leaves, ymd), [leaves, ymd]);
}

export type MyLeaveRequest =
    | { kind: 'server'; leave: LeaveRequest }
    | { kind: 'queued'; leave: QueuedLeaveRequest };

/** Lo que pidió el team leader (de los últimos 30 días en adelante) + lo que aún no subió */
export function useMyLeaveRequests(userId: string | undefined) {
    const tick = useInvalidationTick();
    const [items, setItems] = useState<MyLeaveRequest[]>([]);
    /** Las del servidor no se han podido leer (las de la cola del móvil sí) */
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        if (!userId) return;
        let cancelled = false;
        cached(`mine|${userId}`, 60_000, async () => {
            const { leaveService } = await import('@/services/leave.service');
            const [server, queued] = await Promise.all([
                leaveService.listRequestedBy(userId, addDaysYMD(todayNZST(), -30)).catch((e: unknown) => {
                    logger.warn('[useMyLeaveRequests] could not load:', e);
                    return null;
                }),
                leaveService.listQueued().catch(() => [] as QueuedLeaveRequest[]),
            ]);
            return { server, queued };
        })
            .then(({ server, queued }) => {
                if (cancelled) return;
                setFailed(!server);
                setItems(prev => {
                    // Sin respuesta se quedan las últimas que se leyeron
                    const known: MyLeaveRequest[] = server ? server.map(l => ({ kind: 'server', leave: l })) : prev.filter(i => i.kind === 'server');
                    const ids = new Set(known.map(i => i.leave.id));
                    return [...queued.filter(q => !ids.has(q.id)).map(q => ({ kind: 'queued' as const, leave: q })), ...known];
                });
            })
            .catch(e => logger.warn('[useMyLeaveRequests] could not load:', e));
        return () => { cancelled = true; };
    }, [userId, tick]);

    const refetch = useCallback(() => invalidateLeave(), []);
    return useMemo(() => ({ items, failed, refetch }), [items, failed, refetch]);
}
