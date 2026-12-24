/**
 * Alta con enlace de invitación (migraciones 20261224045000 y 20261224046000).
 *
 * El enlace lleva un token de un solo uso, nunca el email. Aquí vive lo que hace
 * falta fuera de la pantalla: el token mientras se usa (se guarda en la pestaña
 * porque la dirección se limpia y en el campo la página se recarga sola), y el
 * motivo por el que una cuenta con sesión no pudo entrar, para que la pantalla
 * de entrada lo diga en vez de volver en silencio.
 * @module services/registration.service
 */
import { useSyncExternalStore } from 'react';
import {
  authContextRepository,
  type InvitationCheck,
  type RegistrationStatus,
} from '@/repositories/auth-context.repository';

const TOKEN_KEY = 'harvestpro_invite_token';
const TOKEN_RE = /^[0-9a-f]{64}$/i;

// ── Token del enlace ────────────────────────────────────────────────────────

/** Lo que trae ?invite=…: null si no hay; '' si no es un token (enlace antiguo o cortado) */
export function inviteTokenFromSearch(search: string): string | null {
  const raw = new URLSearchParams(search).get('invite');
  if (raw === null) return null;
  const token = raw.trim().toLowerCase();
  return TOKEN_RE.test(token) ? token : '';
}

export function rememberInviteToken(token: string): void {
  try {
    sessionStorage.setItem(TOKEN_KEY, token);
  } catch {
    // Almacenamiento bloqueado: vale mientras no se recargue la página
  }
}

export function forgetInviteToken(): void {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // Nada guardado
  }
}

/** Token en uso: el de la dirección (la sesión se carga antes que la pantalla) o el guardado */
export function currentInviteToken(): string | null {
  const fromUrl = typeof window !== 'undefined' ? inviteTokenFromSearch(window.location.search) : null;
  if (fromUrl) return fromUrl;
  try {
    return sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

// ── Servidor ────────────────────────────────────────────────────────────────

/** ¿Vale este enlace? `offline` = no se pudo preguntar */
export async function checkInvitation(token: string): Promise<InvitationCheck | { status: 'invalid' | 'offline' }> {
  const { data, error } = await authContextRepository.checkInvitation(token);
  if (error) return { status: 'offline' };
  return data ?? { status: 'invalid' };
}

/** Termina un alta a medias: crea el perfil de la cuenta con sesión si le corresponde */
export async function completeRegistration(): Promise<{ status: RegistrationStatus | null; error: unknown }> {
  const { status, error } = await authContextRepository.completeRegistration(currentInviteToken());
  // Enlace gastado o que ya no existe: no volver a probarlo
  if (status === 'used' || status === 'expired' || status === 'no_invitation') forgetInviteToken();
  return { status, error };
}

// ── Por qué no se pudo entrar ───────────────────────────────────────────────

export type ProfileProblem = Exclude<RegistrationStatus, 'ready'> | 'offline' | 'load_failed' | 'no_role';

/** Texto de cada motivo (login.*) */
export const PROFILE_PROBLEM_TEXT: Record<ProfileProblem, string> = {
  no_invitation: 'login.profile.no_invitation',
  used: 'login.profile.no_invitation',
  expired: 'login.profile.expired',
  other_email: 'login.profile.other_email',
  email_not_verified: 'login.err.email_not_confirmed',
  password_needed: 'login.profile.password_needed',
  offline: 'login.profile.offline',
  load_failed: 'login.profile.load_failed',
  no_role: 'login.profile.no_role',
};

let problem: ProfileProblem | null = null;
const listeners = new Set<() => void>();

export function setProfileProblem(next: ProfileProblem | null): void {
  if (next === problem) return;
  problem = next;
  listeners.forEach(notify => notify());
}

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
};

/** Motivo por el que la última cuenta con sesión no pudo entrar, o null */
export const useProfileProblem = (): ProfileProblem | null => useSyncExternalStore(subscribe, () => problem);
