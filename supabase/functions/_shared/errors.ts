/**
 * Errores de las Edge Functions: qué estado HTTP lleva cada fallo.
 *
 * El móvil da por DEFINITIVO un 400/403/404/409/422 y manda ese fichaje a la
 * cola de fallidos (src/services/sync-queue/rejectedError.ts); con 401/408/429/5xx
 * lo guarda y reintenta. Por eso un fallo pasajero (BD saturada, reinicio, red)
 * tiene que salir como 503 y solo un rechazo de negocio como 4xx.
 */

/** Rechazo con estado y mensaje propios (el mensaje llega al usuario) */
export class AuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'AuthError';
    this.status = status;
  }
}

/** Mensaje de un fallo pasajero: sin detalles internos (van al log) */
export const UNAVAILABLE_MESSAGE =
  'TEMPORARILY_UNAVAILABLE: the server could not finish this request. Please try again.';

/** Error que devuelve supabase-js ({ data, error }): PostgREST, Postgres o la red */
export interface DbError {
  code?: string | null;
  message?: string;
}

export type DbErrorKind = 'refused' | 'expired-session' | 'unavailable';

/**
 * refused: reintentar no lo arregla (datos 22xxx, integridad 23xxx, permisos o
 *   RLS 42501, RAISE de un trigger P0xxx, petición mal hecha PGRST1xx).
 * expired-session: el token ya no vale (PGRST3xx) → 401, se renueva y reintenta.
 * unavailable: todo lo demás. Sin código (red, respuesta de la pasarela), pool
 *   agotado, reinicio, tiempo agotado, choque entre transacciones… y también una
 *   función o columna que aún no existe (código desplegado antes que la migración).
 */
export function dbErrorKind(error: DbError): DbErrorKind {
  const code = error.code ?? '';
  if (/^(22|23|P0)/.test(code) || code === '42501' || code.startsWith('PGRST1')) return 'refused';
  if (code.startsWith('PGRST3')) return 'expired-session';
  return 'unavailable';
}

/**
 * Motivo de un rechazo de la BD para quien lo lee: tal cual si lo escribimos
 * nosotros (RAISE de un trigger) o si es de permisos (el móvil reconoce el de
 * RLS, queueOwner.ts). El del motor nombra tablas y reglas: solo va al log.
 */
export function refusalText(error: DbError): string {
  const code = error.code ?? '';
  const message = error.message ?? '';
  const ours = !/^(22|23)/.test(code)
    || (/^(22023|23503|23505|23514)$/.test(code) && !message.includes(' violates '));
  if (ours) return message || 'unknown error';
  console.error(`Refused by the database: ${code} ${message}`);
  return 'some data is invalid or refers to something that no longer exists.';
}

/** Error de la BD → error con su estado (503 / 401), o el 400 de siempre con `context` delante */
export function dbFailure(context: string, error: DbError): Error {
  const kind = dbErrorKind(error);
  if (kind === 'refused') return new Error(`${context}: ${refusalText(error)}`);
  // El detalle, solo en el log del servidor
  console.error(`${context}: ${error.code || 'no code'} ${error.message ?? ''}`);
  return kind === 'expired-session'
    ? new AuthError('Invalid or expired token', 401)
    : new AuthError(UNAVAILABLE_MESSAGE, 503);
}

/** ¿Es el objeto de error de supabase-js lanzado tal cual (fetchAllRows, fetchInChunks)? */
function isDbError(error: unknown): error is DbError {
  return typeof error === 'object' && error !== null && 'code' in error && 'message' in error && 'details' in error;
}

/** Lo que se lanzó → error con su estado, o null si es un rechazo normal (400) */
export function toStatusError(error: unknown): AuthError | null {
  if (error instanceof AuthError) return error;
  if (isDbError(error)) {
    const failure = dbFailure('Database error', error);
    return failure instanceof AuthError ? failure : null;
  }
  // TypeError: red caída (fetch) o un fallo nuestro; nunca un rechazo de los datos
  if (error instanceof TypeError) return new AuthError(UNAVAILABLE_MESSAGE, 503);
  return null;
}

/** Motivo de un rechazo normal (400), en una frase */
export function rejectionHint(error: unknown): string {
  if (isDbError(error)) return refusalText(error);
  const { issues, message } = (error ?? {}) as { issues?: { path: PropertyKey[]; message: string }[]; message?: unknown };
  // Zod: su `message` es la lista entera en JSON; basta el primer fallo y su campo
  if (Array.isArray(issues) && issues.length > 0) {
    const field = issues[0].path.map(String).join('.');
    return field && !issues[0].message.includes(String(issues[0].path.at(-1))) ? `${field}: ${issues[0].message}` : issues[0].message;
  }
  return typeof message === 'string' ? message : 'Unknown error';
}

/** getUser() falló: ¿token malo (401) o servidor de cuentas caído / saturado (503)? */
export function sessionFailure(error: { name?: string; status?: number; message?: string } | null): AuthError {
  const status = error?.status;
  const down = error?.name === 'AuthRetryableFetchError' || error?.name === 'AuthUnknownError'
    || status === 0 || status === 429 || (status ?? 0) >= 500;
  if (!down) return new AuthError('Invalid or expired token', 401);
  console.error(`Session check failed: ${status ?? 'no status'} ${error?.message ?? ''}`);
  return new AuthError(UNAVAILABLE_MESSAGE, 503);
}
