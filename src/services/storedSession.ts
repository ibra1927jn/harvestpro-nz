/**
 * La sesión guardada en ESTA pestaña, leída directamente de localStorage.
 *
 * supabase.auth.getSession() no sirve para saber quién usa el móvil sin señal:
 * con el token caducado intenta renovarlo por la red (hasta 30 s con el cerrojo
 * cogido) y, si no puede, contesta que no hay sesión aunque siga guardada.
 */
import type { User } from '@supabase/supabase-js';
import { AUTH_KEY_PREFIX, TAB_ID_KEY } from './authStorageKey';

export interface TokenClaims {
  /** Cambia con cada entrada con contraseña; se mantiene al renovar y con el código 2FA */
  session_id?: string;
  aal?: string;
}

export interface StoredSession {
  user: User;
  accessToken: string;
  /** Caducidad del token, en segundos epoch (0 = no se sabe) */
  expiresAt: number;
  claims: TokenClaims;
}

/** Mismo margen que supabase-js (EXPIRY_MARGIN_MS): por debajo de esto ya pide otro token */
const EXPIRY_MARGIN_MS = 90_000;

/** Lo que dice el token (sin verificar la firma: eso lo hace el servidor) */
export function tokenClaims(accessToken: string | null | undefined): TokenClaims {
  try {
    const payload = (accessToken ?? '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(payload)) as TokenClaims;
  } catch {
    return {};
  }
}

export function readStoredSession(): StoredSession | null {
  try {
    const tabId = sessionStorage.getItem(TAB_ID_KEY);
    const raw = tabId ? localStorage.getItem(`${AUTH_KEY_PREFIX}${tabId}`) : null;
    if (!raw) return null;
    const s = JSON.parse(raw) as {
      access_token?: string;
      refresh_token?: string;
      expires_at?: number;
      user?: User;
    };
    // Sin refresh token no hay manera de renovarla: no es una sesión que esperar
    if (!s.refresh_token || !s.user?.id) return null;
    return { user: s.user, accessToken: s.access_token ?? '', expiresAt: s.expires_at ?? 0, claims: tokenClaims(s.access_token) };
  } catch {
    return null;
  }
}

/** ¿Caducado (o a punto)? Hasta renovarlo, el servidor no acepta nada de esta persona */
export function isTokenExpired(session: Pick<StoredSession, 'expiresAt'>, now = Date.now()): boolean {
  return session.expiresAt * 1000 - now < EXPIRY_MARGIN_MS;
}
