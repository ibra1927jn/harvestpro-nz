/**
 * useManagerActions — Extracted business logic from Manager.tsx
 *
 * Handles: user removal (online/offline) and data filtering.
 * Reduces the Manager orchestrator component from ~450 → ~300 LOC.
 */
import { useMemo, useCallback } from 'react';
import { useHarvestStore as useHarvest } from '@/stores/useHarvestStore';
import { userService } from '@/services/user.service';
import { enqueueItem } from '@/services/sync-queue/queueStore';
import { rollCallService } from '@/services/rollCall.service';
import { StillCheckedInError } from '@/utils/unlinkError';
import { logger } from '@/utils/logger';
import { todayNZST, nzDayRangeMs } from '@/utils/nzst';

/**
 * Cubetas del día NZ. scanned_at viene en UTC: hasta las 12:00/13:00 NZ la fecha
 * UTC es la de ayer. Se compara la hora con los límites del día NZ: pasar cada
 * cubeta a fecha costaba 200 ms con 3.800 cubetas, y se repite con cada una que llega.
 */
export function bucketsOfNZDay<
  T extends { scanned_at?: string | null; created_at?: string | null },
>(records: T[], todayYMD: string): T[] {
  const { start, end } = nzDayRangeMs(todayYMD);
  return records.filter(r => {
    const ms = Date.parse(r.scanned_at || r.created_at || '');
    return ms >= start && ms < end;
  });
}

/**
 * Manager-specific action handlers extracted from the Manager page component.
 */
export function useManagerActions() {
  const { crew = [], orchard, settings, stats, presentCount, bucketRecords, fetchGlobalData } = useHarvest();

  const teamLeaders = useMemo(() => crew.filter(p => p.role === 'team_leader'), [crew]);

  const filteredBucketRecords = useMemo(() => {
    if (!bucketRecords) return [];
    // Filtrar por fecha NZ (no la fecha UTC del timestamp)
    return bucketsOfNZDay(bucketRecords, todayNZST());
  }, [bucketRecords]);

  // ── Handlers ─────────────────────────────────────────

  /**
   * Remove a user from the orchard — supports offline queuing.
   */
  const handleRemoveUser = useCallback(
    async (userId: string) => {
      logger.debug('[Teams] onRemoveUser called', { userId });
      // Con el turno abierto se quedaría sin salida, y sin nadie que la viera en su lista
      if (orchard?.id && (await rollCallService.isCheckedIn(userId, orchard.id))) throw new StillCheckedInError();
      // Optimistic removal
      useHarvest.setState((state: { crew: typeof crew }) => ({
        crew: state.crew.filter(c => c.id !== userId),
        lastSyncAt: null,
      }));

      if (navigator.onLine) {
        try {
          await userService.unassignUserFromOrchard(userId, orchard?.id);
          logger.debug('[Teams] User unlinked successfully');
        } catch (e) {
          logger.error('[Teams] Failed to unlink user:', e);
          await fetchGlobalData(); // Revert on failure
          throw e; // La ventana de personal avisa del fallo (antes decía «desvinculado»)
        }
        await fetchGlobalData();
      } else {
        logger.info('[Teams] Offline — queuing unlink for', userId);
        // Por la cola común: con el nombre de quien lo pide (en un móvil compartido lo
        // enviaba la siguiente persona que entraba) y detrás de lo que ya esperaba
        await enqueueItem('UNLINK', { userId, orchardId: orchard?.id });
      }
    },
    [fetchGlobalData, orchard?.id]
  );

  return { crew, orchard, settings, stats, presentCount, fetchGlobalData, teamLeaders, filteredBucketRecords, handleRemoveUser };
}
