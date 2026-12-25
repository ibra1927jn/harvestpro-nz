/**
 * Errores del servidor (códigos y frases en inglés) → una frase en el idioma de
 * la app. Los que no se conocen salen como una frase sencilla; el texto original
 * va al registro para soporte.
 */
import type { TFunction } from './index';
import { logger } from '@/utils/logger';

const KNOWN: [RegExp, string][] = [
    [/PAY_WEEK_CLOSING/, 'pay.week_closing'],
    [/PAY_WEEK_CLOSED/, 'sync.reason.pay_week_closed'],
    [/DAY_CLOSED|^INSERT_BLOCKED/, 'sync.reason.day_closed'],
    [/BADGE_TAKEN/, 'sync.reason.badge_taken'],
    [/UNKNOWN_BADGE|Unknown badge ID/, 'sync.reason.unknown_badge'],
    [/^OTHER_ORCHARD$/, 'sync.reason.other_orchard'],
    // attendance-access.ts: RRHH la cambió de equipo antes de que el fichaje saliera del móvil
    [/belongs to another team|attendance of your own team/, 'sync.reason.other_team'],
    [/cannot check yourself in/i, 'srverr.yourself'],
    [/(CHECK_OUT|BREAK)_BEFORE_CHECK_IN/, 'srverr.out_before_in'],
    [/PERSON_(LEFT|ARCHIVED)/, 'sync.reason.person_left'],
    [/CHECK_IN_CONFLICT/, 'sync.reason.other_orchard_now'],
    [/SHIFT_OVERLAP/, 'srverr.shift_overlap'],
    [/SHIFT_TOO_LONG/, 'tse.overnight_too_long'],
    [/BREAK_OUTSIDE_SHIFT/, 'tse.break_outside_shift'],
    [/SHIFT_NOT_FOUND/, 'sync.reason.shift_not_found'],
    [/SHIFT_CLOSED/, 'sync.reason.shift_closed'],
    [/TIME_OUT_OF_RANGE/, 'srverr.clock'],
    [/TIME_IN_FUTURE/, 'tse.time_in_future'],
    [/^Two-factor|Require 2FA/, 'mfa.required_title'],
    [/already exists$/, 'srverr.exists'],
    [/BREAK_(ALREADY_RECORDED|NOT_STARTED|NOT_RECORDED)|SHIFT_CHANGED|_CHANGED:|conflict: record|modified since/i, 'srverr.changed'],
    [/QuotaExceeded/i, 'srverr.phone_full'],
    [/rate limit|\b429\b/i, 'login.err.rate_limit'],
    [/no orchard/i, 'logi.no_orchard'],
    [/not allowed|no permission|_CANNOT_|account is not active|insufficient permission|permission denied|row-level security|only rows the manager|^only an admin/i, 'srverr.not_allowed'],
    [/failed to (fetch|send a request)|network|load failed|fetch failed|timed out|check your connection|^offline$/i, 'login.err.network'],
];

/** La frase de un error conocido; null si no lo es */
export function knownServerError(t: TFunction, message: string): string | null {
    const hit = KNOWN.find(([re]) => re.test(message));
    return hit ? t(hit[1]) : null;
}

export function serverErrorText(t: TFunction, error: unknown): string {
    const raw = typeof error === 'string' ? error : (error as { message?: unknown } | null | undefined)?.message;
    const message = typeof raw === 'string' ? raw : '';
    logger.warn('[ServerError]', message || error);
    const text = knownServerError(t, message) ?? t('srverr.unknown');
    return text.charAt(0).toUpperCase() + text.slice(1);
}
