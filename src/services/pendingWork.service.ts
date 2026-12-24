/**
 * Trabajo que solo existe en este móvil: lo que se perdería al borrar la base
 * local (cerrar sesión). Antes cada pantalla contaba una parte: «Mi cuenta» y
 * la sesión caducada miraban solo sync_queue y borraban las cubetas sin avisar.
 */
import { db } from './db';
import { OTHER_ORCHARD } from './sync-queue/failureReasons';
import { logger } from '@/utils/logger';

/** Una tabla que no se puede leer no impide contar las demás ni cerrar sesión */
async function countOf(table: string, count: () => PromiseLike<number>): Promise<number> {
  try {
    return (await count()) || 0;
  } catch (e) {
    logger.error(`[PendingWork] Could not count ${table}:`, e);
    return 0;
  }
}

/**
 * Cubetas y mensajes sin subir, acciones en cola y lo que quedó en fallidos.
 * No cuentan las cubetas rechazadas (el servidor ya las tiene en rejected_scans),
 * salvo las del huerto anterior de la persona: allí las ve el manager del nuevo, que
 * no conoce a esa gente. Tampoco pending_files (cada archivo es de un mensaje o de
 * una acción ya contada).
 */
export async function countUnsentWork(): Promise<number> {
  const counts = await Promise.all([
    countOf('bucket_queue', () => db.bucket_queue.where('synced').equals(0).count()),
    countOf('bucket_queue (previous orchard)', () =>
      db.bucket_queue.where('synced').equals(-1).filter(b => b.failure_reason === OTHER_ORCHARD).count()
    ),
    countOf('message_queue', () => db.message_queue.where('synced').equals(0).count()),
    countOf('sync_queue', () => db.sync_queue.count()),
    countOf('dead_letter_queue', () => db.dead_letter_queue.count()),
  ]);
  return counts.reduce((sum, n) => sum + n, 0);
}
