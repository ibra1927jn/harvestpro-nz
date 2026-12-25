/**
 * AuthContext — Global authentication state provider.
 *
 * SECURITY NOTE (S-1): this module and `context/auth/*` import `supabase`
 * directly for auth-only operations (signIn, signUp, signOut, session
 * management). This is the sole accepted exception to the repository pattern.
 *
 * Responsabilidades repartidas en context/auth/:
 * - authLogic.ts: lógica pura (estado inicial, decisiones de sesión)
 * - authActions.ts: reset de contraseña, limpieza al cerrar sesión
 * - registration.ts: alta con enlace de invitación
 * - useAuthLifecycle.ts: sesión inicial + onAuthStateChange
 * - useSessionKeepAlive.ts: refresco proactivo del token
 * - useProfileRefresh.ts: cambios de rol o huerto con la app abierta
 * - AuthModals.tsx: re-autenticación y consentimiento de privacidad
 *
 * @module context/AuthContext
 */
import { logger } from '@/utils/logger';
import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
  ReactNode,
} from 'react';
import { supabase } from '../services/supabase';
import { analytics } from '../config/analytics';
import { authContextRepository } from '@/repositories/auth-context.repository';
import { loadUserProfile, type LoadUserResult } from '@/hooks/useAuthSession';
import { claimDevice } from '../services/deviceOwner';
import { edgeFunctionWarmupService } from '../services/edgeFunctionWarmup.service';
import { notificationService } from '../services/notification.service';
import { isRecoverySession } from '../services/passwordRecovery';
import { readStoredSession } from '../services/storedSession';
import type { AuthState, AuthContextType } from './auth.types';
import {
  FAILED_PROFILE_LOAD_STATE,
  INITIAL_AUTH_STATE,
  needsPrivacyConsent,
  orchardNameFor,
} from './auth/authLogic';
import { registerWithInvitation } from './auth/registration';
import { useAuthLifecycle } from './auth/useAuthLifecycle';
import { useProfileRefresh } from './auth/useProfileRefresh';
import { useSessionKeepAlive } from './auth/useSessionKeepAlive';
import { usePreferredLocale } from './auth/usePreferredLocale';
import { AuthModals } from './auth/AuthModals';

/** Cerrar sesión, ceder el móvil, contraseña olvidada: nada de esto hace falta al arrancar */
const authActions = () => import('./auth/authActions');

