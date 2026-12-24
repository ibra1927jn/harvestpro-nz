/**
 * Ciclo de vida de la sesión: comprobación inicial (reapertura de la PWA)
 * y escucha de onAuthStateChange (SIGNED_IN, SIGNED_OUT, TOKEN_REFRESHED,
 * MFA_CHALLENGE_VERIFIED).
 * @module context/auth/useAuthLifecycle
 */
import { useEffect, type MutableRefObject } from 'react';
import { logger } from '@/utils/logger';
import { supabase } from '@/services/supabase';
import { countUnsentWork } from '@/services/pendingWork.service';
import { tokenClaims } from '@/services/storedSession';
import type { AuthState } from '../auth.types';
import { decideAuthChange } from './authLogic';

interface AuthLifecycleDeps {
  /** Ref al valor actual de isAuthenticated (BUG-1: evita el closure obsoleto) */
  isAuthenticatedRef: MutableRefObject<boolean>;
  /** Ref a true mientras la persona está cerrando sesión (signOut también emite SIGNED_OUT) */
  isSigningOutRef: MutableRefObject<boolean>;
  loadUserData: (userId: string) => Promise<unknown>;
  signOut: () => Promise<boolean>;
  updateAuthState: (updates: Partial<AuthState>) => void;
  /** Apunta con qué sesión del servidor se está (no hace nada si es la misma) */
  noteSession: (sessionId: string) => void;
}

/**
 * Sesión perdida: sin nada pendiente se cierra; con pendientes se pide volver a
 * entrar, nunca signOut (R8-Fix2: saltaba el aviso V27 y se borraba Dexie). No
 * se intenta renovar: SIGNED_OUT llega con la sesión ya quitada del navegador.
 */
async function handleSessionLost(deps: AuthLifecycleDeps): Promise<void> {
  const pendingCount = await countUnsentWork();
  if (pendingCount === 0) {
    await deps.signOut();
    return;
  }
  logger.warn(`[Auth] Session lost with ${pendingCount} pending items — showing re-auth modal`);
  deps.updateAuthState({ needsReAuth: true });
}

export function useAuthLifecycle(deps: AuthLifecycleDeps): void {
  useEffect(() => {
    // 1. Sesión guardada al arrancar
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        deps.loadUserData(session.user.id);
      } else {
        deps.updateAuthState({ isLoading: false });
      }
    });

    // 2. Cambios de sesión. El callback es síncrono a propósito: supabase-js lo
    // espera con su cerrojo cogido, así que un await de supabase.auth aquí dentro
    // (cerrar sesión, renovar) se esperaba a sí mismo y ninguna llamada más al
    // servidor contestaba. Lo que use el cliente va en setTimeout, ya fuera.
    let lostHandled = false;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      const action = decideAuthChange(
        event,
        !!session?.user,
        !!session,
        deps.isAuthenticatedRef.current
      );
      if (event === 'TOKEN_REFRESHED') {
        logger.info('[Auth] Token refreshed silently in background');
      }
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
      if (action === 'load-session-user' && session?.user) {
        const { user } = session;
        // BUG-2: guardar el User completo de la sesión
        deps.updateAuthState({ user });
        setTimeout(() => void deps.loadUserData(user.id), 0);
      } else if (action === 'session-lost' && !deps.isSigningOutRef.current && !lostHandled) {
        // Una sola vez: signOut() vuelve a emitir SIGNED_OUT
        lostHandled = true;
        setTimeout(() => void handleSessionLost(deps), 0);
      }
    });

    return () => subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Solo al montar: la suscripción no debe re-suscribirse con cada cambio de estado
}
