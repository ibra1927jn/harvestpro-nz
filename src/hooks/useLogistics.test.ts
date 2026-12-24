/**
 * useLogistics Hook Tests
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

vi.mock('@/services/logistics-dept.service', () => ({
    fetchLogisticsSummary: vi.fn().mockResolvedValue({
        activeTractors: 3, binsInTransit: 5, fullBins: 12, emptyBins: 30, pendingRequests: 2,
    }),
    fetchFleet: vi.fn().mockResolvedValue([{ id: 't1', name: 'Tractor A', status: 'active' }]),
    fetchBinInventory: vi.fn().mockResolvedValue([{ id: 'b1', status: 'empty' }]),
    fetchTransportRequests: vi.fn().mockResolvedValue([{ id: 'r1', status: 'pending' }]),
    fetchTransportHistory: vi.fn().mockResolvedValue([]),
}));

vi.mock('@/services/supabase', () => ({
    supabase: {
        channel: vi.fn().mockReturnValue({
            on: vi.fn().mockReturnThis(),
            subscribe: vi.fn().mockReturnValue({ unsubscribe: vi.fn() }),
        }),
        removeChannel: vi.fn(),
    },
}));

vi.mock('@/utils/logger', () => ({
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { useLogistics, LOGISTICS_REFRESH_DEBOUNCE_MS } from './useLogistics';
import { supabase } from '@/services/supabase';
import { noteSavedCopies } from '@/services/savedCopy';

/** El service worker contestó esta tabla con su copia, sin llegar al servidor */
const servedFromCopy = (table: string) => noteSavedCopies(async () => new Response('[]', { headers: { 'x-hp-stored-at': '1000' } }))(`https://x.supabase.co/rest/v1/${table}`);
const servedByServer = (table: string) => noteSavedCopies(async () => new Response('[]'))(`https://x.supabase.co/rest/v1/${table}`);

