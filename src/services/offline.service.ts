import { logger } from '@/utils/logger';
import { db, QueuedBucket } from './db';
import { toNZST } from '@/utils/nzst';
import { encryptRecord, decryptRecord } from './dbCrypto';
import { dropPhotos } from './photoCopies';
import { OTHER_ORCHARD } from './sync-queue/failureReasons';
import { isHeldForOwner, scannerOf } from './sync-queue/ownerRules';

const DAYS_TO_KEEP_SYNCED = 7;

export interface QueueStats {
  pending: number;
  synced: number;
  errors: number;
  oldestPending: string | null;
}

/**
 * Escrituras de escaneos aún en curso (cifrar + guardar). Marcar un escaneo como
 * subido/rechazado espera a que su escritura termine: si no, la marca llegaba
 * antes que el registro, no cambiaba nada, y el registro quedaba "pendiente"
 * para siempre (contador de pendientes atascado hasta reabrir la app).
 */
const inflightWrites = new Map<string, Promise<void>>();

/** Con los campos sensibles descifrados */
const decrypted = (rows: QueuedBucket[]): Promise<QueuedBucket[]> =>
  Promise.all(rows.map(b => decryptRecord('bucket_queue', b as unknown as Record<string, unknown>) as unknown as Promise<QueuedBucket>));

