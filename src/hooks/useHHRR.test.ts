/**
 * useHHRR Hook Tests
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

// vi.mock factories must NOT reference top-level const variables (hoisting)
vi.mock('@/services/hhrr.service', () => ({
    loadHRDashboard: vi.fn().mockResolvedValue({
        summary: { activeWorkers: 10, pendingContracts: 2, payrollThisWeek: 5000, complianceAlerts: 1 },
        employees: [{ id: 'e1', name: 'Alice' }],
        payroll: { total: 5000 },
        alerts: [{ id: 'a1', about: { kind: 'contract_over' } }],
    }),
}));

vi.mock('@/utils/logger', () => ({
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { useHHRR } from './useHHRR';
import { loadHRDashboard } from '@/services/hhrr.service';

describe('useHHRR', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('starts with loading state true', () => {
        const { result } = renderHook(() => useHHRR());
        expect(result.current.isLoading).toBe(true);
    });

    it('fetches data on mount and sets loading to false', async () => {
        const { result } = renderHook(() => useHHRR());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(result.current.employees).toEqual([{ id: 'e1', name: 'Alice' }]);
        expect(result.current.summary.activeWorkers).toBe(10);
    });

    it('provides a reload function', async () => {
        const { result } = renderHook(() => useHHRR());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(typeof result.current.reload).toBe('function');
    });

    it('says that the load failed and clears it when a retry works', async () => {
        vi.mocked(loadHRDashboard).mockRejectedValueOnce(new Error('Failed to fetch'));
        const { result } = renderHook(() => useHHRR());
        await waitFor(() => expect(result.current.loadFailed).toBe(true));
        expect(result.current.hasData).toBe(false);
        await act(() => result.current.reload());
        expect(result.current.loadFailed).toBe(false);
        expect(result.current.hasData).toBe(true);
    });

    it('a reload that only reads a part keeps the last figure read of the rest', async () => {
        const { result } = renderHook(() => useHHRR());
        await waitFor(() => expect(result.current.hasData).toBe(true));
        vi.mocked(loadHRDashboard).mockResolvedValueOnce({
            summary: { activeWorkers: 11, pendingContracts: null, payrollThisWeek: null, complianceAlerts: null },
            employees: [], payroll: null, alerts: [], incomplete: true,
        });
        await act(() => result.current.reload());
        expect(result.current.summary).toEqual({ activeWorkers: 11, pendingContracts: 2, payrollThisWeek: 5000, complianceAlerts: 1 });
        expect(result.current.payroll).toEqual({ total: 5000 });
        expect(result.current.incomplete).toBe(true);
    });

    it('provides summary with correct shape', async () => {
        const { result } = renderHook(() => useHHRR());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(result.current.summary.pendingContracts).toBe(2);
        expect(result.current.summary.complianceAlerts).toBe(1);
    });
});
