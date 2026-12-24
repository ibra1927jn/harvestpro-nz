/**
 * Token caducado que aún no se ha podido renovar (sin señal, servidor de sesiones
 * caído). La sesión sigue guardada en el móvil y la app se puede usar, pero al
 * servidor no puede ir nada todavía. supabase-js solo no lo resuelve bien:
 * - cada consulta esperaba hasta 30 s a la renovación, y en fila;
 * - si no se renovaba, la petición salía con la clave anónima: el servidor
 *   contestaba «no hay nada» (la cuadrilla se vaciaba) o rechazaba lo enviado.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { expireStoredSession, isTokenExpired, outlivesItsToken, readStoredSession } from './storedSession';

type GetSession = SupabaseClient['auth']['getSession'];

/** Tras un intento fallido, cuánto se contesta «sin token» sin volver a probar */
const RETRY_AFTER_MS = 15_000;

const noToken = (): Awaited<ReturnType<GetSession>> => ({ data: { session: null }, error: null });

/** getSession que, con el token caducado, no hace esperar a cada consulta por su cuenta */
export function patientGetSession(getSession: GetSession): GetSession {
  let renewing: ReturnType<GetSession> | null = null;
  let failedAt = 0;
  if (typeof window !== 'undefined') window.addEventListener('online', () => { failedAt = 0; });

  const renew = async (): ReturnType<GetSession> => {
    try {
      const result = await getSession();
      if (!result.data.session) failedAt = Date.now();
      return result;
    } catch {
      // El cerrojo del navegador vence a los 10 s si otra renovación sigue colgada
      failedAt = Date.now();
      return noToken();
    } finally {
      renewing = null;
    }
  };

  return async () => {
    const stored = readStoredSession();
    if (!stored || !isTokenExpired(stored)) return getSession();
    if (outlivesItsToken(stored)) expireStoredSession();
    if (navigator.onLine === false) return noToken();
    if (!renewing && Date.now() - failedAt < RETRY_AFTER_MS) return noToken();
    renewing ??= renew();
    return renewing;
  };
}

/** Lo mismo que insiste supabase-js en renovar el token antes de rendirse */
const MAX_SIGNAL_WAIT_MS = 30_000;

/** Se resuelve al volver la señal, o a los 30 s */
function signalIsBack(): Promise<void> {
  return new Promise(resolve => {
    const done = () => {
      clearTimeout(timer);
      window.removeEventListener('online', done);
      resolve();
    };
    const timer = setTimeout(done, MAX_SIGNAL_WAIT_MS);
    window.addEventListener('online', done);
  });
}

const urlOf = (input: RequestInfo | URL): string => (input instanceof Request ? input.url : String(input));
/** Entrar, renovar, recuperar la contraseña: van siempre con la clave anónima */
const isAuthCall = (url: string): boolean => url.includes('/auth/v1/');
const isTokenRenewal = (url: string): boolean => isAuthCall(url) && url.includes('grant_type=refresh_token');

/**
 * Lecturas con el token caducado: van con ese mismo token para que el service
 * worker conteste con la copia guardada de esta persona (es la clave de su caché).
 * El servidor contesta 401, y eso es «espera», no «sin permiso». Lo demás espera.
 */
async function answerFromCopy(
  base: typeof fetch,
  input: RequestInfo | URL,
  url: string,
  accessToken: string,
  init?: RequestInit
): Promise<Response> {
  if ((init?.method ?? 'GET').toUpperCase() === 'GET' && url.includes('/rest/v1/')) {
    const headers = new Headers(init?.headers);
    headers.set('Authorization', `Bearer ${accessToken}`);
    const response = await base(input, { ...init, headers });
    if (response.status !== 401) return response;
  }
  // El mensaje es el de un fallo de red: se guarda y se reintenta igual
  throw new TypeError('Failed to fetch: waiting for a new session token');
}

/**
 * La caducidad de una sesión nueva llega con la hora del servidor y todo la compara con la
 * del móvil. Con el reloj a más de un minuto se pasa a la del móvil: ahora más lo que dura.
 */
async function withPhoneExpiry(response: Response): Promise<Response> {
  if (!response.ok) return response;
  const session = (await response.clone().json().catch(() => null)) as
    { access_token?: string; expires_in?: number; expires_at?: number } | null;
  if (!session?.access_token || !session.expires_in) return response;
  const expiresAt = Math.round(Date.now() / 1000) + session.expires_in;
  if (Math.abs(expiresAt - (session.expires_at ?? expiresAt)) < 60) return response;
  return new Response(JSON.stringify({ ...session, expires_at: expiresAt }), response);
}

/**
 * fetch del cliente que no deja salir como anónimo lo de una persona con sesión.
 * La renovación del token hecha sin señal espera a que vuelva: supabase-js la
 * reintentaba a ciegas cada vez más espaciado, y al volver la señal se tardaba
 * hasta 13 s más en tener token.
 */
export function holdWithoutToken(base: typeof fetch, anonKey: string): typeof fetch {
  const anonymous = `Bearer ${anonKey}`;
  return async (input, init) => {
    const url = urlOf(input);
    if (navigator.onLine === false && isTokenRenewal(url)) await signalIsBack();
    if (!isAuthCall(url) && new Headers(init?.headers).get('Authorization') === anonymous) {
      const stored = readStoredSession();
      if (stored && isTokenExpired(stored)) return answerFromCopy(base, input, url, stored.accessToken, init);
    }
    const response = await base(input, init);
    // Servidor de sesiones saturado (429) o con un fallo suyo (500): supabase-js tiraba la
    // sesión como si la hubiera rechazado, y la app cerraba y borraba el móvil. Se reintenta
    if (isTokenRenewal(url) && (response.status === 429 || response.status >= 500)) {
      throw new TypeError(`Failed to fetch: the session server answered ${response.status}`);
    }
    return isAuthCall(url) ? withPhoneExpiry(response) : response;
  };
}
