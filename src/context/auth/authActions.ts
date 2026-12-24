/**
 * Acciones de autenticación sin estado React: reset de contraseña y limpieza al
 * cerrar sesión (el alta con invitación está en registration.ts).
 * Extraídas de AuthContext.tsx (que sigue siendo la única excepción S-1
 * que usa `supabase` directamente; este módulo forma parte de ella). Se carga después de
 * entrar, no al arrancar: así funciona también sin señal y no pesa en la primera pantalla.
 * @module context/auth/authActions
 */
import { logger } from '@/utils/logger';
import { supabase } from '@/services/supabase';
import { db } from '@/services/db';
import { unsentWorkIfKnown } from '@/services/pendingWork.service';
import { notificationService } from '@/services/notification.service';
import { clearSentryUser } from '@/config/sentry';
import { analytics } from '@/config/analytics';
import { newTabId, TAB_ID_KEY } from '@/services/authStorageKey';
import { NOTIFICATION_PREFS_KEY, releaseDevice } from '@/services/deviceOwner';
import { forgetPerson, isSharedWithOthers } from '@/services/sharedDevice';
import { deviceSessions, dropSession, readStoredSession, SIGNING_OUT_KEY } from '@/services/storedSession';
import { clearDeviceTrust } from '@/services/deviceTrust.service';
import { edgeFunctionWarmupService } from '@/services/edgeFunctionWarmup.service';
import { pendingSignOutMessage } from './authLogic';

