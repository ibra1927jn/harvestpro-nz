/**
 * Sesión abierta con el enlace «he olvidado mi contraseña»: hasta elegir una nueva no
 * se pasa de esa pantalla (NewPasswordGate). Se apunta qué sesión es en localStorage:
 * al recargar, o al cerrar la app a medias, la sesión sigue y el enlace se convertía
 * en una entrada sin contraseña.
 */
import { tokenClaims } from './storedSession';

const PENDING_KEY = 'harvestpro_password_recovery';

/** Se abrió la app con un enlace de un correo caducado o ya usado: supabase-js no avisa */
let linkRefused = false;

export function notePasswordRecovery(accessToken: string | null | undefined): void {
  const sessionId = tokenClaims(accessToken).session_id;
  try {
    if (sessionId) localStorage.setItem(PENDING_KEY, sessionId);
  } catch {
    // Sin localStorage tampoco se guarda la sesión: no hay nada que recordar
  }
}

/**
 * El enlace del correo, leído de la dirección ANTES de crear el cliente: supabase-js la
 * limpia y avisa (PASSWORD_RECOVERY) una sola vez, a veces antes de que haya quien escuche.
 */
export function noteRecoveryLink(hash: string): void {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  if (params.get('type') === 'recovery') notePasswordRecovery(params.get('access_token'));
  linkRefused = params.get('error_code') === 'otp_expired';
}

export const wasLinkRefused = (): boolean => linkRefused;

export function isRecoverySession(sessionId: string | undefined): boolean {
  try {
    return !!sessionId && localStorage.getItem(PENDING_KEY) === sessionId;
  } catch {
    return false;
  }
}

export function passwordRecoveryDone(): void {
  try {
    localStorage.removeItem(PENDING_KEY);
  } catch {
    // Nada que quitar
  }
}
