import { logger } from '@/utils/logger';
import { PersonElsewhereError } from '@/utils/personElsewhereError';
import { SyncRejectedError } from '../sync-queue/rejectedError';
import { userService } from '../user.service';

/**
 * Procesa items de sync tipo UNLINK — desvincula usuario del orchard en Supabase.
 * Si mientras tanto la pasaron a otro huerto, ya no está en este: no hay nada que hacer.
 * Si quien cambió de huerto es el manager, la persona sigue enlazada: que lo sepa.
 */
export async function processUnlink(payload: { userId: string; orchardId?: string }): Promise<void> {
  if (!payload.userId) {
    throw new Error('UNLINK payload missing userId');
  }
  try {
    await userService.unassignUserFromOrchard(payload.userId, payload.orchardId);
  } catch (error) {
    if (!(error instanceof PersonElsewhereError)) {
      throw PersonElsewhereError.is(error) ? new SyncRejectedError((error as Error).message) : error;
    }
    logger.warn('[Sync] Unlink skipped: the person was moved to another orchard meanwhile');
  }
}
