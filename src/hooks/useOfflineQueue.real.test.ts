/**
 * useOfflineQueue con IndexedDB real (fake-indexeddb) y la cola real
 * (syncService). Solo se simula el servidor (userService).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import 'fake-indexeddb/auto';
import { renderHook, act } from '@testing-library/react';

// Temporizadores de sync.service (arranque 5 s, jitter de 'online' 0-10 s, reintento
// 15 s) falsos desde antes de importarlo: así ninguna pasada en segundo plano se
// cruza con la del hook. IndexedDB (fake-indexeddb) usa setImmediate, que sigue real.
vi.hoisted(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });

const { mockUnassign } = vi.hoisted(() => ({ mockUnassign: vi.fn() }));

vi.mock('@/services/user.service', () => ({
    userService: { unassignUserFromOrchard: mockUnassign, assignUserToOrchard: vi.fn() },
}));
vi.mock('@/services/conflict.service', () => ({ conflictService: { detect: vi.fn().mockResolvedValue(undefined) } }));
vi.mock('@/config/analytics', () => ({ analytics: { trackSync: vi.fn(), trackDLQError: vi.fn() } }));
vi.mock('@/utils/logger', () => ({
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { db } from '@/services/db';
import { supabase } from '@/services/supabase';
import { useOfflineQueue } from './useOfflineQueue';

/**
 * Espera sin tocar el reloj falso. vi.waitFor lo adelanta 50 ms en cada vuelta: si el retraso
 * al azar de la pasada en segundo plano salía corto, se cruzaba con la del hook.
 * Con la máquina ocupada la primera pasada (carga la cola entera) tarda más de 1 s.
 */
async function until(check: () => void): Promise<void> {
    const start = performance.now();
    for (;;) {
        try {
            return check();
        } catch (e) {
            if (performance.now() - start > 10_000) throw e;
            await new Promise(resolve => setImmediate(resolve));
        }
    }
}

async function queueUnlink(id: string, userId: string): Promise<void> {
    await db.sync_queue.put({ id, type: 'UNLINK', payload: { userId, orchardId: 'o1' }, timestamp: Date.now(), retryCount: 0 });
}

/** Vuelve la conexión y espera a que la pasada del hook termine (refresca los datos al acabar) */
async function reconnect(fetchGlobalData: ReturnType<typeof vi.fn>): Promise<void> {
    const before = fetchGlobalData.mock.calls.length;
    await act(async () => {
        window.dispatchEvent(new Event('online'));
    });
    await until(() => expect(fetchGlobalData.mock.calls.length).toBeGreaterThan(before));
}

describe('useOfflineQueue', () => {
    beforeEach(async () => {
        // Alguien ha entrado: sin sesión la cola no envía nada
        vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({ data: { session: { user: { id: 'tl1' } } }, error: null } as never);
        mockUnassign.mockReset();
        mockUnassign.mockResolvedValue(undefined);
        await db.sync_queue.clear();
        await db.dead_letter_queue.clear();
        Object.defineProperty(navigator, 'onLine', { value: true, writable: true, configurable: true });
    });

    it('sends pending unlinks on mount when online, removes them and refreshes data', async () => {
        await queueUnlink('q1', 'u1');
        await queueUnlink('q2', 'u2');
        const fetchGlobalData = vi.fn();
        renderHook(() => useOfflineQueue(fetchGlobalData));

        await until(() => expect(fetchGlobalData).toHaveBeenCalledTimes(1));
        expect(mockUnassign.mock.calls.map(c => c[0]).sort()).toEqual(['u1', 'u2']);
        expect(await db.sync_queue.count()).toBe(0);
    });

    it('does nothing while offline, and sends when the connection returns', async () => {
        Object.defineProperty(navigator, 'onLine', { value: false, writable: true, configurable: true });
        await queueUnlink('q1', 'u1');
        const fetchGlobalData = vi.fn();
        renderHook(() => useOfflineQueue(fetchGlobalData));

        // Sin red el hook no programa nada: no hay que esperar a ningún temporizador
        expect(mockUnassign).not.toHaveBeenCalled();
        expect(await db.sync_queue.count()).toBe(1);

        Object.defineProperty(navigator, 'onLine', { value: true, writable: true, configurable: true });
        await reconnect(fetchGlobalData);
        expect(mockUnassign).toHaveBeenCalledWith('u1', 'o1');
        expect(await db.sync_queue.count()).toBe(0);
    });

    it('an unlink that keeps failing is never silently dropped: it ends in the dead letter queue with the reason', async () => {
        // Antes: tras 3 fallos se borraba de la cola sin dejar rastro
        mockUnassign.mockRejectedValue(new Error('update on table "users" violates foreign key constraint'));
        await queueUnlink('q1', 'u1');
        const fetchGlobalData = vi.fn();
        renderHook(() => useOfflineQueue(fetchGlobalData));
        await until(() => expect(fetchGlobalData).toHaveBeenCalledTimes(1));
        expect(mockUnassign).toHaveBeenCalledTimes(1);

        for (let i = 0; i < 8; i++) {
            const inQueue = await db.sync_queue.get('q1');
            const inDlq = await db.dead_letter_queue.get('q1');
            expect(Boolean(inQueue) || Boolean(inDlq), `unlink lost after ${mockUnassign.mock.calls.length} attempts`).toBe(true);
            if (inDlq) break;
            await reconnect(fetchGlobalData);
        }

        const dead = await db.dead_letter_queue.get('q1');
        expect(dead?.type).toBe('UNLINK');
        expect(dead?.payload).toEqual({ userId: 'u1', orchardId: 'o1' });
        expect(dead?.failureReason).toMatch(/max retries/);
        expect(await db.sync_queue.get('q1')).toBeUndefined();
    });
});
