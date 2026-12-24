/**
 * Ciclo de vida de la sesión: comprobación inicial (reapertura de la PWA)
 * y escucha de onAuthStateChange (SIGNED_IN, SIGNED_OUT, TOKEN_REFRESHED,
 * MFA_CHALLENGE_VERIFIED).
 * @module context/auth/useAuthLifecycle
 */
import { useEffect, type MutableRefObject } from 'react';
import { logger } from '@/utils/logger';
import { supabase } from '@/services/supabase';
import { db } from '@/services/db';
import { unsentWorkIfKnown } from '@/services/pendingWork.service';
import { syncService } from '@/services/sync.service';
import { messageOutbox } from '@/services/message-outbox.service';
import { releaseDevice } from '@/services/deviceOwner';
import type { LoadUserResult } from '@/hooks/useAuthSession';
import { notePasswordRecovery } from '@/services/passwordRecovery';
import { TAB_ID_KEY } from '@/services/authStorageKey';
import {
  deviceSessions, dropSession, isTokenExpired, readStoredSession, SIGNING_OUT_KEY, tokenClaims, whoIsSigningOut,
} from '@/services/storedSession';
import type { AuthState } from '../auth.types';
import { decideAuthChange } from './authLogic';

interface AuthLifecycleDeps {
  /** Ref al valor actual de isAuthenticated (BUG-1: evita el closure obsoleto) */
  isAuthenticatedRef: MutableRefObject<boolean>;
  /** Ref a true mientras la persona está cerrando sesión (signOut también emite SIGNED_OUT) */
  isSigningOutRef: MutableRefObject<boolean>;
  /** Ref a la persona que está dentro */
  userIdRef: MutableRefObject<string | undefined>;
  loadUserData: (userId: string, options?: { fromDevice?: boolean }) => Promise<LoadUserResult>;
  signOut: () => Promise<boolean>;
  /** Acaba un cierre de sesión que se quedó a medias; true si era de esta pestaña */
  finishSignOut: (userId: string) => Promise<boolean>;
  updateAuthState: (updates: Partial<AuthState>) => void;
  /** Apunta con qué sesión del servidor se está (no hace nada si es la misma) */
  noteSession: (sessionId: string) => void;
  /** Relee la ficha de la persona por si un admin la cambió (estable entre renders) */
  refreshProfile: () => Promise<void>;
}

/**
 * Sesión perdida: sin nada pendiente se cierra; con pendientes se pide volver a
 * entrar, nunca signOut (R8-Fix2: saltaba el aviso V27 y se borraba Dexie). No
 * se intenta renovar: SIGNED_OUT llega con la sesión ya quitada del navegador.
 */
async function handleSessionLost(deps: AuthLifecycleDeps): Promise<void> {
  const userId = deps.userIdRef.current;
  // Sigue dentro en otra pestaña (p. ej. cambió allí la contraseña, que cierra las demás
  // sesiones): esta continúa con esa, sin borrar nada ni pedir la contraseña
  const sameElsewhere = deviceSessions().find(s => s.user.id === userId);
  if (sameElsewhere) {
    sessionStorage.setItem(TAB_ID_KEY, sameElsewhere.tabId);
    window.location.reload();
    return;
  }
  const pendingCount = await unsentWorkIfKnown(userId);
  if (pendingCount === 0) {
    await deps.signOut();
    return;
  }
  logger.warn(`[Auth] Session lost with ${pendingCount ?? 'unknown'} pending items — showing re-auth modal`);
  deps.updateAuthState({ needsReAuth: true });
}

/** Con señal mala, cuánto se espera a renovar el token antes de abrir con lo guardado */
const RENEW_WAIT_MS = 3000;

/**
 * Sesión guardada al arrancar. Con el token caducado (dura 1 h) y sin señal,
 * supabase-js contesta «no hay sesión» tras 30 s: la pantalla se quedaba cargando
 * o pedía una contraseña que sin señal no sirve. Se abre con la sesión y el perfil
 * que hay en el móvil (hasta 7 días); nada se envía hasta renovar el token.
 */
async function openStoredSession(deps: AuthLifecycleDeps): Promise<void> {
  const leaving = whoIsSigningOut();
  if (leaving) {
    // Mientras se acaba (segundos, con mala señal) no se abre la cuenta de quien ya había salido
    deps.isSigningOutRef.current = true;
    const left = await deps.finishSignOut(leaving).catch(e => {
      // Sin ese trozo de la app no se puede acabar: queda apuntado para la próxima vez
      logger.warn('[Auth] Could not finish the sign-out:', e);
      return false;
    });
    if (left) return;
    deps.isSigningOutRef.current = false;
  }
  const stored = readStoredSession();
  const fromServer = supabase.auth
    .getSession()
    .then(({ data }) => data.session)
    .catch(() => null);
  const session = await (stored && isTokenExpired(stored)
    ? Promise.race([
        fromServer,
        new Promise<null>(resolve => setTimeout(() => resolve(null), RENEW_WAIT_MS)),
      ])
    : fromServer);
  // Mientras se renovaba, la persona cerró sesión en otra pestaña
  if (deps.isSigningOutRef.current) return;
  if (session?.user) {
    const sessionId = tokenClaims(session.access_token).session_id;
    if (sessionId) deps.noteSession(sessionId);
    deps.updateAuthState({ user: session.user });
    await deps.loadUserData(session.user.id);
    return;
  }
  // Si el servidor hubiera rechazado la sesión, ya no estaría guardada
  const kept = readStoredSession();
  if (!kept) {
    deps.updateAuthState({ isLoading: false });
    await releaseDevice();
    return;
  }
  logger.warn('[Auth] No signal to renew the session — opening with what is on this device');
  if (kept.claims.session_id) deps.noteSession(kept.claims.session_id);
  deps.updateAuthState({ user: kept.user });
  const { userData } = await deps.loadUserData(kept.user.id, { fromDevice: true });
  // El servidor la rechazó mientras se abría: SIGNED_OUT llegó antes de estar dentro
  if (userData && !readStoredSession()) await handleSessionLost(deps);
}

