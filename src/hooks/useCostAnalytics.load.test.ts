/**
 * useCostAnalytics — cuándo se pide la tendencia de 7 días (miles de cubetas).
 */
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getDailyTrendsV2, store } = vi.hoisted(() => ({
    getDailyTrendsV2: vi.fn(),
    store: {
        orchard: { id: 'o1' }, crew: [], bucketRecords: [], openPickerProfile: vi.fn(),
        settings: { piece_rate: 6.5, min_wage_rate: 23.95 },
    } as Record<string, unknown>,
}));
vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('@/stores/useHarvestStore', () => ({ useHarvestStore: (pick: (s: unknown) => unknown) => pick(store) }));
vi.mock('@/services/analytics.service', () => ({ analyticsService: { getDailyTrendsV2 } }));

import { useCostAnalytics } from './useCostAnalytics';

describe('useCostAnalytics — 7 day trend', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        Object.assign(store, { contractRates: undefined, contractsStatus: 'loading' });
        getDailyTrendsV2.mockResolvedValue({ totalBins: [], workforceSize: [], costPerBin: [], breakEvenCost: 0 });
    });

    it('is asked for once, when the contracts are in', async () => {
        const { result, rerender } = renderHook(() => useCostAnalytics());
        expect(getDailyTrendsV2).not.toHaveBeenCalled();
        expect(result.current.isLoading).toBe(true);
        const contracts = new Map();
        Object.assign(store, { contractRates: contracts, contractsStatus: 'ok' });
        rerender();
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(getDailyTrendsV2).toHaveBeenCalledTimes(1);
        expect(getDailyTrendsV2.mock.calls[0][4]).toMatchObject({ contracts });
    });

    it('contracts that could not be read do not leave the screen waiting', async () => {
        store.contractsStatus = 'failed';
        const { result } = renderHook(() => useCostAnalytics());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(getDailyTrendsV2).toHaveBeenCalledTimes(1);
    });
});
