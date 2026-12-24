/**
 * De quién es cada cambio de la cola. Si la sesión se perdió con la app cerrada,
 * la siguiente persona que entraba en ese móvil enviaba lo pendiente como suyo:
 * fichajes a nombre de otro, o rechazados por no ser de su equipo.
 */
import { supabase } from '../supabase';
import { isTokenExpired, readStoredSession } from '../storedSession';
import { MFA_ENFORCED, mfaRequiredFor } from '@/config/mfa';
import type { QueuedSyncItem } from '../db';

/** Quien está usando la app (del store: también sin red). Import diferido: el store importa la cola */
export async function currentOwner(): Promise<Pick<QueuedSyncItem, 'owner_id' | 'owner_name'>> {
  try {
    const { useHarvestStore } = await import('@/stores/useHarvestStore');
    const user = useHarvestStore.getState().currentUser;
    return user?.id ? { owner_id: user.id, owner_name: user.name } : {};
  } catch {
    return {};
  }
}

/**
 * Con qué cuenta se enviaría ahora (la sesión real, no la del store: al entrar
 * otra persona el store tarda un momento en cambiar). null = nadie ha entrado;
 * undefined = no se sabe.
 */
export async function sessionUserId(): Promise<string | null | undefined> {
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.user.id ?? null;
  } catch {
    return undefined;
  }
}

/**
 * La persona sigue dentro, pero su token caducó y aún no se ha podido renovar
 * (app reabierta sin señal): nada llegaría, así que se espera sin gastar reintentos.
 */
export async function isWaitingForToken(): Promise<boolean> {
  const stored = readStoredSession();
  return !!stored && isTokenExpired(stored) && !(await sessionUserId());
}

/** ¿Es de otra persona? Espera en el móvil hasta que vuelva a entrar */
export function isHeldForOwner(item: Pick<QueuedSyncItem, 'owner_id'>, userId: string | null | undefined): boolean {
  return userId !== undefined && !!item.owner_id && item.owner_id !== userId;
}

/**
 * Un rol con 2FA obligatorio que solo ha puesto la contraseña: el servidor le
 * rechaza todo con 403 y la cola lo daba por perdido. Se espera al código
 * (MFAGuard relanza la cola al verificarlo). Lo dice el token local, sin red.
 * Si aún no se sabe el rol, espera quien tiene un 2FA que todavía no ha usado.
 */
export async function isWaitingFor2FA(): Promise<boolean> {
  try {
    const { useHarvestStore } = await import('@/stores/useHarvestStore');
    const role = useHarvestStore.getState().currentUser?.role;
    if (!MFA_ENFORCED || (role && !mfaRequiredFor(role))) return false;
    const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    return data?.currentLevel === 'aal1' && (!!role || data.nextLevel === 'aal2');
  } catch {
    return false;
  }
}

/** El mismo caso dicho por el servidor (requireRole), si aquí aún no se sabía el rol */
export function isMissing2FA(error: unknown): boolean {
  const message = (error as { message?: unknown } | null)?.message;
  return typeof message === 'string' && message.startsWith('Two-factor authentication required');
}
