/** Nombre legible (traducido) del tipo de cambio de la cola de sincronización */
import type { TFunction } from '@/i18n';

const TYPES = ['SCAN', 'MESSAGE', 'ATTENDANCE', 'ASSIGNMENT', 'CONTRACT', 'TRANSPORT', 'TIMESHEET', 'PICKER', 'QC_INSPECTION', 'UNLINK', 'BIN', 'LEAVE_REQUEST', 'CHAT_REACTION'];

export function syncTypeLabel(t: TFunction, type: string): string {
    return TYPES.includes(type) ? t(`sync.type.${type.toLowerCase()}`) : type;
}

/**
 * Motivo legible de un cambio que el servidor rechazó. Los de día o semana de
 * pago cerrados (p. ej. un pase de lista guardado sin red antes de cerrar el
 * día y enviado después) se dicen claro; el resto, tal cual llegó.
 */
export function syncFailureReason(t: TFunction, reason: string | undefined): string {
    const r = reason ?? '';
    if (r.includes('DAY_CLOSED')) return t('sync.reason.day_closed');
    if (r.includes('BADGE_TAKEN')) return t('sync.reason.badge_taken');
    if (r.includes('UNKNOWN_BADGE')) return t('sync.reason.unknown_badge');
    if (r.includes('PAY_WEEK_CLOSED')) return t('sync.reason.pay_week_closed');
    if (r.includes('SHIFT_NOT_FOUND')) return t('sync.reason.shift_not_found');
    if (r.includes('SHIFT_CLOSED')) return t('sync.reason.shift_closed');
    if (r.includes('CHECK_IN_CONFLICT')) return t('sync.reason.other_orchard_now');
    if (r.includes('PERSON_LEFT') || r.includes('PERSON_ARCHIVED')) return t('sync.reason.person_left');
    // RRHH la cambió de equipo antes de que este fichaje saliera del móvil (attendance-access.ts)
    if (r.includes('attendance of your own team')) return t('sync.reason.other_team');
    if (r === 'OTHER_ORCHARD') return t('sync.reason.other_orchard');
    return r;
}
