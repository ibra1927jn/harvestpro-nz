/**
 * Lógica pura de autenticación (sin React, sin Supabase).
 * Extraída de AuthContext.tsx para poder testearla aislada.
 * @module context/auth/authLogic
 */
import type { AuthState } from '../auth.types';
import { translate, type TFunction } from '@/i18n';

/** Estado inicial del proveedor: cargando, sin sesión */
export const INITIAL_AUTH_STATE: AuthState = {
  user: null,
  appUser: null,
  isAuthenticated: false,
  isLoading: true,
  isSetupComplete: false,
  currentRole: null,
  userName: '',
  userEmail: '',
  orchardId: null,
  orchardName: '',
  availableOrchards: [],
  teamId: null,
  needsReAuth: false,
  needsPrivacyConsent: false,
};

/** Estado tras un fallo crítico al cargar el perfil */
export const FAILED_PROFILE_LOAD_STATE: Partial<AuthState> = {
  user: null,
  appUser: null,
  isLoading: false,
  isAuthenticated: false,
  currentRole: null,
};

// Refresco proactivo: el token caduca a los 60 min
export const PROACTIVE_REFRESH_MS = 50 * 60 * 1000;
// Enfriamiento del refresco al volver a primer plano (evita HTTP 429)
export const VISIBILITY_REFRESH_COOLDOWN_MS = 180_000;

/** Texto del confirm() cuando hay registros sin sincronizar al cerrar sesión ('?' = no se pudo contar) */
export function pendingSignOutMessage(pendingCount: number | '?', t: TFunction = translate): string {
  // En el idioma de la app (antes solo en español)
  return `⚠️ ${t('auth.unsynced_signout', { n: pendingCount })}`;
}

/** Qué hacer ante un evento de onAuthStateChange */
export type AuthChangeAction = 'ignore' | 'load-session-user' | 'session-lost';

export function decideAuthChange(
  event: string,
  hasSessionUser: boolean,
  hasSession: boolean,
  isAuthenticated: boolean
): AuthChangeAction {
  // También al renovar el token: si la app se abrió sin señal y sin poder entrar,
  // la sesión vuelve aquí
  if (hasSessionUser && !isAuthenticated) return 'load-session-user';
  // Arranque sin señal: supabase-js avisa «sin sesión» solo porque no pudo renovarla.
  // Si el servidor la rechaza, lo dice SIGNED_OUT
  if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') return 'ignore';
  if (!hasSession && isAuthenticated) return 'session-lost';
  return 'ignore';
}

/** ¿Toca refrescar el token al volver la app a primer plano? */
/**
 * Al volver a primer plano solo hace falta renovar el token si está cerca de
 * caducar. En el campo el móvil se desbloquea decenas de veces al día y cada
 * vez se pedía un token nuevo (72 renovaciones por team leader y día en la
 * prueba de carga 2026-10-21); con un token de 60 min bastan ~2.
 */
export const REFRESH_IF_EXPIRES_WITHIN_MS = 15 * 60 * 1000;

export function tokenNeedsRefresh(expiresAtSeconds: number | null | undefined, now: number): boolean {
  if (!expiresAtSeconds) return true;
  return expiresAtSeconds * 1000 - now < REFRESH_IF_EXPIRES_WITHIN_MS;
}

export function shouldRefreshOnVisible(
  visible: boolean,
  online: boolean,
  now: number,
  lastRefresh: number,
  cooldownMs: number = VISIBILITY_REFRESH_COOLDOWN_MS
): boolean {
  return visible && online && now - lastRefresh > cooldownMs;
}

/**
 * Ley de Privacidad NZ 2020: falta consentimiento si nunca se registró. A una
 * cuenta dada de baja no se le pide: el servidor no le deja guardarlo.
 */
export function needsPrivacyConsent(
  profile: { privacy_consent_at?: string | null; is_active?: boolean | null } | null | undefined
): boolean {
  return !!profile && !profile.privacy_consent_at && profile.is_active !== false;
}

/** Nombre del huerto actual dentro de la lista disponible ('' si no está) */
export function orchardNameFor(
  orchards: ReadonlyArray<{ id: string; name: string }>,
  orchardId: string | null | undefined
): string {
  return orchards.find(o => o.id === orchardId)?.name || '';
}
