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
import { supabase } from '../services/supabase';
import { databaseService } from '../services/database.service';
import { attendanceService } from '../services/attendance.service';
import { syncService } from '../services/sync.service';
import { queryClient } from '@/config/queryClient';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { pickerCrudRepository } from '@/repositories/picker-crud.repository';
import type { Picker } from '@/types';

const setOnline = (v: boolean) => Object.defineProperty(navigator, 'onLine', { value: v, writable: true, configurable: true });

beforeEach(async () => {
    // Alguien ha entrado: sin sesión la cola no envía nada
    vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({ data: { session: { user: { id: 'tl1' } } }, error: null } as never);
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

describe('the roll call of another day', () => {
    afterEach(() => { vi.useRealTimers(); vi.mocked(attendanceService.getDailyAttendance).mockReset().mockResolvedValue([]); });

    it('without signal in the morning, somebody who never clocked out yesterday can be clocked in', async () => {
        vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T17:00:00+13:00') });
        vi.mocked(attendanceService.getDailyAttendance).mockResolvedValue([
            { id: 's1', picker_id: 'p1', orchard_id: 'o1', date: '2026-12-15', check_in: '2026-12-15T14:00:00+13:00', check_out: null },
        ] as never);
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
        const { result, rerender } = renderHook(() => useAttendance({ id: 'tl1', orchard_id: 'o1' } as never), { wrapper });
        await waitFor(() => expect(result.current.mergedList[0]?.isPresent).toBe(true));

        onlineManager.setOnline(false);
        setOnline(false);
        // Pasada la medianoche sigue trabajando: se le tiene que poder fichar la salida
        vi.setSystemTime(new Date('2026-12-16T00:10:00+13:00'));
        rerender();
        expect(result.current.mergedList[0]).toMatchObject({ isPresent: true, attendanceRecord: { id: 's1' } });

        vi.setSystemTime(new Date('2026-12-16T06:45:00+13:00'));
        rerender();
        expect(result.current.mergedList[0]).toMatchObject({ isPresent: false, attendanceRecord: undefined });
    });
});

describe('a person added to the team', () => {
    const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    const rollCall = () => renderHook(() => useAttendance({ id: 'tl1', orchard_id: 'o1' } as never), { wrapper });
    const names = (r: ReturnType<typeof rollCall>['result']) => r.current.mergedList.map(p => p.name);
    const add = (extra = {}) => useHarvestStore.getState().addPicker({ picker_id: 'T-9', name: 'Bea New', team_leader_id: 'tl1', ...extra });
    const signal = (up: boolean) => { onlineManager.setOnline(up); setOnline(up); };
    const queuedTypes = async () => (await db.sync_queue.orderBy('timestamp').toArray()).map(i => i.type);

    beforeEach(async () => {
        queryClient.clear();
        await db.dead_letter_queue.clear();
        vi.spyOn(pickerCrudRepository, 'existsById').mockResolvedValue(false);
        useHarvestStore.setState({ orchard: { id: 'o1', name: 'North' } as never, crew: [], currentUser: null });
        vi.mocked(databaseService.getPickersByTeam).mockReset().mockResolvedValue([{ id: 'p1', name: 'Ana' }] as never);
        const first = rollCall(); // el pase de lista ya se había abierto hoy con señal
        await waitFor(() => expect(names(first.result)).toEqual(['Ana']));
        first.unmount();
    });
    afterEach(() => { vi.restoreAllMocks(); });

    it('without signal: can be clocked in at once, behind their own registration', async () => {
        signal(false);
        await add();
        await add({ picker_id: 'T-10', name: 'From another team', team_leader_id: 'tl2' });
        const { result } = rollCall();
        await waitFor(() => expect(names(result)).toEqual(['Ana', 'Bea New']));
        expect(result.current.mergedList[1].pending).toBe(true);

        await act(async () => { await result.current.checkIn(result.current.mergedList[1].id); });
        await waitFor(() => expect(result.current.mergedList[1].isPresent).toBe(true));
        expect(await queuedTypes()).toEqual(['PICKER', 'PICKER', 'ATTENDANCE']);
    });

    it('stays in the list once registered, even if the list cannot be read again yet', async () => {
        signal(false);
        await add();
        vi.mocked(databaseService.getPickersByTeam).mockClear().mockRejectedValue(new Error('timeout'));
        vi.spyOn(pickerCrudRepository, 'insert').mockResolvedValue({} as never);
        useHarvestStore.setState({ crew: [] }); // la app se recargó con señal antes de enviar el alta
        signal(true);
        await syncService._doProcessQueue();
        expect(await queuedTypes()).toEqual([]);

        const { result } = rollCall();
        await waitFor(() => expect(names(result)).toEqual(['Ana', 'Bea New']));
        expect(result.current.mergedList[1].pending).toBe(false);
        expect(databaseService.getPickersByTeam).toHaveBeenCalled();
        expect(useHarvestStore.getState().crew.map(p => p.name)).toEqual(['Bea New']);
    });

    it('is not in the list when the server refused the registration', async () => {
        signal(false);
        await add();
        vi.spyOn(pickerCrudRepository, 'insert').mockRejectedValue({ code: '23505', message: 'duplicate key "pickers_picker_id_key"' });
        signal(true);
        await syncService._doProcessQueue();
        expect(await db.dead_letter_queue.count()).toBe(1);
        const { result } = rollCall();
        await waitFor(() => expect(names(result)).toEqual(['Ana']));
    });

    it('with signal: is in the list without refreshing it by hand', async () => {
        vi.mocked(databaseService.getPickersByTeam).mockRejectedValue(new Error('timeout'));
        vi.spyOn(pickerCrudRepository, 'insert').mockResolvedValue({ created_at: '2026-12-18T00:00:00Z' } as never);
        await add();
        const { result } = rollCall();
        await waitFor(() => expect(names(result)).toEqual(['Ana', 'Bea New']));
    });
});

describe('useAttendance: the signal was lost before opening the roll call', () => {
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
    const open = (now: string) => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(now));
        useHarvestStore.setState({ crew });
        onlineManager.setOnline(false);
        setOnline(false);
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
        return renderHook(() => useAttendance({ id: 'tl1', orchard_id: 'o1' } as never), { wrapper });
    };
    afterEach(() => {
        vi.useRealTimers();
        useHarvestStore.setState({ crew: [] });
    });

    it('shows the team the phone already has, with who is in today, and they can be clocked in', async () => {
        const { result } = open('2026-12-20T09:00:00+13:00');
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
        const { result } = open('2026-12-21T07:00:00+13:00');
        expect(result.current.mergedList.map(p => [p.name, p.isPresent])).toEqual([['Ana', false], ['Bea', false]]);
    });
});
