/**
 * Pase de lista que no se pudo leer: «No crew found» y «Not checked in» para
 * todos eran mentira, y el team leader volvía a fichar a quien ya estaba dentro.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import 'fake-indexeddb/auto';
import React from 'react';
import { renderHook, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query';

const api = vi.hoisted(() => ({ team: vi.fn(), attendance: vi.fn() }));
vi.mock('../services/attendance.service', () => ({
    attendanceService: { getDailyAttendance: api.attendance, checkInPicker: vi.fn(), checkOutPicker: vi.fn(), recordBreak: vi.fn() },
}));
vi.mock('../services/database.service', () => ({ databaseService: { getPickersByTeam: api.team } }));
vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { useAttendance } from './useAttendance';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { todayNZST } from '@/utils/nzst';
import { noteSavedCopies } from '@/services/savedCopy';

/** El service worker contestó esta tabla con su copia, sin llegar al servidor */
const servedFromCopy = (table: string, at = Date.now() - 3_600_000) =>
    noteSavedCopies(async () => new Response('[]', { headers: { 'x-hp-stored-at': String(at) } }))(`https://x.supabase.co/rest/v1/${table}`);
const servedByServer = (table: string) => noteSavedCopies(async () => new Response('[]'))(`https://x.supabase.co/rest/v1/${table}`);

const down = () => Promise.reject(new Error('500'));
const start = () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    return renderHook(() => useAttendance({ id: 'tl1', orchard_id: 'o1' } as never), { wrapper });
};
const ana = { id: 'p1', name: 'Ana', role: 'picker', status: 'active', team_leader_id: 'tl1' };

beforeEach(() => {
    api.team.mockReset().mockResolvedValue([ana]);
    api.attendance.mockReset().mockResolvedValue([]);
    useHarvestStore.setState({ crew: [], loadState: {}, lastSyncAt: null });
});
afterEach(() => onlineManager.setOnline(true));

describe('useAttendance: was it read?', () => {
    it('read: ok', async () => {
        const { result } = start();
        expect(result.current.status).toBe('loading');
        await waitFor(() => expect(result.current.status).toBe('ok'));
        expect(result.current.attendanceKnown).toBe(true);
    });

    it('nothing read and nothing on the phone: failed', async () => {
        api.team.mockImplementation(down);
        api.attendance.mockImplementation(down);
        const { result } = start();
        await waitFor(() => expect(result.current.status).toBe('failed'));
        expect(result.current.mergedList).toEqual([]);
        expect(result.current.attendanceKnown).toBe(false);
    });

    it('opened without signal and nothing on the phone: also failed, not empty', async () => {
        onlineManager.setOnline(false);
        const { result } = start();
        await waitFor(() => expect(result.current.status).toBe('failed'));
    });

    it('team read but not who is checked in: that part is not known', async () => {
        api.attendance.mockImplementation(down);
        const { result } = start();
        await waitFor(() => expect(result.current.mergedList).toHaveLength(1));
        await waitFor(() => expect(result.current.status).toBe('stale'));
        expect(result.current.attendanceKnown).toBe(false);
    });

    it('who is checked in comes from the phone when today was read there', async () => {
        api.team.mockImplementation(down);
        api.attendance.mockImplementation(down);
        const since = `${todayNZST()}T00:05:00+13:00`;
        useHarvestStore.setState({ loadState: { team: 'ok' }, crew: [{ ...ana, shifts: [{ id: 's1', check_in: since, check_out: null }] }] as never });
        const { result } = start();
        await waitFor(() => expect(result.current.status).toBe('stale'));
        expect(result.current.attendanceKnown).toBe(true);
        expect(result.current.mergedList).toHaveLength(1);
    });

    it.each([
        ['today', () => new Date().toISOString(), true],
        ['another day', () => new Date(Date.now() - 3 * 86_400_000).toISOString(), false],
    ])('app closed and opened again without signal, crew saved %s: who is in is known only if it is from today', async (_, savedAt, known) => {
        api.team.mockImplementation(down);
        api.attendance.mockImplementation(down);
        const since = new Date(Date.now() - 60_000).toISOString();
        useHarvestStore.setState({ loadState: { team: 'failed' }, lastSyncAt: savedAt(), crew: [{ ...ana, shifts: [{ id: 's1', check_in: since, check_out: null }] }] as never });
        const { result } = start();
        await waitFor(() => expect(result.current.status).toBe('stale'));
        expect(result.current.attendanceKnown).toBe(known);
    });

    it('answered with the copy of the service worker: the list is there, as the last one loaded', async () => {
        await servedFromCopy('daily_attendance');
        const { result } = start();
        await waitFor(() => expect(result.current.status).toBe('stale'));
        expect(result.current.attendanceKnown).toBe(true);
        await servedByServer('daily_attendance');
    });

    it('a refresh that fails keeps the list as the last one loaded; trying again fixes it', async () => {
        const { result } = start();
        await waitFor(() => expect(result.current.status).toBe('ok'));
        api.attendance.mockImplementation(down);
        await act(async () => { await result.current.refresh(); });
        await waitFor(() => expect(result.current.status).toBe('stale'));
        expect(result.current.mergedList).toHaveLength(1);
        api.attendance.mockResolvedValue([]);
        await act(async () => { await result.current.refresh(); });
        await waitFor(() => expect(result.current.status).toBe('ok'));
    });
});
