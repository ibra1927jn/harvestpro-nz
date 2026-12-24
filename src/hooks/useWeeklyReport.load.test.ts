/**
 * useWeeklyReport — la carga: qué pasa cuando la semana no se puede leer, la meta
 * por día y una respuesta que llega tarde de otro huerto.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { calculateThisWeek, getDailyTrendsV2, fetchAllRows, store } = vi.hoisted(() => ({
    calculateThisWeek: vi.fn(),
    getDailyTrendsV2: vi.fn(),
    fetchAllRows: vi.fn(),
    store: { orchard: { id: 'o1', name: 'Orchard 1' }, crew: [], settings: { target_tons: 10, piece_rate: 6.5, min_wage_rate: 23.95 }, openPickerProfile: vi.fn() } as Record<string, unknown>,
}));
vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('@/stores/useHarvestStore', () => ({ useHarvestStore: (pick: (s: unknown) => unknown) => pick(store) }));
vi.mock('@/services/payroll.service', () => ({ payrollService: { calculateThisWeek } }));
vi.mock('@/services/analytics.service', () => ({ analyticsService: { getDailyTrendsV2 } }));
vi.mock('@/utils/fetchAllRows', () => ({ fetchAllRows }));
vi.mock('@/repositories/piece-rates.repository', () => ({ pieceRatesRepository: { loadRange: vi.fn(async () => []) } }));
vi.mock('@/repositories/pay-rates.repository', () => ({ getContractRates: vi.fn(async () => []), contractRatesByPerson: () => new Map() }));

import { useWeeklyReport } from './useWeeklyReport';

const person = (id: string, over = {}) => ({
    picker_id: id, picker_name: id, buckets: 40, hours_worked: 8, piece_rate_earnings: 260, hourly_rate: 32.5, minimum_required: 191.6,
    top_up_required: 0, total_earnings: 260, is_below_minimum: false,
    days: [{ date: '2026-10-12', buckets: 40, hours: 8, total: 260, topUp: 0 }], ...over,
});
const trend = { totalBins: [{ label: '2026-10-12', value: 41, meta: { date: '2026-10-12', totalBuckets: 41, totalPickers: 1 } }], workforceSize: [], costPerBin: [], breakEvenCost: 0 };

describe('useWeeklyReport — load', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        store.orchard = { id: 'o1', name: 'Orchard 1' };
        calculateThisWeek.mockResolvedValue({ picker_breakdown: [person('p1')] });
        getDailyTrendsV2.mockResolvedValue(trend);
        fetchAllRows.mockRejectedValue(new Error('offline'));
    });

    it('the pay of the week could not be read by any means: says so, and retry reads it again', async () => {
        calculateThisWeek.mockRejectedValueOnce(new Error('500'));
        const { result } = renderHook(() => useWeeklyReport());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(result.current).toMatchObject({ payFailed: true, trendsFailed: false });
        act(() => result.current.retry());
        await waitFor(() => expect(result.current.totalEarnings).toBe(260));
        expect(result.current.payFailed).toBe(false);
    });

    it('the charts could not be read: the buckets are the paid ones, not 0', async () => {
        getDailyTrendsV2.mockRejectedValue(new Error('500'));
        const { result } = renderHook(() => useWeeklyReport());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(result.current).toMatchObject({ payFailed: false, trendsFailed: true, totalBuckets: 40 });
    });

    it('the line of the chart is the daily target of the orchard (it was divided by 30)', async () => {
        const { result } = renderHook(() => useWeeklyReport());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(result.current.dailyBinTarget).toBe(400); // 10 t de cubetas de 25 kg
    });

    it('the detail of a day has its real cost per bucket and top-up', async () => {
        const { result } = renderHook(() => useWeeklyReport());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(result.current.binsTrend[0].meta).toMatchObject({ totalBuckets: 41, totalPickers: 1, costPerBin: 6.5, topUpCost: 0 });
    });

    it('a late answer of the previous orchard does not replace the one on screen', async () => {
        let late: (v: unknown) => void = () => undefined;
        calculateThisWeek.mockReturnValueOnce(new Promise(r => { late = r; }));
        const { result, rerender } = renderHook(() => useWeeklyReport());
        store.orchard = { id: 'o2', name: 'Orchard 2' };
        rerender();
        await waitFor(() => expect(result.current.pickers).toHaveLength(1));
        await act(async () => { late({ picker_breakdown: [person('x1'), person('x2')] }); });
        expect(result.current.pickers.map(p => p.picker_id)).toEqual(['p1']);
    });

    it('moved to another orchard whose week cannot be read: nothing of the previous one stays', async () => {
        const { result, rerender } = renderHook(() => useWeeklyReport());
        await waitFor(() => expect(result.current.totalEarnings).toBe(260));
        store.orchard = { id: 'o2', name: 'Orchard 2' };
        calculateThisWeek.mockRejectedValue(new Error('500'));
        rerender();
        await waitFor(() => expect(result.current.payFailed).toBe(true));
        expect(result.current).toMatchObject({ pickers: [], teamRankings: [], totalEarnings: 0 });
        // El detalle del día salía con el coste por cubeta del otro huerto
        expect(result.current.binsTrend[0].meta?.costPerBin).toBeUndefined();
        expect(result.current.binsTrend[0].meta?.topUpCost).toBeUndefined();
    });

    it('nor its charts (they go into the exported report)', async () => {
        const { result, rerender } = renderHook(() => useWeeklyReport());
        await waitFor(() => expect(result.current.binsTrend).toHaveLength(1));
        store.orchard = { id: 'o2', name: 'Orchard 2' };
        getDailyTrendsV2.mockRejectedValue(new Error('500'));
        rerender();
        await waitFor(() => expect(result.current.trendsFailed).toBe(true));
        expect(result.current.binsTrend).toEqual([]);
        expect(result.current.workforceTrend).toEqual([]);
    });
});