export const offlineService = {
  /**
   * BUCKETS: Main Persistence
   * 🔧 C-1 Fix: Encrypt BEFORE writing to IndexedDB.
   * OLD: Dexie hooks encrypted asynchronously AFTER the write — PII existed
   *      in plaintext for ~ms. If the process died in that window, data was exposed.
   * NEW: encryptRecord() is called here, before db.put() — zero plaintext window.
   */
  async queueBucket(bucket: Omit<QueuedBucket, 'synced'>) {
    const [error] = await this.queueBuckets([bucket]);
    if (error) throw error;
  },

  /**
   * Varios escaneos en UNA escritura (lote de pegatinas): entran todos a la vez,
   * así que si el móvil cierra la app no queda medio lote.
   * No lanza: devuelve, en el mismo orden, el error de cada uno o null si quedó guardado.
   */
  async queueBuckets(buckets: Omit<QueuedBucket, 'synced'>[]): Promise<(Error | null)[]> {
    const write = this._writeBuckets(buckets);
    const tracked = write.then(() => undefined, () => undefined);
    buckets.forEach(b => inflightWrites.set(b.id, tracked));
    try {
      return await write;
    } finally {
      buckets.forEach(b => {
        if (inflightWrites.get(b.id) === tracked) inflightWrites.delete(b.id);
      });
    }
  },

  /** Espera a que termine la escritura en curso de un escaneo (si la hay) */
  async whenWritten(id: string): Promise<void> {
    await inflightWrites.get(id);
  },

  /** Espera a que no quede ningún escaneo a medio guardar */
  async whenAllWritten(): Promise<void> {
    while (inflightWrites.size > 0) await Promise.all(inflightWrites.values());
  },

  async _writeBuckets(buckets: Omit<QueuedBucket, 'synced'>[]): Promise<(Error | null)[]> {
    const records = await Promise.all(
      buckets.map(async bucket => {
        const record: QueuedBucket = { ...bucket, synced: 0 };
        try {
          return (await encryptRecord('bucket_queue', { ...record })) as QueuedBucket;
        } catch (error) {
          // Store unencrypted rather than lose the record entirely
          logger.error('❌ [Offline] Encryption failed, storing unencrypted:', error);
          return record;
        }
      })
    );
    try {
      await db.bucket_queue.bulkPut(records);
      return records.map(() => null);
    } catch (error) {
      logger.error('❌ [Offline] Failed to queue the batch, saving one by one:', error);
      // Móvil lleno: antes las fotos (copias) que una cubeta
      await dropPhotos().catch(() => undefined);
    }
    // Un registro que no se puede guardar no se lleva por delante a los demás
    return Promise.all(
      records.map(async record => {
        try {
          await db.bucket_queue.put(record);
          return null;
        } catch (dbError) {
          logger.error('❌ [Offline] Failed to queue bucket:', dbError);
          return dbError instanceof Error ? dbError : new Error(String(dbError));
        }
      })
    );
  },

  async getPendingBuckets(): Promise<QueuedBucket[]> {
    return decrypted(await db.bucket_queue.where('synced').equals(0).toArray());
  },

  async markAsSynced(id: string) {
    try {
      await this.whenWritten(id);
      await db.bucket_queue.update(id, { synced: 1 });
    } catch (error) {
      logger.error('❌ [Offline] Failed to mark as synced:', error);
    }
  },

  /** Rechazado por el servidor (semana cerrada, tarjeta desconocida…): no se reintenta */
  async markAsFailed(id: string, reason: string) {
    try {
      await this.whenWritten(id);
      await db.bucket_queue.update(id, { synced: -1, failure_reason: reason.slice(0, 500) });
    } catch (error) {
      logger.error('❌ [Offline] Failed to mark as failed:', error);
    }
  },

  async getPendingCount(): Promise<number> {
    return await db.bucket_queue.where('synced').equals(0).count();
  },

  /**
   * CLEANUP: Remove old synced records to save space.
   * 🔧 M-1 Fix: Use indexed Dexie query instead of in-memory .filter().
   * OLD: .filter() loaded ALL records (~20k+) into RAM before filtering by date.
   * NEW: .where('synced').equals(1) uses the `synced` index to pre-filter,
   *      then .and() applies the timestamp check only on the synced subset.
   */
  async cleanupSynced() {
    const threshold = new Date();
    threshold.setDate(threshold.getDate() - DAYS_TO_KEEP_SYNCED);
    const isoThreshold = toNZST(threshold);

    await db.bucket_queue
      .where('synced').equals(1)
      .and(b => b.timestamp < isoThreshold)
      .delete();
  },

  /**
   * Queue Statistics: pending, synced, errors, oldest pending item
   */
  // 🔧 V10: Use indexed Dexie queries instead of loading all records into memory
  async getQueueStats(): Promise<QueueStats> {
    const [pending, synced, errors] = await Promise.all([
      db.bucket_queue.where('synced').equals(0).count(),
      db.bucket_queue.where('synced').equals(1).count(),
      db.bucket_queue.where('synced').equals(-1).count(),
    ]);

    let oldestPending: string | null = null;
    if (pending > 0) {
      const oldest = await db.bucket_queue
        .where('synced').equals(0)
        .sortBy('timestamp')
        .then(items => items[0] ?? null);  // Dexie sortBy returns array; take first
      if (oldest) {
        oldestPending = oldest.timestamp;
      }
    }

    return {
      pending,
      synced,
      errors,
      oldestPending,
    };
  },

  /**
   * LEGACY STUB: Conflict count (always 0, kept for compatibility)
   */
  getConflictCount: async () => 0,

  /**
   * RETRY: lo rechazado (synced = -1) vuelve a estar pendiente (synced = 0), salvo lo del
   * huerto que la persona tenía antes: esta cuenta no puede enviarlo.
   * Returns the number of items reset.
   */
  async retryFailedItems(): Promise<number> {
    const errors = (await this.getErrorItems()).filter(b => b.failure_reason !== OTHER_ORCHARD);
    await Promise.all(
      errors.map(item => db.bucket_queue.update(item.id, { synced: 0, failure_reason: undefined }))
    );
    return errors.length;
  },

  /** Rechazadas por el servidor, la más antigua primero */
  async getErrorItems(): Promise<QueuedBucket[]> {
    return decrypted(await db.bucket_queue.where('synced').equals(-1).sortBy('timestamp'));
  },

  /** Las que escaneó esta persona en el huerto que tenía antes de que la cambiaran */
  async getScansOfOtherOrchard(userId?: string): Promise<QueuedBucket[]> {
    return (await this.getErrorItems()).filter(
      b => b.failure_reason === OTHER_ORCHARD && !isHeldForOwner({ owner_id: scannerOf(b) }, userId)
    );
  },

  /**
   * CLEAR ERRORS: Remove error items older than specified hours (default: 24)
   */
  async clearErrorItems(olderThanHours = 24): Promise<number> {
    const threshold = new Date();
    threshold.setHours(threshold.getHours() - olderThanHours);
    const isoThreshold = toNZST(threshold);

    const toDelete = await db.bucket_queue
      .where('synced').equals(-1)
      .and(b => b.timestamp < isoThreshold)
      .toArray();

    await Promise.all(toDelete.map(item => db.bucket_queue.delete(item.id)));
    return toDelete.length;
  },
};