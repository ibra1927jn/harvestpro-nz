/**
 * Cola de sincronización offline (fachada pública). La lógica vive en sync-queue/:
 * - categorizeError.ts: tipo de error y reintentos por tipo
 * - dispatchItem.ts: validación Zod + procesador de cada tipo
 * - runQueuePass.ts: una pasada (reintentos, corte por red, dead letter queue)
 * - queueStore.ts: IndexedDB (cola, DLQ, última sincronización, resumen)
 * - sendLane.ts: una pasada cada vez y reintento automático con espera creciente
 * Aquí quedan los dos carriles, el cerrojo entre pestañas y el arranque automático.
 */
import { db } from './db';
import type { QueuedSyncItem } from './db';
import { logger } from '@/utils/logger';
import type { PendingItem, SyncPayload } from './sync-processors';
import { categorizeError as categorize } from './sync-queue/categorizeError';
import type { SyncErrorCategory } from './sync-queue/categorizeError';
import { createSendLane, type PassResult, type SendLane } from './sync-queue/sendLane';
import { isHeldForOwner } from './sync-queue/queueOwner';
import {
  enqueueItem,
  readQueue,
  putDeadLetter,
  readDeadLetters,
  requeueDeadLetters,
  readLastSyncTime,
  writeLastSyncTime,
  summarizeQueue,
} from './sync-queue/queueStore';
import type { QueueSummary, DeadLetterRow } from './sync-queue/queueStore';

export type { PendingItem };

const isOnline = (): boolean => typeof navigator === 'undefined' || navigator.onLine;

export const syncService = {
  // 1. Encolar (se guarda en IndexedDB al momento)
  // updated_at: el updated_at actual del registro, para el bloqueo optimista en UPDATEs
  async addToQueue(type: PendingItem['type'], payload: SyncPayload, updated_at?: string) {
    const id = await enqueueItem(type, payload as Record<string, unknown>, updated_at);
    // Con red, intentar enviarlo ya
    if (navigator.onLine) {
      this.processQueue();
    }
    return id;
  },

  // 2. Cola en orden de llegada
  async getQueue(): Promise<QueuedSyncItem[]> {
    return readQueue();
  },

  // 3. Procesar la cola. Con una pasada en marcha se une a ella, y otra sale detrás
  async processQueue() {
    if (!navigator.onLine) return;
    await Promise.all([changes.send(), photos.send()]);
  },

  // Interno: una pasada por la cola, o por la parte de un carril (con el cerrojo ya
  // cogido). Devuelve si algo no pasó
  async _doProcessQueue(takes?: (item: QueuedSyncItem) => boolean): Promise<boolean> {
    // Import diferido: los procesadores (~10 KB) no hacen falta para abrir la app
    const pass = await import('./sync-queue/runQueuePass').catch(e => {
      logger.warn('[SyncService] The queue code could not be loaded, will retry:', e);
      return null;
    });
    return pass ? pass.runQueuePass(this, takes) : true;
  },

  /**
   * Mueve un elemento a la dead letter queue (IndexedDB). Devuelve false si no
   * se pudo guardar: entonces se queda en la cola (mejor atascado que perdido).
   */
  async moveToDeadLetter(
    item: QueuedSyncItem,
    failureReason: string,
    errorCode: string,
    retryCount: number
  ): Promise<boolean> {
    return putDeadLetter(item, failureReason, errorCode, retryCount);
  },

  /** Lo que no se pudo enviar desde este móvil (dead letter queue), lo último primero */
  async getDeadLetters(limit = 50, userId?: string): Promise<DeadLetterRow[]> {
    return readDeadLetters(limit, userId);
  },

  /** Vuelve a enviar lo rechazado de esta persona (sin `ids`, todo). Devuelve cuántos */
  async retryDeadLetters(userId: string | undefined, ids?: string[]): Promise<number> {
    const requeued = await requeueDeadLetters(userId, ids);
    if (requeued > 0) await this.processQueue();
    return requeued;
  },

  // 4. Pendientes (para los badges de la UI)
  async getPendingCount(): Promise<number> {
    return await db.sync_queue.count();
  },

  /** Cambios de otra persona que esperan en este móvil a que vuelva a entrar */
  async getHeldForOthers(userId: string | undefined): Promise<{ count: number; name: string } | null> {
    const held = (await this.getQueue()).filter(item => isHeldForOwner(item, userId));
    return held.length > 0 ? { count: held.length, name: held[0].owner_name ?? '?' } : null;
  },

  // 5. Última sincronización (IndexedDB)
  async getLastSyncTime(): Promise<number | null> {
    return readLastSyncTime();
  },

  async setLastSyncTime() {
    await writeLastSyncTime();
  },

  // 6. Mayor número de reintentos (para la UI)
  async getMaxRetryCount(): Promise<number> {
    const queue = await this.getQueue();
    if (queue.length === 0) return 0;
    return Math.max(...queue.map(item => item.retryCount));
  },

  /** 7. Resumen de la cola por tipo, con reintentos */
  async getQueueSummary(): Promise<QueueSummary> {
    const queue = await this.getQueue();
    return summarizeQueue(queue, await this.getLastSyncTime());
  },

  /** 8. Categoría del error — network | server | validation | unknown */
  categorizeError(error: unknown): SyncErrorCategory {
    return categorize(error, navigator.onLine);
  },
};

/** Un carril de la cola con su cerrojo entre pestañas (Web Locks) */
function queueLane(lock: string, takes: (item: QueuedSyncItem) => boolean): SendLane {
  const pass = async (): Promise<PassResult> => {
    const failed = await syncService._doProcessQueue(takes);
    const left = (await db.sync_queue.count()) > 0 ? await db.sync_queue.filter(takes).count() : 0;
    return { sent: 0, remaining: isOnline() ? left : 0, failed };
  };
  return createSendLane(async () => {
    if (!('locks' in navigator)) return pass();
    return navigator.locks.request(lock, { ifAvailable: true }, async held => {
      if (held) return pass();
      logger.info('[SyncService] Another tab is already syncing. Looking again later.');
      return { sent: 0, remaining: 1, failed: true };
    });
  });
}

// Una foto con señal floja tarda minutos: las inspecciones que la llevan van por su
// carril y no retienen los fichajes ni nada de lo demás
const hasPhoto = (item: QueuedSyncItem): boolean => !!item.payload?.photo_file_id;
const changes = queueLane('harvest_sync_lock', item => !hasPhoto(item));
const photos = queueLane('harvest_sync_photos_lock', hasPhoto);

// Arranque automático al volver la red.
// 🔧 C-3: jitter de 0-10 s para que 200+ móviles que recuperan señal a la vez
// (fin de descanso) no lleguen todos juntos a Supabase. El cerrojo solo es
// dentro del mismo dispositivo.
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    const jitter = Math.floor(Math.random() * 10_000); // 0–10 000ms
    setTimeout(() => syncService.processQueue(), jitter);
  });

  // También al cargar (escalonado por los tiempos de carga de cada móvil)
  setTimeout(() => syncService.processQueue(), 5000);
}
