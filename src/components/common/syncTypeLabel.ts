/** Nombre legible (traducido) del tipo de cambio de la cola de sincronización */
import type { TFunction } from '@/i18n';
import { knownServerError } from '@/i18n/serverErrorText';

const TYPES = ['SCAN', 'MESSAGE', 'ATTENDANCE', 'ASSIGNMENT', 'CONTRACT', 'TRANSPORT', 'TIMESHEET', 'PICKER', 'QC_INSPECTION', 'UNLINK', 'BIN', 'LEAVE_REQUEST', 'CHAT_REACTION'];

export function syncTypeLabel(t: TFunction, type: string): string {
    return TYPES.includes(type) ? t(`sync.type.${type.toLowerCase()}`) : type;
}

/**
 * Motivo legible de un cambio que el servidor rechazó (p. ej. un pase de lista
 * guardado sin red antes de cerrar el día y enviado después); si no se conoce,
 * tal cual llegó.
 */
export function syncFailureReason(t: TFunction, reason: string | undefined): string {
    const r = reason ?? '';
    return knownServerError(t, r) ?? r;
}
