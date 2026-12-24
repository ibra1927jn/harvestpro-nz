/**
 * Nómina que no se puede calcular o leer: no es «0 $ y nadie». Y la semana que se
 * está pidiendo no enseña las cifras de la anterior.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

const store = vi.hoisted(() => ({ orchard: { id: 'orch-1' } as { id: string } | null, loadState: { team: 'ok' } as Record<string, string> }));
vi.mock('@/stores/useHarvestStore', () => ({ useHarvestStore: (sel: (s: unknown) => unknown) => sel(store) }));
const calculatePayroll = vi.hoisted(() => vi.fn());
vi.mock('@/services/payroll.service', () => ({ payrollService: { calculatePayroll } }));
const auth = vi.hoisted(() => ({ role: 'payroll_admin' }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser: { role: auth.role } }) }));
vi.mock('@/utils/logger', () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
const live = vi.hoisted(() => ({ refresh: () => undefined as void }));
vi.mock('./useAttendanceLiveRefresh', () => ({ useAttendanceLiveRefresh: (fn: () => void) => { live.refresh = fn; } }));

import { usePayroll } from './usePayroll';

const RESULT = {
    summary: { total_buckets: 100, total_hours: 40, total_piece_rate_earnings: 650, total_top_up: 50, total_earnings: 700 },
    compliance: { workers_below_minimum: 2, workers_total: 10, compliance_rate: 80 },
    picker_breakdown: [{ picker_id: 'p1', buckets: 50 }], settings: { bucket_rate: 6.5, min_wage_rate: 23.95 },
};
beforeEach(() => {
    calculatePayroll.mockReset().mockResolvedValue(RESULT);
    store.orchard = { id: 'orch-1' };
    store.loadState = { team: 'ok' };
    auth.role = 'payroll_admin';
});

describe('usePayroll when it cannot be read', () => {
    it('failed, and reload gets it', async () => {
        calculatePayroll.mockRejectedValueOnce(new Error('500'));
        const { result } = renderHook(() => usePayroll());
        await waitFor(() => expect(result.current.status).toBe('failed'));
        act(() => result.current.reload());
        await waitFor(() => expect(result.current.status).toBe('ok'));
        expect(result.current.summary.total_earnings).toBe(700);
    });

    it('a live refresh that fails keeps the figures of this week, marked as such', async () => {
        const { result } = renderHook(() => usePayroll());
        await waitFor(() => expect(result.current.status).toBe('ok'));
        calculatePayroll.mockRejectedValueOnce(new Error('500'));
        act(() => live.refresh());
        await waitFor(() => expect(result.current.status).toBe('stale'));
        expect(result.current.summary.total_earnings).toBe(700);
        expect(result.current.pickers).toHaveLength(1);
    });

    it('another week: loading, not the figures (nor the closed mark) of the one before', async () => {
        const { result } = renderHook(() => usePayroll());
        await waitFor(() => expect(result.current.status).toBe('ok'));
        calculatePayroll.mockReturnValueOnce(new Promise(() => undefined));
        act(() => result.current.goToWeek(-1));
        expect(result.current.status).toBe('loading');
        expect(result.current.pickers).toEqual([]);
    });

    it('company payroll does not need an orchard', async () => {
        store.orchard = null;
        store.loadState = { team: 'failed' };
        const { result } = renderHook(() => usePayroll());
        await waitFor(() => expect(result.current.status).toBe('ok'));
        expect(calculatePayroll).toHaveBeenCalledTimes(1);
    });

    it('a manager whose orchard could not be read: failed, not $0', async () => {
        auth.role = 'manager';
        store.orchard = null;
        store.loadState = { team: 'failed' };
        const { result } = renderHook(() => usePayroll());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(result.current.status).toBe('failed');
        expect(calculatePayroll).not.toHaveBeenCalled();
    });
});