/** Con el perfil ya leído, cuánto se espera a la lista de huertos */
const ORCHARDS_PATIENCE_MS = 2000;

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [state, setState] = useState<AuthState>(INITIAL_AUTH_STATE);

  const updateAuthState = useCallback((updates: Partial<AuthState>) => {
    setState(prev => ({ ...prev, ...updates }));
  }, []);

  const noteSession = useCallback((sessionId: string) => {
    // La misma sesión: ni un render de más (llega en cada desbloqueo del móvil)
    setState(prev =>
      prev.sessionId === sessionId ? prev : { ...prev, sessionId, needsNewPassword: isRecoverySession(sessionId) }
    );
  }, []);

  // BUG-1: ref para que el listener de onAuthStateChange no lea un estado obsoleto
  const isAuthenticatedRef = useRef(false);
  useEffect(() => {
    isAuthenticatedRef.current = state.isAuthenticated;
  }, [state.isAuthenticated]);

  // El listener de onAuthStateChange llama al signOut del primer render (user = null):
  // signOut lee el usuario de este ref para limpiar su confianza MFA del dispositivo
  const userIdRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    userIdRef.current = state.user?.id ?? state.appUser?.id ?? undefined;
  }, [state.user?.id, state.appUser?.id]);

  // Evita re-entrada si signOut ya está en curso (doble llamada desde onAuthStateChange)
  const isSigningOutRef = useRef(false);

  // Una sola carga a la vez por persona (signIn + SIGNED_IN simultáneos): sin esto el
  // pool de 15 conexiones se agota en los primeros 300 ms del login. Quien llega
  // segundo recibe la misma respuesta: antes recibía «sin perfil» y se perdían el
  // aviso de privacidad y el rol del evento de entrada.
  const loadInFlightRef = useRef<{ key: string; promise: Promise<LoadUserResult> } | null>(null);

  const loadUserData = (
    userId: string,
    options: { fromDevice?: boolean } = {}
  ): Promise<LoadUserResult> => {
    const key = `${userId}|${options.fromDevice ? 'device' : 'server'}`;
    if (loadInFlightRef.current?.key === key) return loadInFlightRef.current.promise;
    const load = { key, promise: Promise.resolve<LoadUserResult>({ userData: null, orchardId: null }) };
    // Si entretanto empezó otra carga (otra persona), esta ya no manda
    const isCurrent = () => loadInFlightRef.current === load;
    loadInFlightRef.current = load;
    load.promise = fetchUserData(userId, options, isCurrent).finally(() => {
      if (isCurrent()) loadInFlightRef.current = null;
    });
    return load.promise;
  };

  const fetchUserData = async (
    userId: string,
    { fromDevice = false }: { fromDevice?: boolean },
    isCurrent: () => boolean
  ): Promise<LoadUserResult> => {
    try {
      // Antes de cargar nada: si las copias del dispositivo son de otra persona, fuera
      await claimDevice(userId);
      logger.info('[CONN-TRACE] loadUserData start — getUserProfile + getAllOrchards en paralelo');
      // Huertos en paralelo con el perfil: en serie costaban un viaje más (~2 s en 3G)
      const orchardsPromise = fromDevice
        ? Promise.resolve([])
        : authContextRepository.getAllOrchards().catch(() => []);
      const { stateUpdate, result, fromCache } = await loadUserProfile(userId, { fromDevice });
      // Si el perfil no tenía huerto se acaba de autoasignar: la lista puede haber cambiado (RLS)
      const needed = result.userData?.orchard_id || fromCache
        ? orchardsPromise
        : authContextRepository.getAllOrchards();
      // Conexión colgada: la lista no retiene la entrada (eran hasta 30 s); se pone cuando llegue
      const inTime = await Promise.race([
        needed,
        new Promise<null>(resolve => setTimeout(() => resolve(null), fromCache ? 0 : ORCHARDS_PATIENCE_MS)),
      ]);
      if (!isCurrent()) return result;
      if (!inTime) void needed.then(late => setState(prev =>
        prev.appUser?.id === userId && prev.availableOrchards.length === 0
          ? { ...prev, availableOrchards: late, orchardName: orchardNameFor(late, prev.orchardId) }
          : prev
      )).catch(() => undefined);
      const allOrchards = inTime ?? [];
      updateAuthState({
        ...stateUpdate,
        availableOrchards: allOrchards,
        orchardName: orchardNameFor(allOrchards, stateUpdate.orchardId),
        // Con la copia del móvil no se sabe si ya aceptó (y sin señal no podría)
        needsPrivacyConsent: !fromCache && needsPrivacyConsent(result.userData),
        profileFromDevice: fromCache,
      });
      // Warmup de Edge Functions críticas en cuanto hay usuario
      edgeFunctionWarmupService.start(stateUpdate.currentRole);
      return result;
    } catch (error) {
      logger.error('[AuthContext] Critical Error loading user data:', error);
      if (isCurrent()) updateAuthState(FAILED_PROFILE_LOAD_STATE);
      return { userData: null, orchardId: null };
    }
  };

  const signIn = async (email: string, password: string) => {
    updateAuthState({ isLoading: true });
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      if (!data.user) {
        updateAuthState({ isLoading: false });
        return { user: null, profile: null };
      }
      const { userData } = await loadUserData(data.user.id);
      // BUG-2: guardar el User completo de la sesión. Sin ficha aún no está dentro: el
      // próximo token la vuelve a pedir (decideAuthChange)
      if (userData) updateAuthState({ user: data.user, isAuthenticated: true });
      analytics.trackLogin(userData?.role || 'unknown', userData?.orchard_id);
      return { user: data.user, profile: userData };
    } catch (error) {
      updateAuthState({ isLoading: false });
      throw error;
    }
  };

  /** Registro con el token del enlace de invitación; rol y huerto los pone el servidor */
  const signUp = async (email: string, password: string, fullName: string, inviteToken: string) => {
    updateAuthState({ isLoading: true });
    try {
      const result = await registerWithInvitation(email, password, fullName, inviteToken);
      // Con sesión, SIGNED_IN carga el perfil; sin ella (falta confirmar el email) no
      // llega ningún evento y la pantalla se quedaba cargando para siempre
      if (!result.signedIn) updateAuthState({ isLoading: false });
      return result;
    } catch (error) {
      updateAuthState({ isLoading: false });
      throw error;
    }
  };

  /** false = la persona canceló (tiene datos sin subir) o ya se está cerrando */
  const signOut = async (): Promise<boolean> => {
    if (isSigningOutRef.current) return false;
    isSigningOutRef.current = true;
    try {
      const userId = userIdRef.current ?? readStoredSession()?.user.id;
      const { confirmSignOutWithPendingData, leaveDevice } = await authActions();
      // V27: bloquear si hay registros sin sincronizar y el usuario cancela
      if (!(await confirmSignOutWithPendingData(userId))) return false;
      await leaveDevice(userId);
      return true;
    } finally {
      isSigningOutRef.current = false;
    }
  };

  /** Cambia de huerto: persiste la preferencia y recarga el store */
  const switchOrchard = useCallback(
    async (orchardId: string) => {
      const orchard = state.availableOrchards.find(o => o.id === orchardId);
      if (!orchard) {
        logger.warn(`[Auth] Cannot switch to unknown orchard: ${orchardId}`);
        return;
      }
      logger.info(`[Auth] Switching to orchard: ${orchard.name} (${orchardId})`);
      // Si no se guarda (sin señal), lanza antes de borrar nada: la app volvía vacía y en el huerto de antes
      if (state.user?.id) {
        await authContextRepository.assignOrchard(state.user.id, orchardId);
      }
      updateAuthState({ orchardId, orchardName: orchard.name });
      // Borrar lastSyncAt fuerza la recarga completa del huerto nuevo
      localStorage.removeItem('harvest-pro-storage');
      window.location.reload();
    },
    [state.availableOrchards, state.user?.id, updateAuthState]
  );

  const refreshProfile = useProfileRefresh(state, updateAuthState);
  useAuthLifecycle({
    isAuthenticatedRef,
    isSigningOutRef,
    userIdRef,
    loadUserData,
    signOut,
    finishSignOut: async userId => (await authActions()).finishSignOut(userId),
    updateAuthState,
    noteSession,
    refreshProfile,
  });
  useSessionKeepAlive();
  // Idioma guardado en la cuenta («Mi cuenta»): se aplica una vez al cargar el perfil
  usePreferredLocale(state.appUser?.id, state.appUser?.preferred_locale);
  // Avisos activados en este móvil: vuelven a arrancar y la suscripción push se renueva
  const signedInUserId = state.appUser?.id;
  useEffect(() => {
    if (!signedInUserId) return;
    const timer = setTimeout(() => {
      void notificationService.resume();
      // Ya en memoria: cerrar sesión funciona sin señal y tras actualizarse la app
      authActions().catch(e => logger.warn('[Auth] Could not preload the sign-out:', e));
    }, 2000);
    return () => clearTimeout(timer);
  }, [signedInUserId]);

  const contextValue: AuthContextType = {
    ...state,
    signIn,
    signUp,
    resetPassword: async email => (await authActions()).sendPasswordReset(email),
    signOut,
    logout: signOut,
    switchOrchard,
    updateAuthState,
  };

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
      <AuthModals
        state={state}
        onReAuthenticated={() => updateAuthState({ needsReAuth: false })}
        onUseOtherAccount={() => void authActions().then(m => m.handOverDevice(userIdRef.current))}
        onConsentGiven={consentAt => {
          setState(prev => ({
            ...prev,
            needsPrivacyConsent: false,
            appUser: prev.appUser && { ...prev.appUser, privacy_consent_at: consentAt },
          }));
          if (state.appUser) void authContextRepository.rememberConsent(state.appUser.id, consentAt);
        }}
        onConsentLater={() => updateAuthState({ needsPrivacyConsent: false })}
      />
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

// Note: supabase is intentionally NOT re-exported here.
// All data access must go through repositories.
export default AuthContext;
