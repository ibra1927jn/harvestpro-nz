/**
 * Fotos privadas (chat e inspecciones) ya vistas, guardadas en el móvil.
 *
 * El enlace firmado es distinto cada vez y la caché del navegador nunca las reconocía: diez
 * fotos del chat eran 4,3 MB en cada apertura de la app. Aquí van por persona y por ruta (lo
 * que hay en una ruta no cambia) y con un tope: salen primero las que se guardaron antes.
 */
import { logger } from '@/utils/logger';
import { dropPhotos, PHOTO_CACHE } from './photoCopies';
import { readStoredSession } from './storedSession';
import { supabase } from './supabase';

/** Unas 70 fotos del chat */
export const PHOTO_CACHE_MAX_BYTES = 30 * 1024 * 1024;
const SIZE = 'x-hp-size';

/** Bajadas en marcha: quien sale del chat y vuelve espera a la misma */
const onTheWay = new Map<string, { since: number; photo: Promise<Blob | null> }>();
/** Pasado esto se da por colgada y se pide otra vez */
const HUNG_MS = 120_000;

/** Lo que bajó una persona no se le enseña a otra. Sin sesión no se guarda nada */
function keyOf(bucket: string, path: string): string | null {
  const person = readStoredSession()?.user.id;
  return person ? `/_photos/${person}/${bucket}/${encodeURIComponent(path)}` : null;
}

async function savedPhoto(key: string): Promise<Blob | null> {
  try {
    const hit = await (await caches.open(PHOTO_CACHE)).match(key);
    return hit ? await hit.blob() : null;
  } catch {
    return null;
  }
}

/** Guarda una foto: la que se acaba de bajar o, al subirla, la propia */
export async function savePhoto(bucket: string, path: string, photo: Blob): Promise<void> {
  const key = keyOf(bucket, path);
  if (!key) return;
  try {
    const cache = await caches.open(PHOTO_CACHE);
    await cache.put(key, new Response(photo, { headers: { 'content-type': photo.type, [SIZE]: String(photo.size) } }));
    let room = PHOTO_CACHE_MAX_BYTES;
    for (const saved of [...(await cache.keys())].reverse()) {
      room -= Number((await cache.match(saved))?.headers.get(SIZE));
      if (room < 0) await cache.delete(saved);
    }
  } catch (e) {
    // Se ve igual. Si es que el móvil está lleno, el sitio es para el trabajo sin enviar
    logger.warn('[Photos] Could not keep a photo on this phone:', e);
    await dropPhotos().catch(() => undefined);
  }
}

async function download(bucket: string, path: string, key: string | null): Promise<Blob | null> {
  try {
    const { data, error } = await supabase.storage.from(bucket).download(path);
    if (error) throw error;
    // Quien la pidió puede haber salido mientras bajaba
    if (key && key === keyOf(bucket, path)) void savePhoto(bucket, path, data);
    return data;
  } catch (e) {
    logger.warn('[Photos] Could not download a photo:', e);
    return null;
  } finally {
    if (key) onTheWay.delete(key);
  }
}

/** La foto guardada o, si no está (o no se pudo dibujar: `fresh`), bajada. null = no se pudo */
export async function loadPhoto(bucket: string, path: string, fresh: boolean): Promise<Blob | null> {
  const key = keyOf(bucket, path);
  if (!key) return download(bucket, path, key);
  const saved = fresh ? null : await savedPhoto(key);
  if (saved) return saved;
  const going = onTheWay.get(key);
  if (going && performance.now() - going.since < HUNG_MS) return going.photo;
  const photo = download(bucket, path, key);
  onTheWay.set(key, { since: performance.now(), photo });
  return photo;
}
