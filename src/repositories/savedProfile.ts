/**
 * Copia del perfil guardada en el móvil (auth_cache), para abrir con mala señal.
 */
import { db } from '@/services/db';

/**
 * Cuánto se espera al servidor antes de abrir con la copia. Una conexión colgada no
 * falla hasta los 30 s y se reintenta 3 veces: la app tardaba minuto y medio en abrir.
 * Son los 5 s que esperaba el service worker, que ya no guarda este dato (lleva el
 * correo y el teléfono).
 */
export const PROFILE_PATIENCE_MS = 5000;

/** La copia, si el servidor tarda más de la cuenta y tiene menos de `maxAgeMs`; si no, null */
export async function savedProfileIfSlow(
  answer: Promise<unknown>,
  userId: string,
  maxAgeMs: number
): Promise<Record<string, unknown> | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = await Promise.race([
    answer.then(() => false, () => false),
    new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(true), PROFILE_PATIENCE_MS); }),
  ]);
  clearTimeout(timer);
  if (!slow) return null;
  const saved = await db.auth_cache.get(userId).catch(() => undefined);
  return saved && Date.now() - saved.cached_at < maxAgeMs ? saved.profile : null;
}
