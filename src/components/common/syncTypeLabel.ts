/** Nombre legible (traducido) del tipo de cambio de la cola de sincronización */
import type { TFunction } from '@/i18n';
import { knownServerError } from '@/i18n/serverErrorText';

const TYPES = ['SCAN', 'MESSAGE', 'ATTENDANCE', 'ASSIGNMENT', 'CONTRACT', 'TRANSPORT', 'TIMESHEET', 'PICKER', 'QC_INSPECTION', 'UNLINK', 'BIN', 'LEAVE_REQUEST', 'CHAT_REACTION'];

export function syncTypeLabel(t: TFunction, type: string): string {
    return t(`sync.type.${TYPES.includes(type) ? type.toLowerCase() : 'other'}`);
}

/**
 * Por qué no se aceptó una cubeta. No se vuelve a enviar y ninguna pantalla la añade
 * otro día: se dice la causa, no a quién pedirlo. Las de la hora: _shared/scan-time.ts.
 */
const SCAN_REASONS: [RegExp, string][] = [
    // Las de antes del cierre se aceptan aunque lleguen después (trg_enforce_closed_day)
    [/INSERT_BLOCKED|DAY_CLOSED/, 'sync.scan.after_close'],
    [/PAY_WEEK_CLOS/, 'sync.scan.week_closed'],
    [/archived pickers/, 'sync.scan.person_left'],
    [/SCAN_(TIME_)?IN_FUTURE|INVALID_SCAN_TIME/, 'sync.scan.phone_clock'],
    [/TOO_MANY_SCANS/, 'sync.scan.same_second'],
    [/^OTHER_ORCHARD$/, 'sync.scan.other_orchard'],
];

/**
 * Motivo legible de un cambio que el servidor rechazó (p. ej. un pase de lista
 * guardado sin red antes de cerrar el día y enviado después). Si no se conoce, una
 * frase sencilla: el texto del servidor ya está en el registro.
 */
export function syncFailureReason(t: TFunction, reason: string | undefined, type?: string): string {
    const r = reason ?? '';
    const scan = type === 'SCAN' && SCAN_REASONS.find(([re]) => re.test(r));
    return scan ? t(scan[1]) : knownServerError(t, r) ?? t('sync.reason.unknown');
}
