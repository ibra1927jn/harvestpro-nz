/**
 * Releer la propia ficha con la app abierta (al desbloquear, al volver la señal y al
 * renovar el token). Si un admin cambiaba a alguien de huerto o de rol, su app seguía
 * con lo anterior hasta cerrarla: los escaneos iban al huerto viejo y se rechazaban.
 * @module context/auth/useProfileRefresh
 */
import { useCallback, useEffect, useRef } from 'react';
import { logger } from '@/utils/logger';
import { authContextRepository } from '@/repositories/auth-context.repository';
import { profileState, resolveRole } from '@/hooks/useAuthSession';
import { canSwitchOwnOrchard } from '@/config/orchardAccess';
import { isTokenExpired, readStoredSession } from '@/services/storedSession';
import type { AppUser } from '@/types';
import type { AuthState } from '../auth.types';
import { needsPrivacyConsent, orchardNameFor } from './authLogic';

/** En el campo el móvil se desbloquea decenas de veces al día: como mucho una lectura por minuto */
const REREAD_AFTER_MS = 60_000;

/** Lo que la app usa de la ficha: si nada de esto cambia, no se toca el estado */
const WATCHED: (keyof AppUser)[] = [
  'role', 'orchard_id', 'team_id', 'full_name', 'email', 'is_active',
  'privacy_consent_at', 'preferred_locale', 'avatar_url', 'phone',
];

/** Devuelve la función que relee la ficha ya (renovación del token, vuelta de la señal) */
export function useProfileRefresh(
  state: AuthState,
  updateAuthState: (updates: Partial<AuthState>) => void
): () => Promise<void> {
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  });
  const lastReadRef = useRef(0);
  const readingRef = useRef(false);

  const refreshProfile = useCallback(async () => {
    const { appUser, isAuthenticated, needsReAuth } = stateRef.current;
    if (!appUser || !isAuthenticated || needsReAuth || readingRef.current || !navigator.onLine) return;
    // Aún sin token válido no contestaría: se relee cuando se renueve
    const stored = readStoredSession();
    if (stored && isTokenExpired(stored)) return;
    readingRef.current = true;
    try {
      const row = await authContextRepository.readOwnProfile(appUser.id);
      // No se pudo leer (mala señal): se sigue como estaba. Nunca se cierra la sesión por esto
      if (!row) return;
      lastReadRef.current = Date.now();
      const now = stateRef.current;
      if (!now.isAuthenticated || now.appUser?.id !== appUser.id) return;
      const profile = row as unknown as AppUser;
      const before = now.appUser;
      const changed = WATCHED.some(field => (profile[field] ?? null) !== (before[field] ?? null));
      if (!changed && !now.profileFromDevice) return;
      const role = resolveRole(profile.role);
      if (!role) {
        logger.warn(`[Auth] Unknown role "${profile.role}" — keeping the one the app had`);
        return;
      }
      // A un rol de oficina sin huerto se le asigna uno al entrar: aquí sigue en el que está
      const orchardId = profile.orchard_id ?? (canSwitchOwnOrchard(role) ? now.orchardId : null);
      const sameOrchards =
        orchardId === now.orchardId && role === now.currentRole && now.availableOrchards.length > 0;
      const orchards = sameOrchards
        ? now.availableOrchards
        : await authContextRepository.getAllOrchards().catch(() => now.availableOrchards);
      logger.info('[Auth] The profile changed on the server — updating the app');
      updateAuthState({
        ...profileState(profile, role, orchardId),
        availableOrchards: orchards,
        orchardName: orchardNameFor(orchards, orchardId),
        profileFromDevice: false,
        // Abierta sin señal no se sabía si había aceptado el aviso: ahora sí
        ...(now.profileFromDevice ? { needsPrivacyConsent: needsPrivacyConsent(profile) } : {}),
      });
    } catch (e) {
      logger.warn('[Auth] Could not read the profile again:', e);
    } finally {
      readingRef.current = false;
    }
  }, [updateAuthState]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastReadRef.current < REREAD_AFTER_MS) return;
      void refreshProfile();
    };
    const onOnline = () => void refreshProfile();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
    };
  }, [refreshProfile]);

  // Volvió a entrar tras perder la sesión: pudo perderla justo porque se la cambiaron
  const wasLostRef = useRef(false);
  useEffect(() => {
    if (wasLostRef.current && !state.needsReAuth) void refreshProfile();
    wasLostRef.current = state.needsReAuth;
  }, [state.needsReAuth, refreshProfile]);

  return refreshProfile;
}
