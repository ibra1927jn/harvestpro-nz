/**
 * useManagerActions — Extracted business logic from Manager.tsx
 *
 * Handles: user removal (online/offline), broadcasting, direct messaging, and data filtering.
 * Reduces the Manager orchestrator component from ~450 → ~300 LOC.
 */
import { useMemo, useCallback } from 'react';
import { useHarvestStore as useHarvest } from '@/stores/useHarvestStore';
import { useMessaging } from '@/context/MessagingContext';
import { userService } from '@/services/user.service';
import { rollCallService } from '@/services/rollCall.service';
import { StillCheckedInError } from '@/utils/unlinkError';
import { db } from '@/services/db';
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
  const {
    crew = [],
    inventory = [],
    orchard,
    settings,
    stats,
    presentCount,
    bucketRecords,
    fetchGlobalData,
    updateSettings,
    addPicker,
    removePicker,
    updatePicker,
    assignRow,
  } = useHarvest();

  const { sendBroadcast, sendMessage, getOrCreateConversation } = useMessaging();

  const activeRunners = useMemo(() => crew.filter(p => p.role === 'runner'), [crew]);

  const teamLeaders = useMemo(() => crew.filter(p => p.role === 'team_leader'), [crew]);

  const fullBins = useMemo(() => inventory.filter(b => b.status === 'full').length, [inventory]);

  const emptyBins = useMemo(() => inventory.filter(b => b.status === 'empty').length, [inventory]);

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
        await db.sync_queue.put({
          id: `unlink-${userId}-${Date.now()}`,
          type: 'UNLINK',
          payload: { userId, orchardId: orchard?.id },
          timestamp: Date.now(),
          retryCount: 0,
        });
      }
    },
    [fetchGlobalData, orchard?.id]
  );

  /**
   * Send a broadcast message.
   */
  const handleBroadcast = useCallback(
    async (title: string, message: string, priority: 'normal' | 'high' | 'urgent') => {
      await sendBroadcast?.(title, message, priority);
    },
    [sendBroadcast]
  );

  /**
   * Send a direct message to a user via messaging context.
   */
  const handleSendMessage = useCallback(
    async (recipientId: string, message: string) => {
      try {
        const conversationId = await getOrCreateConversation?.(recipientId);
        if (conversationId) {
          await sendMessage?.(conversationId, message, 'normal');
        }
      } catch (err) {
        logger.error('[Manager] Failed to send message:', err);
      }
    },
    [getOrCreateConversation, sendMessage]
  );

  return {
    // Store data
    crew,
    orchard,
    settings,
    stats,
    presentCount,
    updateSettings,
    addPicker,
    removePicker,
    updatePicker,
    assignRow,
    fetchGlobalData,
    // Derived
    activeRunners,
    teamLeaders,
    fullBins,
    emptyBins,
    filteredBucketRecords,
    // Handlers
    handleRemoveUser,
    handleBroadcast,
    handleSendMessage,
  };
}
