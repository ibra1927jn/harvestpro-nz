/**
 * Un bin vaciado se vuelve a usar el mismo día. Las cubetas de la mañana seguían
 * contando: al escanearlo otra vez se daba por lleno con la primera y se soltaba.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser: { id: 'u1', full_name: 'Test Runner', role: 'runner' } }) }));
vi.mock('@/context/MessagingContext', () => ({ useMessaging: () => ({ sendBroadcast: vi.fn() }) }));
vi.mock('@/services/offline.service', () => ({
    offlineService: { getPendingCount: vi.fn().mockResolvedValue(0), getErrorItems: vi.fn().mockResolvedValue([]) },
}));
const updateBinStatus = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('@/services/bin.service', async importOriginal => {
    const real = await importOriginal<typeof import('@/services/bin.service')>();
    return { ...real, binService: { ...real.binService, updateBinStatus } };
});

import { useHarvestStore } from '@/stores/useHarvestStore';
import { MAX_BUCKETS_PER_BIN, type Bin, type BucketRecord } from '@/types/app.types';
import { useRunnerData } from './useRunnerData';

const NOW = new Date('2026-04-14T13:00:00+12:00');
const morning = Array.from({ length: MAX_BUCKETS_PER_BIN }, (_, i) => ({
    id: `m${i}`, bin_id: 'b1', picker_id: 'p1', scanned_at: '2026-04-14T09:00:00+12:00',
})) as unknown as BucketRecord[];

describe('useRunnerData: a bin used twice in a day', () => {
    beforeEach(() => {
        updateBinStatus.mockClear();
        vi.useFakeTimers({ now: NOW });
        useHarvestStore.setState({
            inventory: [{ id: 'b1', bin_code: 'BIN-1', status: 'empty', fillPercentage: 0, type: 'Standard' } as Bin],
            buckets: [], bucketRecords: morning, clockSkew: 0,
        });
        return () => { vi.useRealTimers(); };
    });

    it('starts again from zero after it was emptied', () => {
        const { result } = renderHook(() => useRunnerData());
        act(() => { result.current.handleScanClick('BIN'); });
        act(() => { result.current.handleScanComplete('BIN-1'); });
        expect(result.current.selectedBinId).toBe('b1');
        expect(updateBinStatus.mock.calls.map(c => c[1])).toEqual(['in-progress']);
    });

    it('still fills up with the buckets of this round', () => {
        const { result } = renderHook(() => useRunnerData());
        act(() => { result.current.handleScanClick('BIN'); });
        act(() => { result.current.handleScanComplete('BIN-1'); });
        act(() => {
            useHarvestStore.setState({
                bucketRecords: [...morning, ...morning.map(b => ({ ...b, id: `t${b.id}`, scanned_at: '2026-04-14T13:05:00+12:00' }))],
            });
        });
        expect(result.current.selectedBinId).toBeUndefined();
        expect(updateBinStatus).toHaveBeenLastCalledWith('b1', 'full', '2026-04-14T01:00:00.000Z');
    });

    it('a phone whose clock is an hour ahead uses the same corrected time as its buckets', () => {
        useHarvestStore.setState({ clockSkew: -3_600_000 });
        const { result } = renderHook(() => useRunnerData());
        act(() => { result.current.handleScanClick('BIN'); });
        act(() => { result.current.handleScanComplete('BIN-1'); });
        expect(updateBinStatus).toHaveBeenCalledWith('b1', 'in-progress', '2026-04-14T00:00:00.000Z');
        expect(useHarvestStore.getState().inventory[0].fillStartedAt).toBe(Date.parse('2026-04-14T12:00:00+12:00'));
    });
});
