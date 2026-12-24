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
    [/failed to fetch|network/i, 'login.err.network'],
    [/rate limit|too many requests|for security purposes/i, 'login.err.rate_limit'],
];

export function authErrorText(t: TFunction, message: string): string {
    const hit = KNOWN.find(([re]) => re.test(message));
    logger.warn('[Auth] Refused:', message);
    return t(hit ? hit[1] : 'srverr.unknown');
}
