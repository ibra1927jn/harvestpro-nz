/**
 * Mensajes de error de Supabase Auth (vienen en inglés del servidor) → idioma de la app.
 * Los que no se conocen, una frase sencilla: el original va al registro.
 */
import type { TFunction } from './index';
import { logger } from '@/utils/logger';

const KNOWN: [RegExp, string][] = [
    [/invalid login credentials/i, 'login.err.invalid_credentials'],
    [/email not confirmed/i, 'login.err.email_not_confirmed'],
    [/user already registered/i, 'login.err.already_registered'],
    [/password should be at least/i, 'login.err.password_short'],
    // Cuenta dada de baja: el servidor la bloquea (20261023010000)
    [/user is banned/i, 'login.err.closed'],
    // «Load failed» es lo que dice Safari en el iPhone
    [/failed to fetch|load failed|network|timed out/i, 'login.err.network'],
    [/rate limit|too many requests|for security purposes/i, 'login.err.rate_limit'],
];

/** La frase de un error conocido; null si no lo es. El original va al registro */
export function knownAuthError(t: TFunction, error: unknown): string | null {
    const message = String((error as { message?: unknown } | null | undefined)?.message ?? error);
    logger.warn('[Auth] Refused:', message);
    const hit = KNOWN.find(([re]) => re.test(message));
    return hit ? t(hit[1]) : null;
}

export function authErrorText(t: TFunction, message: string): string {
    return knownAuthError(t, message) ?? t('srverr.unknown');
}
