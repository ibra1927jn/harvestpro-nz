/**
 * Fichar sin cobertura: no se queda en pausa ni se pierde. Se guarda en la cola
 * del móvil (IndexedDB real con fake-indexeddb) y la pantalla cambia al momento,
 * marcada «pendiente de enviar».
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import 'fake-indexeddb/auto';
import React from 'react';
import { renderHook, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query';

const checkInPicker = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
vi.mock('../services/attendance.service', () => ({
    attendanceService: {
        checkInPicker: (...a: unknown[]) => checkInPicker(...a),
        checkOutPicker: vi.fn(),
        recordBreak: vi.fn(),
        getDailyAttendance: vi.fn().mockResolvedValue([]),
    },
}));
vi.mock('../services/database.service', () => ({
    databaseService: { getPickersByTeam: vi.fn().mockResolvedValue([{ id: 'p1', name: 'Ana' }]) },
}));
vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { useAttendance } from './useAttendance';
import { db } from '../services/db';
import { useHarvestStore } from '@/stores/useHarvestStore';
import type { Picker } from '@/types';

const setOnline = (v: boolean) => Object.defineProperty(navigator, 'onLine', { value: v, writable: true, configurable: true });

beforeEach(async () => {
    await db.sync_queue.clear();
    checkInPicker.mockClear();
});
afterEach(() => {
    onlineManager.setOnline(true);
    setOnline(true);
});

describe('useAttendance without signal', () => {
    it('check-in is saved on the phone right away and shown as present, pending', async () => {
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: 1 } } });
        const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
        const { result } = renderHook(() => useAttendance({ id: 'tl1', orchard_id: 'o1' } as never), { wrapper });
        await waitFor(() => expect(result.current.mergedList).toHaveLength(1));
        onlineManager.setOnline(false);
        setOnline(false);

        let state = '';
        await act(async () => {
            state = (await result.current.checkIn('p1')).state;
        });
        expect(state).toBe('queued');
        // Sin red no se intenta enviar
        expect(checkInPicker).not.toHaveBeenCalled();
        await waitFor(() => expect(result.current.mergedList[0]).toMatchObject({ isPresent: true, pending: true }));
        expect(result.current.queuedCount).toBe(1);

        // Descanso del tramo pendiente: también a la cola, sobre el mismo tramo
        const shift = result.current.mergedList[0].attendanceRecord!.id!;
        await act(async () => {
            await result.current.startBreak(shift);
        });
        await waitFor(() => expect(result.current.mergedList[0].onBreak).toBe(true));
        expect(result.current.queuedCount).toBe(2);
    });
});

describe('useAttendance: the signal was lost before opening the roll call', () => {
    const NOW = '2026-12-20T09:00:00+13:00';
    const person = (over: Partial<Picker>): Picker => ({
        id: 'p1', picker_id: 'B1', name: 'Ana', avatar: 'AN', orchard_id: 'o1', team_leader_id: 'tl1', status: 'active',
        current_row: 0, total_buckets_today: 0, hours: 0, safety_verified: true, qcStatus: [], role: 'picker', ...over,
    } as Picker);
    const crew = [
        person({ shifts: [{ id: 's1', check_in: '2026-12-20T07:00:00+13:00', check_out: null, break_start: '2026-12-20T08:00:00+13:00', break_end: '2026-12-20T08:20:00+13:00', break_minutes: 20 }] }),
        person({ id: 'p2', picker_id: 'B2', name: 'Bea' }),
        person({ id: 'p3', picker_id: 'B3', name: 'Other team', team_leader_id: 'tl2' }),
        person({ id: 'p4', picker_id: 'B4', name: 'Archived', status: 'archived' as Picker['status'] }),
        person({ id: 'tl1', picker_id: 'B5', name: 'The team leader' }),
    ];
    const open = (lastSyncAt: string) => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(NOW));
        useHarvestStore.setState({ crew, lastSyncAt });
        onlineManager.setOnline(false);
        setOnline(false);
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
        return renderHook(() => useAttendance({ id: 'tl1', orchard_id: 'o1' } as never), { wrapper });
    };
    afterEach(() => {
        vi.useRealTimers();
        useHarvestStore.setState({ crew: [], lastSyncAt: null });
    });

    it('shows the team the phone already has, with who is in today, and they can be clocked in', async () => {
        const { result } = open('2026-12-20T08:30:00+13:00');
        expect(result.current.loading).toBe(false);
        expect(result.current.mergedList.map(p => [p.name, p.isPresent])).toEqual([['Ana', true], ['Bea', false]]);
        expect(result.current.stats).toEqual({ present: 1, absent: 1, total: 2 });
        expect(result.current.mergedList[0].onBreak).toBe(false); // ya volvió del descanso
        await act(async () => { await result.current.checkIn('p2'); });
        await waitFor(() => expect(result.current.mergedList[1]).toMatchObject({ isPresent: true, pending: true }));
        // La salida de quien ya estaba dentro va al tramo que ya existe
        await act(async () => { await result.current.checkOut('s1'); });
        expect((await db.sync_queue.toArray()).length).toBe(2);
        await waitFor(() => expect(result.current.mergedList[0]).toMatchObject({ isPresent: false, pending: true }));
    });

    it('clock-ins from another day are not shown as today', () => {
        const { result } = open('2026-12-19T17:00:00+13:00');
        expect(result.current.mergedList.map(p => [p.name, p.isPresent])).toEqual([['Ana', false], ['Bea', false]]);
    });
});