/** Email de reset de contraseña vía Supabase */
export async function sendPasswordReset(email: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/login`,
  });
  if (error) throw error;
}

/**
 * V27: si hay registros sin sincronizar pide confirmación explícita. Los de otra persona
 * no cuentan: se quedan en el móvil. Devuelve false si se cancela el cierre de sesión.
 */
export async function confirmSignOutWithPendingData(userId: string | undefined): Promise<boolean> {
  const pendingCount = (await unsentWorkIfKnown(userId)) ?? '?';
  if (pendingCount === 0) return true;
  if (!window.confirm(pendingSignOutMessage(pendingCount))) return false;
  logger.warn(`[Auth] User forced sign-out with ${pendingCount} pending items — DATA WILL BE LOST`);
  return true;
}

/** Este móvil deja de recibir los avisos push de quien se va. Sin red no espera más de 3 s */
async function stopPush(): Promise<void> {
  await Promise.race([
    import('@/services/push.service').then(m => m.pushService.forgetDevice()).catch(() => undefined),
    new Promise(resolve => setTimeout(resolve, 3000)),
  ]);
}

/**
 * Sesión perdida en un móvil compartido y sigue otra persona. No es un cierre de
 * sesión: lo que no se subió se queda, y espera a que su dueño vuelva a entrar.
 */
export async function handOverDevice(userId: string | undefined): Promise<void> {
  logger.warn('[Auth] Handing the device over to another account — unsent work is kept');
  notificationService.stopChecking();
  clearSentryUser();
  if (userId) await clearDeviceTrust(userId);
  await stopPush();
  localStorage.removeItem(NOTIFICATION_PREFS_KEY);
  await releaseDevice();
  window.location.reload();
}

/**
 * Las sesiones de esta persona en otras pestañas de ESTE dispositivo: se quitan ya (sin
 * señal también) y se cierran en el servidor si se puede. Las de sus otros móviles y las
 * de otras personas siguen.
 */
async function closeOtherTabs(userId: string): Promise<void> {
  try {
    localStorage.setItem(SIGNING_OUT_KEY, userId);
  } catch (e) {
    logger.warn('[Auth] Could not announce the sign-out on this device:', e);
  }
  const thisTab = sessionStorage.getItem(TAB_ID_KEY);
  const others = deviceSessions().filter(s => s.user.id === userId && s.tabId !== thisTab);
  others.forEach(s => dropSession(s.tabId));
  await Promise.allSettled(others.map(s => supabase.auth.admin.signOut(s.accessToken, 'local')));
}

/** Para servicios en segundo plano y cierra la sesión de Supabase */
export async function teardownSession(userId: string | undefined): Promise<void> {
  const otherTabs = userId ? closeOtherTabs(userId) : undefined;
  // R9-Fix7: parar el temporizador evita 401 tras el logout
  notificationService.stopChecking();
  clearSentryUser();
  analytics.trackLogout();
  // No consumir llamadas de warmup tras el logout
  edgeFunctionWarmupService.stop();
  // Confianza MFA del dispositivo (web + Android)
  if (userId) await clearDeviceTrust(userId);
  // Con la sesión aún válida: la fila del servidor solo la puede borrar su dueño
  await stopPush();
  // U6: cerrar canales realtime ANTES de borrar la sesión
  supabase.removeAllChannels();
  // Alcance local a propósito (no 'global'): cada pestaña tiene su propia sesión
  // (authStorageKey.ts) y 'global' cerraría también los otros móviles de la persona,
  // que pueden tener fichajes o cubetas sin subir y quedarse sin poder entrar sin
  // cobertura; MFAGuard además llama a signOut al cancelar el 2FA. Lo que queda en
  // ESTE dispositivo lo borra wipeLocalData. Sin señal y con el token caducado,
  // supabase-js espera a renovarlo antes de cerrar: 5 s y se borra igual.
  await Promise.race([
    Promise.all([supabase.auth.signOut({ scope: 'local' }), otherTabs]),
    new Promise(resolve => setTimeout(resolve, 5000)),
  ]);
}

/** Cierre ya confirmado: sesión, lo que deja en el dispositivo y recarga */
export async function leaveDevice(userId: string | undefined): Promise<void> {
  try {
    await teardownSession(userId);
  } catch (error) {
    logger.error('Error signing out from Supabase:', error);
  }
  await wipeLocalData(userId);
  // V26: recarga para recrear Dexie (la instancia JS apunta a una BD borrada)
  window.location.reload();
}

/**
 * El móvil cerró la app a medias de un cierre de sesión: se termina al abrirla. Devuelve
 * true si era de quien estaba en esta pestaña (se recarga y no hay que abrir nada).
 */
export async function finishSignOut(userId: string): Promise<boolean> {
  const here = readStoredSession()?.user.id ?? userId;
  if (here === userId) await leaveDevice(userId);
  else await forgetPerson(userId);
  return here === userId;
}

/**
 * U6: borra todo lo que la sesión deja en el dispositivo para no filtrar datos en
 * una tablet compartida: Dexie, la Cache Storage (el service worker guarda ahí
 * respuestas de la API en `supabase-api-cache`, además de imágenes y chunks),
 * localStorage y sessionStorage. Cada paso es independiente: si uno falla, los
 * demás se hacen igual. Si aquí queda algo de otra persona, solo se borra lo de esta.
 */
export async function wipeLocalData(userId?: string): Promise<void> {
  if (userId && (await isSharedWithOthers(userId))) {
    logger.info('[Auth] The device also holds data of another person — clearing only this account');
    await forgetPerson(userId);
    // Lo demás de localStorage (avisos, idioma…) lo usa quien siga dentro en otra pestaña
    if (deviceSessions().length === 0) localStorage.clear();
    // Pestaña nueva: con la de antes, o sin ninguna, se abriría la sesión de la otra persona
    sessionStorage.clear();
    sessionStorage.setItem(TAB_ID_KEY, newTabId());
    return;
  }
  try {
    // Otra pestaña puede tener la base cogida: no se espera para siempre
    await Promise.race([
      db.delete(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timed out')), 5000)),
    ]);
  } catch (e) {
    logger.error('[Auth] Dexie wipe failed:', e);
  }
  try {
    // Sin contexto seguro (http) no existe `caches`
    if (typeof caches !== 'undefined') {
      // Menos la app instalada: sin ella el siguiente no podía abrirla sin señal
      const names = (await caches.keys()).filter(name => !name.startsWith('workbox-precache'));
      await Promise.all(names.map(name => caches.delete(name)));
    }
  } catch (e) {
    logger.error('[Auth] Cache Storage wipe failed:', e);
  }
  try {
    localStorage.clear();
  } catch (e) {
    logger.error('[Auth] localStorage wipe failed:', e);
  }
  try {
    sessionStorage.clear();
  } catch (e) {
    logger.error('[Auth] sessionStorage wipe failed:', e);
  }
}
