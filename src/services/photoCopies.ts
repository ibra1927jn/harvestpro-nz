/**
 * Fotos ya vistas que se quedan en el móvil (photoCache.ts). Solo son copias: se tiran
 * enteras al salir o al cambiar de persona, y antes de perder trabajo sin enviar.
 */
import { logger } from '@/utils/logger';

export const PHOTO_CACHE = 'harvestpro-photos';

export async function dropPhotos(): Promise<void> {
  // Sin contexto seguro (http) no existe `caches`
  if (typeof caches !== 'undefined') await caches.delete(PHOTO_CACHE);
}

/** Guarda trabajo sin enviar. Si no cabe, le hacen sitio las fotos */
export async function keepWork<T>(write: () => PromiseLike<T>): Promise<T> {
  try {
    return await write();
  } catch (e) {
    logger.warn('[Phone] Unsent work did not fit, dropping the saved photos:', e);
    await dropPhotos().catch(() => undefined);
    return write();
  }
}
