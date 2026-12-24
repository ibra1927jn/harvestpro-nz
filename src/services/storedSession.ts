/**
 * La sesión guardada en ESTA pestaña, leída directamente de localStorage.
 *
 * supabase.auth.getSession() no sirve para saber quién usa el móvil sin señal:
 * con el token caducado intenta renovarlo por la red (hasta 30 s con el cerrojo
 * cogido) y, si no puede, contesta que no hay sesión aunque siga guardada.
 */
import type { User } from '@supabase/supabase-js';
import { AUTH_KEY_PREFIX, TAB_ID_KEY, isSessionKey } from './authStorageKey';

export interface TokenClaims {
  /** Cambia con cada entrada con contraseña; se mantiene al renovar y con el código 2FA */
  session_id?: string;
  aal?: string;
  /** Caducidad con la hora del servidor, en segundos epoch */
  exp?: number;
}

export interface StoredSession {
  user: User;
  accessToken: string;
  /** Caducidad del token con la hora del móvil, en segundos epoch (0 = no se sabe) */
  expiresAt: number;
  /** Lo que dura un token recién dado, en segundos (0 = no se sabe) */
  lifetime: number;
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

function parseSession(raw: string | null): StoredSession | null {
  try {
    const s = JSON.parse(raw ?? 'null') as {
      access_token?: string;
      refresh_token?: string;
      expires_at?: number;
      expires_in?: number;
      user?: User;
    } | null;
    // Sin refresh token no hay manera de renovarla: no es una sesión que esperar
    if (!s?.refresh_token || !s.user?.id) return null;
    return {
      user: s.user, accessToken: s.access_token ?? '', claims: tokenClaims(s.access_token),
      expiresAt: s.expires_at ?? 0, lifetime: s.expires_in ?? 0,
    };
  } catch {
    return null;
  }
}

export function readStoredSession(): StoredSession | null {
  try {
    const tabId = sessionStorage.getItem(TAB_ID_KEY);
    return tabId ? parseSession(localStorage.getItem(`${AUTH_KEY_PREFIX}${tabId}`)) : null;
  } catch {
    return null;
  }
}

/** Todas las sesiones guardadas en este dispositivo: cada pestaña puede tener la suya */
export function deviceSessions(): (StoredSession & { tabId: string })[] {
  try {
    return Object.keys(localStorage).filter(isSessionKey).flatMap(key => {
      const session = parseSession(localStorage.getItem(key));
      return session ? [{ ...session, tabId: key.slice(AUTH_KEY_PREFIX.length) }] : [];
    });
  } catch {
    return [];
  }
}

/** Quita del dispositivo la sesión de una pestaña y lo que supabase-js guarda junto a ella */
export function dropSession(tabId: string): void {
  for (const suffix of ['', '-code-verifier', '-user']) localStorage.removeItem(`${AUTH_KEY_PREFIX}${tabId}${suffix}`);
}

/**
 * Quién está cerrando sesión en este dispositivo ahora mismo. Lo ven las demás pestañas
 * (evento `storage`) y sigue ahí si el móvil cierra la app a medias: al abrirla, se acaba.
 */
export const SIGNING_OUT_KEY = 'harvestpro_signing_out';

export function whoIsSigningOut(): string | null {
  try {
    return localStorage.getItem(SIGNING_OUT_KEY);
  } catch {
    return null;
  }
}

type Expiry = Pick<StoredSession, 'expiresAt'> & Partial<Pick<StoredSession, 'lifetime'>>;

/**
 * Le queda más de lo que dura un token: el reloj iba adelantado cuando se dio y lo han
 * puesto en hora. No se sabe cuándo caduca, así que se pide otro.
 */
export function outlivesItsToken({ expiresAt, lifetime }: Expiry, now = Date.now()): boolean {
  return !!lifetime && expiresAt * 1000 - now > (lifetime + 300) * 1000;
}

/** ¿Caducado (o a punto)? Hasta renovarlo, el servidor no acepta nada de esta persona */
export function isTokenExpired(session: Expiry, now = Date.now()): boolean {
  return session.expiresAt * 1000 - now < EXPIRY_MARGIN_MS || outlivesItsToken(session, now);
}

/**
 * Cuánto va adelantado el reloj de este dispositivo (ms; 0 si va bien, atrasado o no se
 * sabe): la caducidad guardada lleva su hora (sessionGate.ts) y la del token, la del servidor.
 */
export function phoneAheadBy(): number {
  const session = readStoredSession();
  if (!session?.claims.exp) return 0;
  return Math.max(0, session.expiresAt - session.claims.exp) * 1000;
}

/** Da por caducado el token de esta pestaña: supabase-js lo renueva al preguntarle por la sesión */
export function expireStoredSession(): void {
  try {
    const key = `${AUTH_KEY_PREFIX}${sessionStorage.getItem(TAB_ID_KEY)}`;
    const session = JSON.parse(localStorage.getItem(key) ?? 'null') as object | null;
    if (session) localStorage.setItem(key, JSON.stringify({ ...session, expires_at: 1 }));
  } catch {
    // Sin poder escribir se queda como estaba
  }
}
