/**
 * useRunnerData Hook Tests
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const { mockAddBuckets, storeFlags } = vi.hoisted(() => ({ mockAddBuckets: vi.fn(), storeFlags: { dayClosed: false } }));

vi.mock('@/stores/useHarvestStore', () => ({
    useHarvestStore: vi.fn((selector?: (s: any) => unknown) => {
        const state = {
            fetchGlobalData: vi.fn(),
            orchard: { id: 'o1', name: 'Test Orchard', bucket_rate: 3.5 },
            crew: [
                { id: 'p1', name: 'Alice', picker_id: '101', total_buckets_today: 10 },
                { id: 'p2', name: 'Bruno', picker_id: '102', total_buckets_today: 0 },
            ],
            todayBuckets: [],
            collections: [],
            inventory: [],
            fetchTodayBuckets: vi.fn(),
            fetchCollections: vi.fn(),
            addBuckets: mockAddBuckets,
            rowAssignments: [],
            buckets: [],
            bucketRecords: [],
            dayClosed: storeFlags.dayClosed,
        };
        if (typeof selector === 'function') return selector(state);
        return state;
    }),
}));

vi.mock('@/context/AuthContext', () => ({
    useAuth: () => ({
        appUser: { id: 'u1', full_name: 'Test Runner', role: 'runner' },
    }),
}));

vi.mock('@/context/MessagingContext', () => ({
    useMessaging: () => ({ sendBroadcast: vi.fn() }),
}));

vi.mock('@/services/offline.service', () => ({
    offlineService: {
        getPendingCount: vi.fn().mockResolvedValue(0),
        getErrorItems: vi.fn().mockResolvedValue([]),
    },
}));

vi.mock('@/services/feedback.service', () => ({
    feedbackService: { vibrate: vi.fn(), triggerSuccess: vi.fn(), triggerError: vi.fn() },
}));

vi.mock('@/utils/nzst', () => ({
    nowNZST: () => new Date('2026-03-07T10:00:00+13:00'),
}));

vi.mock('@/utils/logger', () => ({
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { useRunnerData } from './useRunnerData';
import { offlineService } from '@/services/offline.service';

describe('useRunnerData', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        storeFlags.dayClosed = false;
    });

    it('does not record buckets once the manager closed the day, and says why', () => {
        storeFlags.dayClosed = true;
        const { result } = renderHook(() => useRunnerData());
        act(() => { result.current.handleScanComplete('101'); });
        expect(mockAddBuckets).not.toHaveBeenCalled();
        expect(result.current.toast).toEqual({ message: 'The day is closed: this bucket was not recorded', type: 'error' });
    });

    it('lists scans the server rejected (kept on the phone) with their reason', async () => {
        vi.mocked(offlineService.getErrorItems).mockResolvedValueOnce([
            { id: 's1', picker_id: 'LOC-018', orchard_id: 'o1', quality_grade: 'A', timestamp: '2026-10-12T10:01:00+13:00', synced: -1, scanned_by: 'r1', failure_reason: 'PAY_WEEK_CLOSED: closed' },
        ]);
        const { result } = renderHook(() => useRunnerData());
        await act(async () => { await Promise.resolve(); await Promise.resolve(); });
        expect(result.current.rejectedScans).toEqual([
            { id: 's1', picker_id: 'LOC-018', timestamp: '2026-10-12T10:01:00+13:00', reason: 'PAY_WEEK_CLOSED: closed' },
        ]);
    });

    it('says "Saved" only after the bucket is stored on the phone; "Saving…" until then', async () => {
        // Antes: "Saved" salía al momento, antes de la escritura en IndexedDB
        let finish: (ok: boolean[]) => void = () => undefined;
        mockAddBuckets.mockReturnValueOnce(new Promise<boolean[]>(r => { finish = r; }));
        const { result } = renderHook(() => useRunnerData());
        act(() => { result.current.handleScanComplete('101'); });
        expect(mockAddBuckets).toHaveBeenCalledTimes(1);
        expect(result.current.toast?.message).not.toMatch(/Saved/);
        expect(result.current.toast?.message).toMatch(/Saving 1 bucket/);

        await act(async () => { finish([true]); await Promise.resolve(); await Promise.resolve(); });
        expect(result.current.toast).toEqual({
            message: 'Saved 1 Bucket(s) (Offline Ready)',
            type: 'success',
            announcement: 'Bucket saved for Alice.',
        });
    });

    it('tells the runner when a bucket was NOT stored (scan again)', async () => {
        mockAddBuckets.mockResolvedValueOnce([false]);
        const { result } = renderHook(() => useRunnerData());
        await act(async () => { result.current.handleScanComplete('101'); await Promise.resolve(); await Promise.resolve(); });
        expect(result.current.toast?.type).toBe('error');
        expect(result.current.toast?.message).toMatch(/NOT saved — scan again/);
    });

    it('sends a batch to be saved in one go, and says how many were not saved', async () => {
        mockAddBuckets.mockResolvedValueOnce([true, false]);
        const { result } = renderHook(() => useRunnerData());
        await act(async () => { result.current.handleScanComplete(['101', '102']); await Promise.resolve(); await Promise.resolve(); });
        expect(mockAddBuckets).toHaveBeenCalledTimes(1);
        expect(mockAddBuckets.mock.calls[0][0].map((b: { picker_id: string }) => b.picker_id)).toEqual(['101', '102']);
        expect(result.current.toast?.type).toBe('error');
        expect(result.current.toast?.message).toMatch(/1 .*NOT saved/);
    });

    it('names the stickers of a batch that belong to nobody on this phone: they are not saved', async () => {
        // Antes: 3 escaneadas, «Saved 2» en verde, y la cubeta de esa persona se perdía sin aviso
        mockAddBuckets.mockResolvedValueOnce([true, true]);
        const { result } = renderHook(() => useRunnerData());
        await act(async () => { result.current.handleScanComplete(['101', '999', '102']); await Promise.resolve(); await Promise.resolve(); });
        expect(mockAddBuckets.mock.calls[0][0]).toHaveLength(2);
        expect(result.current.toast).toEqual({
            message: '1 bucket(s) NOT saved — nobody here has ID 999. Tell the Team Leader (2 saved)',
            type: 'error',
        });
    });

    it('a batch with unknown stickers and others the phone could not store says both', async () => {
        mockAddBuckets.mockResolvedValueOnce([true, false]);
        const { result } = renderHook(() => useRunnerData());
        await act(async () => { result.current.handleScanComplete(['101', '102', 'A', 'B', 'C', 'D']); await Promise.resolve(); await Promise.resolve(); });
        expect(result.current.toast?.type).toBe('error');
        expect(result.current.toast?.message).toMatch(/^1 bucket\(s\) NOT saved — scan again \(1 saved\)\. 4 bucket\(s\) NOT saved — nobody here has ID A, B, C…/);
    });

    it('if saving breaks altogether the runner is told, not left on "Saving…"', async () => {
        mockAddBuckets.mockRejectedValueOnce(new Error('db closed'));
        const { result } = renderHook(() => useRunnerData());
        await act(async () => { result.current.handleScanComplete(['101', '102']); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
        expect(result.current.toast).toEqual({ message: expect.stringMatching(/NOT saved — scan again/), type: 'error' });
    });

    it('provides orchard from store', () => {
        const { result } = renderHook(() => useRunnerData());
        expect(result.current.orchard).toEqual({ id: 'o1', name: 'Test Orchard', bucket_rate: 3.5 });
    });

    it('has initial state values', () => {
        const { result } = renderHook(() => useRunnerData());
        expect(result.current.showScanner).toBe(false);
        expect(result.current.toast).toBeNull();
    });

    it('provides inventory with proper structure', () => {
        const { result } = renderHook(() => useRunnerData());
        expect(result.current.inventory).toBeDefined();
        expect(typeof result.current.inventory.full_bins).toBe('number');
        expect(typeof result.current.inventory.empty_bins).toBe('number');
        expect(typeof result.current.inventory.total).toBe('number');
    });

    it('handleScanClick opens scanner', () => {
        const { result } = renderHook(() => useRunnerData());
        act(() => {
            result.current.handleScanClick();
        });
        expect(result.current.showScanner).toBe(true);
    });

    it('setShowScanner toggles scanner', () => {
        const { result } = renderHook(() => useRunnerData());
        act(() => {
            result.current.setShowScanner(true);
        });
        expect(result.current.showScanner).toBe(true);
        act(() => {
            result.current.setShowScanner(false);
        });
        expect(result.current.showScanner).toBe(false);
    });

    it('setToast updates toast', () => {
        const { result } = renderHook(() => useRunnerData());
        act(() => {
            result.current.setToast({ message: 'Scan complete', type: 'success' });
        });
        expect(result.current.toast).toEqual({ message: 'Scan complete', type: 'success' });
    });

    it('provides handler functions', () => {
        const { result } = renderHook(() => useRunnerData());
        expect(typeof result.current.handleScanClick).toBe('function');
        expect(typeof result.current.handleScanComplete).toBe('function');
        expect(typeof result.current.handleBroadcast).toBe('function');
    });
});
