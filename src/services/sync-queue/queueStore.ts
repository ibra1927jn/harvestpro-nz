/**
 * Persistencia de la cola de sincronización en IndexedDB: encolar, leer en orden,
 * dead letter queue y marca de última sincronización.
 */
import { logger } from '@/utils/logger';
import { safeUUID } from '@/utils/uuid';
import { db } from '../db';
import type { DeadLetterItem, QueuedSyncItem } from '../db';
import { keepWork } from '../photoCopies';
import { orderGroupOf } from './orderGroup';
import { currentOwner, isHeldForOwner } from './queueOwner';

export interface QueueSummary {
  total: number;
  byType: Record<string, number>;
  maxRetry: number;
  oldestTimestamp: number | null;
  lastSync: number | null;
}

export interface DeadLetterRow {
  id: string;
  type: string;
  failureReason: string;
  movedAt: number;
  /** Cuándo se hizo (no cuándo se rechazó) */
  madeAt: number;
  /** Persona a la que se refiere, si se sabe */
  personId?: string;
  personName?: string;
  /** Nombre de quien lo hizo, si es de otra cuenta: esta no lo puede enviar */
  heldFor?: string;
}

/** Guarda el elemento y devuelve su id */
export async function enqueueItem(
  type: QueuedSyncItem['type'],
  payload: Record<string, unknown>,
  updated_at?: string
): Promise<string> {
  // Marca de orden estrictamente creciente: dos acciones en el mismo ms, o con
  // el reloj del móvil atrasado de golpe, se suben en el orden en que se hicieron
  const last = await db.sync_queue.orderBy('timestamp').last();
  const newItem: QueuedSyncItem = {
    id: safeUUID(),
    type,
    payload,
    timestamp: Math.max(Date.now(), (last?.timestamp ?? 0) + 1),
    retryCount: 0,
    ...(updated_at ? { updated_at } : {}),
    ...(await currentOwner()),
  };
  await keepWork(() => db.sync_queue.put(newItem));
  return newItem.id;
}

export async function readQueue(): Promise<QueuedSyncItem[]> {
  try {
    // En el orden en que se encoló (el id es un UUID aleatorio: por id el orden
    // era al azar, y "aprobar" y luego "rechazar" offline podía quedar aprobado)
    return await db.sync_queue.orderBy('timestamp').toArray();
  } catch (e) {
    logger.error('SyncService: Failed to read queue from IndexedDB', e);
    return [];
  }
}

/**
 * Mueve un elemento a la dead letter queue (IndexedDB), de una vez: si se quitara de
 * la cola más tarde, un reintento hecho mientras tanto se borraría con él. Devuelve
 * false si no se pudo guardar: entonces sigue en la cola (mejor atascado que perdido).
 */
export async function putDeadLetter(
  item: QueuedSyncItem,
  failureReason: string,
  errorCode: string,
  retryCount: number
): Promise<boolean> {
  try {
    await db.transaction('rw', db.dead_letter_queue, db.sync_queue, async () => {
      await db.dead_letter_queue.put({ ...item, retryCount, failureReason, errorCode, movedAt: Date.now() });
      await db.sync_queue.delete(item.id);
    });
    return true;
  } catch (dlqError) {
    logger.error('[SyncService] CRITICAL: DLQ insert failed. Item preserved in sync_queue:', dlqError);
    return false;
  }
}

function toRow(item: DeadLetterItem, userId: string | undefined): DeadLetterRow {
  const { id, name, picker_id } = item.payload as { id?: unknown; name?: unknown; picker_id?: unknown };
  // En el alta, picker_id es el distintivo; la persona es el id
  const personId = item.type === 'PICKER' ? id : picker_id;
  return {
    id: item.id,
    type: item.type,
    failureReason: item.failureReason,
    movedAt: item.movedAt,
    madeAt: item.timestamp,
    ...(typeof personId === 'string' ? { personId } : {}),
    ...(item.type === 'PICKER' && typeof name === 'string' ? { personName: name } : {}),
    ...(isHeldForOwner(item, userId) ? { heldFor: item.owner_name ?? '?' } : {}),
  };
}

/** Lo que no se pudo enviar desde este móvil (dead letter queue), lo último primero */
export async function readDeadLetters(limit: number, userId?: string): Promise<DeadLetterRow[]> {
  try {
    const items = await db.dead_letter_queue.toArray();
    return items
      .sort((a, b) => b.movedAt - a.movedAt)
      .slice(0, limit)
      .map(item => toRow(item, userId));
  } catch (e) {
    logger.warn('[SyncService] Failed to read dead letter queue:', e);
    return [];
  }
}

/**
 * Un choque de versiones que guardó la versión anterior de la app llega sin updated_at:
 * se le pone la hora en que se hizo, que nunca coincide con la del registro, para que el
 * servidor lo vuelva a rechazar en vez de pisar el cambio más nuevo.
 */
const lostVersion = (i: DeadLetterItem): { updated_at?: string } =>
  !i.updated_at && i.errorCode?.startsWith('Optimistic lock conflict') ? { updated_at: new Date(i.timestamp).toISOString() } : {};

/**
 * Devuelve a la cola lo rechazado (sin `ids`, todo), solo lo de esta persona y tal
 * como estaba: su hora, su autor y su updated_at (sin él pisaría un cambio más nuevo).
 * Con un fichaje van también el alta y los demás fichajes de esa persona, en orden.
 */
export async function requeueDeadLetters(userId: string | undefined, ids?: string[]): Promise<number> {
  return db.transaction('rw', db.dead_letter_queue, db.sync_queue, async () => {
    const own = (await db.dead_letter_queue.toArray()).filter(i => !isHeldForOwner(i, userId));
    const groupOf = (i: DeadLetterItem) => orderGroupOf(i as QueuedSyncItem);
    const groups = new Set(own.filter(i => ids?.includes(i.id)).map(groupOf));
    const chosen = ids ? own.filter(i => ids.includes(i.id) || (groupOf(i) && groups.has(groupOf(i)))) : own;
    await db.sync_queue.bulkPut(chosen.map(dead => {
      const { failureReason: _r, errorCode: _c, movedAt: _m, ...item } = dead;
      return { ...(item as QueuedSyncItem), ...lostVersion(dead), retryCount: 0 };
    }));
    await db.dead_letter_queue.bulkDelete(chosen.map(i => i.id));
    return chosen.length;
  });
}

export async function readLastSyncTime(): Promise<number | null> {
  try {
    const meta = await db.sync_meta.get('lastSync');
    return meta ? (meta.value as number) : null;
  } catch (e) {
    logger.warn('[SyncService] Failed to read last sync time:', e);
    return null;
  }
}

export async function writeLastSyncTime(): Promise<void> {
  try {
    await db.sync_meta.put({ id: 'lastSync', value: Date.now() });
  } catch (e) {
    logger.warn('[SyncService] Failed to save last sync time:', e);
  }
}

/** Resumen por tipo con el mayor reintento y el elemento más antiguo */
export function summarizeQueue(queue: QueuedSyncItem[], lastSync: number | null): QueueSummary {
  const byType: Record<string, number> = {};
  for (const item of queue) {
    byType[item.type] = (byType[item.type] || 0) + 1;
  }
  return {
    total: queue.length,
    byType,
    maxRetry: queue.length > 0 ? Math.max(...queue.map(i => i.retryCount)) : 0,
    oldestTimestamp: queue.length > 0 ? Math.min(...queue.map(i => i.timestamp)) : null,
    lastSync,
  };
}