/** Lo que tarda como mucho un cierre de sesión en otra pestaña; después se recarga igual */
const SIGN_OUT_ELSEWHERE_MS = 20_000;

/**
 * Esta persona cierra sesión en otra pestaña: esta espera a que acabe (la otra es la que
 * pregunta por lo pendiente y borra) y se recarga, que la deja en la pantalla de entrar.
 */
function followSignOutElsewhere(deps: AuthLifecycleDeps): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Con el token por renovar tarda en saberse quién está dentro, y el cierre no le llegaba
  const opening = readStoredSession()?.user.id;
  const onStorage = ({ key, newValue }: StorageEvent) => {
    if (key !== SIGNING_OUT_KEY && key !== null) return;
    if (newValue && newValue === (deps.userIdRef.current ?? opening)) {
      deps.isSigningOutRef.current = true;
      timer = setTimeout(() => window.location.reload(), SIGN_OUT_ELSEWHERE_MS);
    } else if (!newValue && (timer || !db.isOpen())) {
      // También una pestaña sin nadie dentro: el cierre borró la base y la suya ya no se vuelve a
      // abrir, así que lo que apuntara quien entrase aquí no se guardaba
      clearTimeout(timer);
      // Una renovación que contestó tarde pudo volver a guardar la sesión que la otra quitó
      if (timer) dropSession(sessionStorage.getItem(TAB_ID_KEY) ?? '');
      window.location.reload();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    clearTimeout(timer);
    window.removeEventListener('storage', onStorage);
  };
}

export function useAuthLifecycle(deps: AuthLifecycleDeps): void {
  useEffect(() => {
    const stopFollowing = followSignOutElsewhere(deps);
    // 1. Sesión guardada al arrancar
    void openStoredSession(deps);

    // 2. Cambios de sesión. El callback es síncrono a propósito: supabase-js lo
    // espera con su cerrojo cogido, así que un await de supabase.auth aquí dentro
    // (cerrar sesión, renovar) se esperaba a sí mismo y ninguna llamada más al
    // servidor contestaba. Lo que use el cliente va en setTimeout, ya fuera.
    let lostHandled = false;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      // Otra persona entró en una pestaña que comparte la clave de sesión con esta (pestaña
      // duplicada): seguir aquí mostraba a una y firmaba con el token de la otra
      const here = deps.userIdRef.current;
      if (session?.user && here && session.user.id !== here && deps.isAuthenticatedRef.current) {
        window.location.reload();
        return;
      }
      const action = decideAuthChange(
        event,
        !!session?.user,
        !!session,
        deps.isAuthenticatedRef.current
      );
      if (event === 'TOKEN_REFRESHED') {
        logger.info('[Auth] Token refreshed silently in background');
        // Pudo caducar sin señal: lo que esperaba un token válido ya puede salir
        setTimeout(() => {
          void deps.refreshProfile();
          Promise.all([syncService.processQueue(), messageOutbox.flush()]).catch(e =>
            logger.warn('[Auth] Could not send what was waiting for the new token:', e)
          );
        }, 0);
      }
      if (event === 'PASSWORD_RECOVERY') notePasswordRecovery(session?.access_token);
      // Entrar otra vez (caja de sesión perdida) abre una sesión nueva solo con
      // contraseña: MFAGuard vuelve a pedir el código cuando esto cambia
      const sessionId = tokenClaims(session?.access_token).session_id;
      if (sessionId) deps.noteSession(sessionId);
      // Código 2FA aceptado: el token pasa a aal2. supabase-js no se lo pasa al
      // realtime en este evento (solo en SIGNED_IN/TOKEN_REFRESHED) y la BD no
      // da datos a un rol privilegiado con aal1: hay que pasarlo y recargar
      if (event === 'MFA_CHALLENGE_VERIFIED' && session?.access_token) {
        supabase.realtime.setAuth(session.access_token);
        deps.updateAuthState({ mfaVerifiedAt: Date.now() });
      }
      if (session) lostHandled = false;
      if (action === 'load-session-user' && session?.user && !deps.isSigningOutRef.current) {
        const { user } = session;
        // BUG-2: guardar el User completo de la sesión
        deps.updateAuthState({ user });
        setTimeout(() => void deps.loadUserData(user.id), 0);
      } else if (action === 'session-lost' && !deps.isSigningOutRef.current && !lostHandled) {
        // Una sola vez: signOut() vuelve a emitir SIGNED_OUT
        lostHandled = true;
        setTimeout(() => void handleSessionLost(deps), 0);
      } else if (event === 'SIGNED_OUT' && !deps.isAuthenticatedRef.current && !deps.isSigningOutRef.current) {
        // El servidor rechazó la sesión guardada estando en la pantalla de entrar
        setTimeout(() => void releaseDevice(), 0);
      }
    });

    return () => {
      stopFollowing();
      subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Solo al montar: la suscripción no debe re-suscribirse con cada cambio de estado
}
