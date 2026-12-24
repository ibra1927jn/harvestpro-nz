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
        // Uno de más, que no se pinta: con 100 justos decía que quedaban más
        queryFn: ({ pageParam }) => auditRepository.queryPage(filters, { limit: AUDIT_PAGE_SIZE + 1, after: pageParam }),
        initialPageParam: undefined as AuditCursor | undefined,
        getNextPageParam: (last): AuditCursor | undefined => {
            const row = last.length > AUDIT_PAGE_SIZE ? last[AUDIT_PAGE_SIZE - 1] : undefined;
            return row && { created_at: row.created_at, id: row.id };
        },
    });

    return {
        logs: query.data?.pages.flatMap(page => page.slice(0, AUDIT_PAGE_SIZE)) ?? [],
        /** Quedan más antiguos con estos filtros */
        hasMore: query.hasNextPage,
        loadMore: query.fetchNextPage,
        isLoadingMore: query.isFetchingNextPage,
        isLoading: query.isLoading,
        error: query.error,
        refetch: query.refetch,
    };
}
