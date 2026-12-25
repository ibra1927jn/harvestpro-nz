/**
 * Lógica pura de las pestañas de nómina.
 * @module components/views/payroll/payrollTabsLogic
 */

import type { TFunction } from '@/i18n';
import type { WeekTimesheet } from '@/services/payroll.service';

/** Pestañas donde el manager y el jefe de equipo corrigen horas, y el manager cubetas, para los textos que mandan allí */
export const correctionTabs = (t: TFunction) => ({ tab: t('nav.timesheets'), tl_tab: t('nav.timesheet'), fix_tab: t('nav.buckets') });

/** Abierto, o de más de 14 h sin corregir: no se aprueba (el servidor tampoco lo deja) */
export const canApprove = (ts: Pick<WeekTimesheet, 'check_out' | 'long_shift'>): boolean => !!ts.check_out && !ts.long_shift;

/** Hora local de NZ (HH:MM) o el texto alternativo si no hay marca */
export function nzClock(iso: string | null | undefined, fallback: string): string {
    if (!iso) return fallback;
    return new Date(iso).toLocaleTimeString('en-NZ', { timeZone: 'Pacific/Auckland', hour: '2-digit', minute: '2-digit' });
}

/** Calculadora rápida: el complemento solo cubre lo que falta hasta el mínimo */
export function quickWage(
    buckets: number,
    hours: number,
    rates: { bucket_rate: number; min_wage_rate: number }
): { pieceRate: number; minimumRequired: number; topUp: number; total: number } {
    const pieceRate = buckets * rates.bucket_rate;
    const minimumRequired = hours * rates.min_wage_rate;
    const topUp = Math.max(0, minimumRequired - pieceRate);
    return { pieceRate, minimumRequired, topUp, total: pieceRate + topUp };
}

/** Primeros `max` nombres separados por coma, con '…' si hay más */
export function namePreview(names: readonly string[], max = 6): string {
    return names.slice(0, max).join(', ') + (names.length > max ? '…' : '');
}
