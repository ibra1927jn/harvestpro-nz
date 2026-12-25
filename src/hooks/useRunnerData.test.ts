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

import Dexie from 'dexie';
import { useRunnerData } from './useRunnerData';
import { offlineService } from '@/services/offline.service';

/** Un lote entero: cada pegatina se guarda al leerla y al cerrar sale el resumen */
const scanAll = async (result: { current: ReturnType<typeof useRunnerData> }, ...codes: string[]) => {
    act(() => { result.current.handleScanClick('BUCKET'); });
    codes.forEach(code => act(() => { result.current.handleScan(code); }));
    await act(async () => {
        result.current.closeScanner();
        for (let i = 0; i < 6; i++) await Promise.resolve();
    });
};

describe('useRunnerData', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockAddBuckets.mockReset().mockResolvedValue([true]);
        storeFlags.dayClosed = false;
    });

    it('does not record buckets once the manager closed the day, and says why', () => {
        storeFlags.dayClosed = true;
        const { result } = renderHook(() => useRunnerData());
        let verdict: unknown;
        act(() => { result.current.handleScanClick('BUCKET'); });
        act(() => { verdict = result.current.handleScan('101'); });
        expect(mockAddBuckets).not.toHaveBeenCalled();
        // Se dice en el escáner, que sigue abierto
        expect(verdict).toEqual({ state: 'refused', message: 'The day is closed: this bucket was not recorded' });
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

    // Con buena señal el segundo «no» llega antes de volver a leer la lista: es la misma cubeta, con otro motivo
    it('a bucket sent again and refused for something else shows the new reason', async () => {
        const refusedFor = (failure_reason: string) => vi.mocked(offlineService.getErrorItems).mockResolvedValueOnce([
            { id: 's1', picker_id: 'LOC-018', orchard_id: 'o1', quality_grade: 'A', timestamp: '2026-10-12T10:01:00+13:00', synced: -1, scanned_by: 'r1', failure_reason },
        ]);
        refusedFor('UNKNOWN_BADGE: "LOC-018"');
        const { result } = renderHook(() => useRunnerData());
        await vi.waitFor(() => expect(result.current.rejectedScans[0]?.reason).toBe('UNKNOWN_BADGE: "LOC-018"'));
        refusedFor('PAY_WEEK_CLOSED: closed');
        Dexie.on.storagemutated.fire({}); // el envío ha escrito en la base del móvil
        await vi.waitFor(() => expect(result.current.rejectedScans[0]?.reason).toBe('PAY_WEEK_CLOSED: closed'));
    });

    it('says "Saved" only after the bucket is stored on the phone; "Saving…" until then', async () => {
        // Antes: "Saved" salía al momento, antes de la escritura en IndexedDB
        let finish: (ok: boolean[]) => void = () => undefined;
        mockAddBuckets.mockReturnValueOnce(new Promise<boolean[]>(r => { finish = r; }));
        const { result } = renderHook(() => useRunnerData());
        await scanAll(result, '101');
        expect(mockAddBuckets).toHaveBeenCalledTimes(1);
        expect(result.current.toast?.message).not.toMatch(/Saved/);
        expect(result.current.toast?.message).toMatch(/Saving 1 bucket/);

        await act(async () => { finish([true]); for (let i = 0; i < 6; i++) await Promise.resolve(); });
        expect(result.current.toast).toEqual({
            message: '1 bucket saved on this phone',
            type: 'success',
            announcement: 'Bucket saved for Alice.',
        });
    });

    it('tells the runner when a bucket was NOT stored (scan again)', async () => {
        mockAddBuckets.mockResolvedValueOnce([false]);
        const { result } = renderHook(() => useRunnerData());
        await scanAll(result, '101');
        expect(result.current.toast?.type).toBe('error');
        expect(result.current.toast?.message).toMatch(/^Buckets NOT saved: 1\. Scan them again$/);
    });

    it('saves each sticker as it is read, and says at the end how many were not saved', async () => {
        mockAddBuckets.mockResolvedValueOnce([true]).mockResolvedValueOnce([false]);
        const { result } = renderHook(() => useRunnerData());
        await scanAll(result, '101', '102');
        expect(mockAddBuckets.mock.calls.map(([scans]) => scans.map((b: { picker_id: string }) => b.picker_id))).toEqual([['101'], ['102']]);
        expect(result.current.toast?.type).toBe('error');
        expect(result.current.toast?.message).toMatch(/NOT saved: 1\./);
    });

    it('keeps the stickers that belong to nobody on this phone, and names them', async () => {
        // Antes no se guardaban: la cubeta de alguien dado de alta hoy se perdía
        const { result } = renderHook(() => useRunnerData());
        await scanAll(result, '101', '999', '102');
        expect(mockAddBuckets).toHaveBeenCalledTimes(3);
        expect(result.current.toast).toEqual({
            message: '3 buckets saved on this phone. Buckets kept for review: 1. Nobody on this phone has their ID: 999',
            type: 'warning',
        });
    });

    it('a batch with unknown stickers and others the phone could not store says both', async () => {
        mockAddBuckets.mockResolvedValueOnce([true]).mockResolvedValueOnce([false]);
        const { result } = renderHook(() => useRunnerData());
        await scanAll(result, '101', '102', 'A', 'B', 'C', 'D');
        expect(result.current.toast?.type).toBe('error');
        expect(result.current.toast?.message).toMatch(/^Buckets NOT saved: 1\. Scan them again \(saved: 5\)\. Buckets kept for review: 4\..* A, B, C…/);
    });

    it('a sticker the phone could not store can be scanned again in the same batch', async () => {
        mockAddBuckets.mockResolvedValueOnce([false]);
        const { result } = renderHook(() => useRunnerData());
        act(() => { result.current.handleScanClick('BUCKET'); });
        await act(async () => { result.current.handleScan('101'); for (let i = 0; i < 6; i++) await Promise.resolve(); });
        expect(result.current.batch).toEqual([expect.objectContaining({ code: '101', count: 0, failed: 1 })]);
        await act(async () => { result.current.handleScan('101'); for (let i = 0; i < 6; i++) await Promise.resolve(); });
        expect(result.current.batch).toEqual([expect.objectContaining({ code: '101', count: 1, failed: 0, repeat: false })]);
    });

    it('if saving breaks altogether the runner is told, not left on "Saving…"', async () => {
        mockAddBuckets.mockRejectedValue(new Error('db closed'));
        const { result } = renderHook(() => useRunnerData());
        await scanAll(result, '101', '102');
        expect(result.current.toast).toEqual({ message: 'Buckets NOT saved: 2. Scan them again', type: 'error' });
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

    it('closeScanner closes it, without a message if nothing was scanned', () => {
        const { result } = renderHook(() => useRunnerData());
        act(() => { result.current.handleScanClick(); });
        act(() => { result.current.closeScanner(); });
        expect(result.current.showScanner).toBe(false);
        expect(result.current.toast).toBeNull();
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
        expect(typeof result.current.handleScan).toBe('function');
    });
});