describe('useLogistics', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('starts with loading state', () => {
        const { result } = renderHook(() => useLogistics());
        expect(result.current.isLoading).toBe(true);
    });

    it('loads data on mount', async () => {
        const { result } = renderHook(() => useLogistics());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(result.current.tractors).toHaveLength(1);
        expect(result.current.bins).toHaveLength(1);
        expect(result.current.requests).toHaveLength(1);
    });

    it('answered with the copy of the service worker: that part is the last one loaded', async () => {
        await servedFromCopy('bins');
        const { result } = renderHook(() => useLogistics());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(result.current.status).toEqual({ summary: 'stale', fleet: 'ok', bins: 'stale', requests: 'ok' });
        await servedByServer('bins');
    });

    it('provides summary data', async () => {
        const { result } = renderHook(() => useLogistics());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(result.current.summary.activeTractors).toBe(3);
        expect(result.current.summary.fullBins).toBe(12);
        expect(result.current.summary.pendingRequests).toBe(2);
    });

    it('provides a reload function', async () => {
        const { result } = renderHook(() => useLogistics());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(typeof result.current.reload).toBe('function');
    });

    it('listens to bins too (runners scanning, other logistics desks)', async () => {
        renderHook(() => useLogistics());
        const channel = vi.mocked(supabase.channel).mock.results[0].value as { on: ReturnType<typeof vi.fn> };
        const tables = channel.on.mock.calls.map(c => (c[1] as { table: string }).table);
        expect(tables).toEqual(expect.arrayContaining(['transport_requests', 'fleet_vehicles', 'bins']));
    });

    it('refreshFleet / refreshBins reload one list and the summary', async () => {
        const svc = await import('@/services/logistics-dept.service');
        const { result } = renderHook(() => useLogistics());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        vi.mocked(svc.fetchFleet).mockClear();
        vi.mocked(svc.fetchBinInventory).mockClear();
        await result.current.refreshFleet();
        expect(svc.fetchFleet).toHaveBeenCalledTimes(1);
        expect(svc.fetchBinInventory).not.toHaveBeenCalled();
        await result.current.refreshBins();
        expect(svc.fetchBinInventory).toHaveBeenCalledTimes(1);
    });

    it('without signal keeps what was on screen and says so; it clears when it loads again', async () => {
        const svc = await import('@/services/logistics-dept.service');
        const { result } = renderHook(() => useLogistics());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(result.current.loadFailed).toBe(false);

        const down = new TypeError('Failed to fetch');
        vi.mocked(svc.fetchLogisticsSummary).mockRejectedValueOnce(down);
        vi.mocked(svc.fetchFleet).mockRejectedValueOnce(down);
        vi.mocked(svc.fetchBinInventory).mockRejectedValueOnce(down);
        vi.mocked(svc.fetchTransportRequests).mockRejectedValueOnce(down);
        await act(async () => { await result.current.reload(); });
        expect(result.current.tractors).toHaveLength(1);
        expect(result.current.bins).toHaveLength(1);
        expect(result.current.requests).toHaveLength(1);
        expect(result.current.summary.fullBins).toBe(12);
        expect(result.current.loadFailed).toBe(true);
        expect(result.current.requestsFailed).toBe(true);

        await act(async () => { await result.current.reload(); });
        expect(result.current.loadFailed).toBe(false);
    });

    it('one list that fails does not stop the others', async () => {
        const svc = await import('@/services/logistics-dept.service');
        vi.mocked(svc.fetchFleet).mockRejectedValueOnce(new Error('fleet'));
        const { result } = renderHook(() => useLogistics());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(result.current.tractors).toEqual([]);
        expect(result.current.requests).toHaveLength(1);
        expect(result.current.loadFailed).toBe(true);
        expect(result.current.requestsFailed).toBe(false);
    });

    it('a request that is completed live also refreshes the trips of the day', async () => {
        const svc = await import('@/services/logistics-dept.service');
        const { result } = renderHook(() => useLogistics());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        const channel = vi.mocked(supabase.channel).mock.results[0].value as { on: ReturnType<typeof vi.fn> };
        const onRequests = channel.on.mock.calls.filter(c => (c[1] as { table: string }).table === 'transport_requests').at(-1)?.[2] as () => void;
        vi.mocked(svc.fetchTransportHistory).mockClear();
        vi.useFakeTimers();
        try {
            onRequests();
            await act(async () => { await vi.advanceTimersByTimeAsync(LOGISTICS_REFRESH_DEBOUNCE_MS); });
        } finally {
            vi.useRealTimers();
        }
        expect(svc.fetchTransportHistory).toHaveBeenCalledTimes(1);
    });

    it('keeps the warning until the part that failed loads again', async () => {
        const svc = await import('@/services/logistics-dept.service');
        vi.mocked(svc.fetchFleet).mockRejectedValueOnce(new Error('fleet'));
        const { result } = renderHook(() => useLogistics());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        await act(async () => { await result.current.refreshBins(); });
        expect(result.current.loadFailed).toBe(true);
        await act(async () => { await result.current.refreshFleet(); });
        expect(result.current.loadFailed).toBe(false);
    });

    it('loads again when the live channel comes back: what changed meanwhile is not resent', async () => {
        const svc = await import('@/services/logistics-dept.service');
        const { result } = renderHook(() => useLogistics());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        const channel = vi.mocked(supabase.channel).mock.results[0].value as { subscribe: ReturnType<typeof vi.fn> };
        const onStatus = channel.subscribe.mock.calls.at(-1)?.[0] as (status: string) => void;
        vi.mocked(svc.fetchTransportRequests).mockClear();
        await act(async () => { onStatus('SUBSCRIBED'); });
        expect(svc.fetchTransportRequests).not.toHaveBeenCalled(); // la carga inicial ya los trajo
        const spread = vi.spyOn(Math, 'random').mockReturnValue(0);
        await act(async () => { onStatus('CHANNEL_ERROR'); onStatus('SUBSCRIBED'); await new Promise(r => setTimeout(r, 5)); });
        spread.mockRestore();
        expect(svc.fetchTransportRequests).toHaveBeenCalledTimes(1);
    });
});
