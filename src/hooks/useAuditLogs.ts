/**
 * useAuditLogs — registro de cambios por páginas (React Query)
 */
import { useInfiniteQuery } from '@tanstack/react-query';
import { queryKeys } from '@/config/queryClient';
import { auditRepository, type AuditCursor, type AuditFilters } from '@/repositories/audit.repository';

/** Cambios que se piden y se pintan de una vez */
export const AUDIT_PAGE_SIZE = 100;

export function useAuditLogs(filters: AuditFilters = {}) {
    const query = useInfiniteQuery({
        queryKey: queryKeys.audit.logs(filters),
        queryFn: ({ pageParam }) => auditRepository.queryPage(filters, { limit: AUDIT_PAGE_SIZE, after: pageParam }),
        initialPageParam: undefined as AuditCursor | undefined,
        getNextPageParam: (last): AuditCursor | undefined => {
            const row = last.length < AUDIT_PAGE_SIZE ? undefined : last.at(-1);
            return row && { created_at: row.created_at, id: row.id };
        },
    });

    return {
        logs: query.data?.pages.flat() ?? [],
        /** Quedan más antiguos con estos filtros */
        hasMore: query.hasNextPage,
        loadMore: query.fetchNextPage,
        isLoadingMore: query.isFetchingNextPage,
        isLoading: query.isLoading,
        error: query.error,
        refetch: query.refetch,
    };
}
