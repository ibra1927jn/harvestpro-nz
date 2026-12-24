/** useAuditLogs — páginas del registro de cambios */
import { createElement, type ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { auditRepository, type AuditRow } from '@/repositories/audit.repository';
import { AUDIT_PAGE_SIZE, useAuditLogs } from './useAuditLogs';

const row = (i: number) => ({ id: `r${i}`, created_at: `2026-12-18T04:00:00.${String(999_999 - i)}+00:00` }) as AuditRow;
const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) }, children);

describe('useAuditLogs', () => {
    beforeEach(() => { vi.restoreAllMocks(); });

    it('asks for the next page after the last row, and knows when there are no more', async () => {
        const all = Array.from({ length: AUDIT_PAGE_SIZE + 30 }, (_, i) => row(i));
        const queryPage = vi.spyOn(auditRepository, 'queryPage').mockImplementation(async (_f, { limit, after }) => {
            const from = after ? all.findIndex(r => r.id === after.id) + 1 : 0;
            return all.slice(from, from + limit);
        });
        const filters = { tableName: 'pickers' };
        const { result } = renderHook(() => useAuditLogs(filters), { wrapper });
        await waitFor(() => expect(result.current.logs).toHaveLength(AUDIT_PAGE_SIZE));
        expect(result.current.hasMore).toBe(true);

        await act(async () => { await result.current.loadMore(); });
        await waitFor(() => expect(result.current.logs).toEqual(all));
        expect(result.current.hasMore).toBe(false);
        const last = all[AUDIT_PAGE_SIZE - 1];
        expect(queryPage.mock.lastCall?.[0]).toBe(filters);
        expect(queryPage.mock.lastCall?.[1].after).toEqual({ id: last.id, created_at: last.created_at });
    });

    it('exactly one page of changes: there are no more', async () => {
        const all = Array.from({ length: AUDIT_PAGE_SIZE }, (_, i) => row(i));
        vi.spyOn(auditRepository, 'queryPage').mockImplementation(async (_f, { limit }) => all.slice(0, limit));
        const { result } = renderHook(() => useAuditLogs({}), { wrapper });
        await waitFor(() => expect(result.current.logs).toHaveLength(AUDIT_PAGE_SIZE));
        expect(result.current.hasMore).toBe(false);
    });
});
