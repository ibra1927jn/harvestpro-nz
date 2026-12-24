/**
 * De quién es cada cambio de la cola. Si la sesión se perdió con la app cerrada,
 * la siguiente persona que entraba en ese móvil enviaba lo pendiente como suyo:
 * fichajes a nombre de otro, o rechazados por no ser de su equipo.
 */
import { supabase } from '../supabase';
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

/** ¿Es de otra persona? Espera en el móvil hasta que vuelva a entrar */
export function isHeldForOwner(item: Pick<QueuedSyncItem, 'owner_id'>, userId: string | null | undefined): boolean {
  return userId !== undefined && !!item.owner_id && item.owner_id !== userId;
}
