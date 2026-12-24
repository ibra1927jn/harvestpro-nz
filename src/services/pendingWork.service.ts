/**
 * Trabajo que solo existe en este móvil: lo que se perdería al borrar la base
 * local (cerrar sesión). Antes cada pantalla contaba una parte: «Mi cuenta» y
 * la sesión caducada miraban solo sync_queue y borraban las cubetas sin avisar.
 */
import { db, type QueuedBucket } from './db';
import { decryptRecord } from './dbCrypto';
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
 * una acción ya contada). Con `userId`, solo lo de esa persona: en un móvil compartido
 * lo de otra espera a su dueño y no se pierde cuando esta cierra sesión.
 */
export async function countUnsentWork(userId?: string): Promise<number> {
  const mine = belongsTo(userId);
  const counts = await Promise.all([
    countOf('bucket_queue', async () =>
      userId
        ? (await bucketsOf(userId, db.bucket_queue.where('synced').equals(0).toArray())).length
        : db.bucket_queue.where('synced').equals(0).count()
    ),
    countOf('bucket_queue (previous orchard)', async () => {
      const refused = db.bucket_queue.where('synced').equals(-1).filter(b => b.failure_reason === OTHER_ORCHARD);
      return userId ? (await bucketsOf(userId, refused.toArray())).length : refused.count();
    }),
    // También los «No enviado» (-1): solo están en este móvil
    countOf('message_queue', () => db.message_queue.where('synced').anyOf([0, -1]).filter(m => mine(m.sender_id)).count()),
    countOf('sync_queue', () => (userId ? db.sync_queue.filter(i => mine(i.owner_id)).count() : db.sync_queue.count())),
    countOf('dead_letter_queue', () =>
      userId ? db.dead_letter_queue.filter(i => mine(i.owner_id)).count() : db.dead_letter_queue.count()
    ),
  ]);
  return counts.reduce((sum, n) => sum + n, 0);
}

const UNSENT_TIMEOUT_MS = 8000;

/**
 * Lo mismo con un plazo: la base del móvil puede no contestar nunca (bloqueada, fallo de
 * iOS) y cerrar sesión se quedaba esperándola. null = no se sabe, que no es «nada».
 */
export async function unsentWorkIfKnown(userId?: string): Promise<number | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), UNSENT_TIMEOUT_MS); });
  const count = await Promise.race([countUnsentWork(userId), late]);
  clearTimeout(timer);
  return count;
}

/** Sin dueño apuntado (versiones anteriores) es de quien está usando el móvil */
export const belongsTo = (userId?: string) => (owner?: string | null) => !userId || !owner || owner === userId;

/** Quién escaneó va cifrado: hay que descifrarlo para saber de quién es la cubeta */
export async function bucketsOf(userId: string, rows: PromiseLike<QueuedBucket[]>): Promise<string[]> {
  const mine = belongsTo(userId);
  const owned = await Promise.all(
    (await rows).map(async b => {
      const { scanned_by } = await decryptRecord('bucket_queue', { ...b });
      return mine(scanned_by) ? [b.id] : [];
    })
  );
  return owned.flat();
}
