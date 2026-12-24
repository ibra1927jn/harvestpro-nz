/**
 * Copia del perfil guardada en el móvil (auth_cache), para abrir con mala señal.
 */
import { db, type CachedAuthProfile } from '@/services/db';

/**
 * Cuánto se espera al servidor antes de abrir con la copia. Una conexión colgada no
 * falla hasta los 30 s y se reintenta 3 veces: la app tardaba minuto y medio en abrir.
 * Son los 5 s que esperaba el service worker, que ya no guarda este dato (lleva el
 * correo y el teléfono).
 */
export const PROFILE_PATIENCE_MS = 5000;

/** Sin copia con la que abrir, cuánto se insiste en total antes de decir que no hay conexión */
const GIVE_UP_MS = 20_000;

/** `reached` se resuelve (con null) al acabarse el plazo total */
export function giveUpTimer(): { reached: Promise<null>; stop: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const reached = new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), GIVE_UP_MS); });
  return { reached, stop: () => clearTimeout(timer) };
}

/** La base del móvil puede no contestar nunca (bloqueada por otra pestaña): sin copia, y se sigue */
export async function readSavedProfile(userId: string): Promise<CachedAuthProfile | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const saved = await Promise.race([
    db.auth_cache.get(userId),
    new Promise<undefined>(resolve => { timer = setTimeout(() => resolve(undefined), 3000); }),
  ]).catch(() => undefined);
  clearTimeout(timer);
  return saved;
}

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
  const saved = await readSavedProfile(userId);
  return saved && Date.now() - saved.cached_at < maxAgeMs ? saved.profile : null;
}
