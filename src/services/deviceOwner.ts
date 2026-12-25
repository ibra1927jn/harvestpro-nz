/**
 * De quién son las copias guardadas en este dispositivo (perfil, cuadrilla, ajustes
 * de pago, respuestas de la API). Cerrar sesión lo borra todo, pero si la sesión
 * terminaba con la app cerrada se quedaban para quien usara después el móvil o el
 * PC, aunque entrara con su propia cuenta.
 *
 * Aquí nunca se toca lo que no se ha subido (sync_queue, bucket_queue,
 * message_queue, dead_letter_queue, pending_files), que lleva el id de su dueño y
 * espera a que vuelva, ni sync_meta: sin su sal no se puede descifrar.
 */
import { logger } from '@/utils/logger';
import { dropPhotos } from './photoCopies';
import { deviceSessions } from './storedSession';
import { db } from './db';

export const OWNER_KEY = 'harvestpro_data_owner';
/** La única caché del service worker con datos de personas (vite.config.ts) */
const API_CACHE = 'supabase-api-cache';

/** Quién está de permiso, para el pase de lista sin señal (lo guarda useLeave.ts) */
export const ON_LEAVE_KEY = 'harvestpro_on_leave';

/** Suscripción push de este dispositivo (la guarda push.service.ts) */
export const PUSH_ENDPOINT_KEY = 'harvestpro_push_endpoint';

/** Qué avisos quiere recibir aquí, y cuáles ha visto hoy (notification.service.ts) */
export const ALERT_PREFS_KEY = 'harvestpro_notification_prefs';
export const ALERTS_SHOWN_KEY = 'harvestpro_alerts_shown';
/** Quién los eligió: aparte de OWNER_KEY, que se borra al caducar la sesión */
const ALERTS_OWNER_KEY = 'harvestpro_alerts_owner';

/**
 * ¿Puede quedar aquí la suscripción push de alguien? El apunte no basta: se borraba al
 * salir aunque la suscripción siguiera en el navegador. Sin permiso no hay ninguna.
 */
export function mayHavePush(): boolean {
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') return true;
  try {
    return localStorage.getItem(PUSH_ENDPOINT_KEY) !== null;
  } catch {
    return false;
  }
}

/** Import diferido: el store importa la cola, y la cola la sesión */
const getStore = async () => (await import('@/stores/useHarvestStore')).useHarvestStore;

/** Con IndexedDB bloqueada por otra pestaña, un borrado puede no contestar nunca */
const STEP_TIMEOUT_MS = 3000;

/** Un paso que falla o se cuelga no impide los demás ni entrar en la app */
export async function attempt(what: string, step: () => unknown): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      step(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('timed out')), STEP_TIMEOUT_MS);
      }),
    ]);
  } catch (e) {
    logger.error(`[DeviceOwner] Could not clear ${what}:`, e);
  } finally {
    clearTimeout(timer);
  }
}

/** Borrado en curso: quien entra espera a que acabe, para que no le borre lo suyo */
let clearing: Promise<void> = Promise.resolve();

export function clearPersonalCopies(keepProfilesOf: string[] = []): Promise<void> {
  clearing = clearing.then(() => clearAll(keepProfilesOf));
  return clearing;
}

async function clearAll(keepProfilesOf: string[]): Promise<void> {
  // Primero la memoria: el store se vuelve a guardar entero con cada cambio
  await attempt('the saved store', async () => {
    const store = await getStore();
    const unsent = store.getState().buckets.filter(b => !b.synced);
    store.setState({ ...store.getInitialState(), buckets: unsent }, true);
    store.persist.clearStorage();
  });
  await attempt('the API answers', () => (typeof caches === 'undefined' ? undefined : caches.delete(API_CACHE)));
  await attempt('the photos', dropPhotos);
  // El de quien entra se queda: sin señal es lo único con lo que puede abrir la app
  await attempt('the profiles', () => db.auth_cache.where('id').noneOf(keepProfilesOf).delete());
  await attempt('the data copies', () =>
    Promise.all([db.user_cache, db.settings_cache, db.runners_cache, db.sync_conflicts].map(table => table.clear()))
  );
  await attempt('who is on leave', () => localStorage.removeItem(ON_LEAVE_KEY));
  await attempt('the owner', () => localStorage.removeItem(OWNER_KEY));
}

/** Va a usar el dispositivo esta persona: fuera las copias de cualquier otra, antes de cargar nada */
export async function claimDevice(userId: string): Promise<void> {
  await clearing;
  // El usuario del store: en los móviles que ya tenían la app aún no hay dueño apuntado
  const owners: (string | null | undefined)[] = [];
  await attempt('the previous owner', async () => {
    owners.push(localStorage.getItem(OWNER_KEY), (await getStore()).getState().currentUser?.id);
  });
  if (owners.some(owner => owner && owner !== userId)) {
    logger.info('[DeviceOwner] A different person signed in — clearing the copies of the previous one');
    await clearPersonalCopies([userId]);
  }
  // Los avisos no pasan a la siguiente persona; si vuelve la misma, siguen como los dejó
  await attempt('the alert settings', () => {
    if ([localStorage.getItem(ALERTS_OWNER_KEY), ...owners].some(owner => owner && owner !== userId)) {
      localStorage.removeItem(ALERT_PREFS_KEY);
      localStorage.removeItem(ALERTS_SHOWN_KEY);
    }
    localStorage.setItem(ALERTS_OWNER_KEY, userId);
  });
  await attempt('other profiles', () => db.auth_cache.where('id').notEqual(userId).delete());
  await attempt('the owner', () => localStorage.setItem(OWNER_KEY, userId));
}

/**
 * La app está sin sesión: las copias ya no son de nadie que pueda abrirlas. Sin
 * señal NO se llama (la sesión sigue guardada), y si otra pestaña tiene la suya
 * las sigue usando ella.
 */
export async function releaseDevice(): Promise<void> {
  if (deviceSessions().length > 0) return;
  await clearPersonalCopies();
  // Sin sesión la fila del servidor no se puede borrar: se corta en el navegador, y el
  // servidor la quita cuando el siguiente aviso no llega
  await attempt('the push notices', async () => {
    if (mayHavePush()) await (await import('./push.service')).pushService.disable();
  });
}
