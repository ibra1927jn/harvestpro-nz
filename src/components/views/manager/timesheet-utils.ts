/**
 * Timesheet utilities — pure helper functions for attendance time formatting
 * Extracted from TimesheetEditor.tsx
 * @module views/manager/timesheet-utils
 */
import { logger } from '@/utils/logger';
import { PAY_RULES, mealBreakMissing, shiftHoursOf } from '@/services/harvestMetrics/pay';
import { BREAK_MAX_MINUTES, breakEndMissing } from '@/services/payroll/timesheetLogic';
import type { AttendanceCorrectionItem } from '@/services/attendance.service';
import type { DailyTimesheetRecord } from '@/services/payroll/payroll.types';
import { addDaysYMD, dateInNZST, todayNZST, nzOffsetOn } from '@/utils/nzst';

/** Attendance record row shape */
export interface AttendanceRow {
    id: string;
    picker_id: string;
    check_in: string | null;
    check_out: string | null;
    /** Hora del descanso de 30 min (no pagado) anotada por el team leader */
    break_start?: string | null;
    /** Fin del descanso; null con el turno cerrado = nadie lo marcó (se descuentan 30 min) */
    break_end?: string | null;
    break_minutes?: number | null;
    deleted_at?: string | null;
    updated_at?: string;
    status: string;
    date: string;
    correction_reason?: string;
    corrected_at?: string;
    /** Revisión de nómina / manager (approve-timesheet) */
    verified_by?: string | null;
    verified_at?: string | null;
    rejected_at?: string | null;
    rejection_reason?: string | null;
    picker?: {
        id: string;
        name: string;
        picker_id: string;
    };
}

const NZ_TIME = new Intl.DateTimeFormat('en-NZ', {
    timeZone: 'Pacific/Auckland',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
});

/** HH:MM en hora de Nueva Zelanda (no la zona del navegador) */
function nzHHMM(isoString: string): string {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) throw new Error('Invalid date');
    const parts = NZ_TIME.formatToParts(d);
    const hh = parts.find(p => p.type === 'hour')?.value ?? '00';
    const mm = parts.find(p => p.type === 'minute')?.value ?? '00';
    return `${hh.padStart(2, '0')}:${mm}`;
}

/** Format ISO timestamp to HH:MM (NZ time) for input fields */
export function formatTimeForInput(isoString: string): string {
    try {
        return nzHHMM(isoString);
    } catch (e) {
        logger.warn('[TimesheetEditor] Invalid date for input formatting:', isoString, e);
        return '';
    }
}

/** Format ISO timestamp to HH:MM (NZ time) for display */
export function formatTime(isoString: string | null): string {
    if (!isoString) return '—';
    try {
        return nzHHMM(isoString);
    } catch (e) {
        logger.warn('[TimesheetEditor] Invalid date for display formatting:', isoString, e);
        return '—';
    }
}

/**
 * Hora NZ de un día ("2026-10-05" + "07:30") → instante ISO en UTC.
 * Usa el desfase real de ese día (+12:00 en invierno, +13:00 en verano).
 * Antes se ponía siempre "+13:00": de abril a septiembre cada corrección
 * quedaba una hora desplazada. El domingo del cambio de hora, antes del
 * cambio vale el desfase de la víspera (un turno de noche puede acabar ahí).
 */
export function nzTimeToIso(dateYMD: string, hhmm: string): string {
    const withOffset = (offset: string) => new Date(`${dateYMD}T${hhmm}:00${offset}`).toISOString();
    const iso = withOffset(nzOffsetOn(dateYMD));
    if (nzHHMM(iso) === hhmm) return iso;
    const eve = withOffset(nzOffsetOn(addDaysYMD(dateYMD, -1)));
    return nzHHMM(eve) === hhmm ? eve : iso;
}

/**
 * Horas pagables de una fila: cálculo único (descanso de 30 min no pagado).
 * - Sin entrada: null.
 * - Sin salida en un día pasado: null (turno sin cerrar, hay que corregirlo).
 * - Sin salida hoy: hasta ahora.
 */
export function calculateHours(
    row: Pick<AttendanceRow, 'check_in' | 'check_out' | 'date' | 'break_start' | 'break_minutes'> & { corrected_at?: string | null },
    today: string = todayNZST(),
    now: Date = new Date(),
): number | null {
    if (!row.check_in) return null;
    if (!row.check_out && row.date < today) return null;
    // Cálculo único, igual que nómina (tope de 14 h sin corrección posterior a la salida)
    return shiftHoursOf(row, now).hours;
}

/**
 * Turno de más de 4 h sin descanso de comida anotado (ERA 2000 Parte 6D).
 * El pago solo descuenta descansos anotados: el team leader debe anotarlo.
 * Un turno sin cerrar de un día pasado no cuenta (ya sale como "sin cerrar").
 */
export function isMealBreakMissing(
    row: Pick<AttendanceRow, 'check_in' | 'check_out' | 'date' | 'break_start'>,
    today: string = todayNZST(),
    now: Date = new Date(),
): boolean {
    if (!row.check_in) return false;
    if (!row.check_out && row.date < today) return false;
    return mealBreakMissing([{ checkIn: row.check_in, checkOut: row.check_out, breakStart: row.break_start }], now);
}

/**
 * Turno cerrado con un descanso que nadie terminó: se descuentan los 30 min
 * normales (hasta 120 en filas antiguas) y hay que confirmar cuánto duró.
 */
export function isBreakUnfinished(row: Pick<AttendanceRow, 'check_out' | 'break_start' | 'break_end' | 'break_minutes'>): boolean {
    return breakEndMissing(row);
}

/** Flag abnormal hour counts (>12 or <0) */
export function isAbnormal(hours: number | null): boolean {
    return hours !== null && (hours > 12 || hours < 0);
}

/** Valores del formulario de corrección (HH:MM hora NZ) */
export interface CorrectionForm {
    checkIn: string;
    checkOut: string;
    breakStart: string;
    /** Duración del descanso en minutos */
    breakMinutes: string;
    reason: string;
}

export const EMPTY_CORRECTION: CorrectionForm = { checkIn: '', checkOut: '', breakStart: '', breakMinutes: '', reason: '' };

export { BREAK_MAX_MINUTES };

/** Letras que pide manage-attendance en el motivo (y con menos contestaba «Request failed») */
const REASON_MIN = 5;

/** Qué le falta al motivo (clave del texto), o null */
export function reasonProblem(reason: string): string | null {
    const letters = reason.trim().length;
    return letters === 0 ? 'tse.reason_required' : letters < REASON_MIN ? 'tse.reason_short' : null;
}

/** Vacío (no tocar) o minutos enteros de 0 a 120 */
export function isBreakMinutesValid(value: string): boolean {
    return value === '' || (/^\d+$/.test(value) && Number(value) <= BREAK_MAX_MINUTES);
}

/** Campos de hora y duración del formulario */
type CorrectionTimes = Pick<CorrectionForm, 'checkIn' | 'checkOut' | 'breakStart'> & Partial<Pick<CorrectionForm, 'breakMinutes'>>;

/** Formulario precargado con las horas actuales de la fila */
export function correctionFormFor(record: Pick<AttendanceRow, 'check_in' | 'check_out' | 'break_start' | 'break_minutes'>): CorrectionForm {
    return {
        checkIn: record.check_in ? formatTimeForInput(record.check_in) : '',
        checkOut: record.check_out ? formatTimeForInput(record.check_out) : '',
        breakStart: record.break_start ? formatTimeForInput(record.break_start) : '',
        breakMinutes: record.break_start ? String(record.break_minutes ?? PAY_RULES.mealBreakMinutes) : '',
        reason: '',
    };
}

/** ¿La salida es de un día posterior al de la hoja? (turno que pasa de medianoche) */
export function endsNextDay(row: Pick<AttendanceRow, 'date' | 'check_out'>): boolean {
    return !!row.check_out && dateInNZST(row.check_out) > row.date;
}

const hoursFrom = (startIso: string, endIso: string): number => (Date.parse(endIso) - Date.parse(startIso)) / 3_600_000;

/**
 * Hora de salida → instante. Si cae antes de la entrada, el turno pasó de
 * medianoche: es del día siguiente. Solo hasta 14 h: con más, lo probable es
 * una errata (04:30 por 16:30), así que se deja antes de la entrada y se rechaza.
 */
function checkOutIso(dateYMD: string, hhmm: string, checkIn: string | null | undefined): string {
    const sameDay = nzTimeToIso(dateYMD, hhmm);
    if (!checkIn || hoursFrom(checkIn, sameDay) >= 0) return sameDay;
    const nextDay = nzTimeToIso(addDaysYMD(dateYMD, 1), hhmm);
    return hoursFrom(checkIn, nextDay) <= PAY_RULES.maxUnreviewedShiftHours ? nextDay : sameDay;
}

/**
 * Hora del descanso → instante: del día siguiente si solo así cae dentro del
 * turno. Aún abierto, si así queda a 14 h o menos de la entrada (como la salida).
 */
function breakStartIso(dateYMD: string, hhmm: string, checkIn: string | null | undefined, checkOut: string | null | undefined): string {
    const sameDay = nzTimeToIso(dateYMD, hhmm);
    if (!checkIn || hoursFrom(checkIn, sameDay) >= 0) return sameDay;
    const nextDay = nzTimeToIso(addDaysYMD(dateYMD, 1), hhmm);
    const inside = checkOut ? hoursFrom(nextDay, checkOut) > 0 : hoursFrom(checkIn, nextDay) <= PAY_RULES.maxUnreviewedShiftHours;
    return inside ? nextDay : sameDay;
}

/** Con esta corrección, ¿la salida quedaría antes (o a la vez) que la entrada? */
export function isCheckOutBeforeCheckIn(
    record: Pick<AttendanceRow, 'check_in' | 'check_out'>,
    updates: Pick<AttendanceCorrectionItem, 'check_in' | 'check_out'>,
): boolean {
    const checkIn = updates.check_in ?? record.check_in;
    const checkOut = updates.check_out ?? record.check_out;
    return !!checkIn && !!checkOut && hoursFrom(checkIn, checkOut) <= 0;
}

/** ¿Pone una entrada o salida que aún no ha llegado? La salida real ya no se podría fichar. */
export function isTimeInFuture(updates: Pick<AttendanceCorrectionItem, 'check_in' | 'check_out'>, now: number = Date.now()): boolean {
    return [updates.check_in, updates.check_out].some(iso => !!iso && Date.parse(iso) > now + 5 * 60_000);
}

/** ¿El descanso nuevo cae fuera del turno? Ahí no se descontaría. */
export function isBreakOutsideShift(
    record: Pick<AttendanceRow, 'check_in' | 'check_out'>,
    updates: Pick<AttendanceCorrectionItem, 'check_in' | 'check_out' | 'break_start'>,
): boolean {
    if (!updates.break_start) return false;
    const checkIn = updates.check_in ?? record.check_in;
    const checkOut = updates.check_out ?? record.check_out;
    return (!!checkIn && hoursFrom(checkIn, updates.break_start) < 0)
        || (!!checkOut && hoursFrom(updates.break_start, checkOut) <= 0);
}

/**
 * Con esta corrección, ¿quedaría un turno de más de 14 h que acaba al día
 * siguiente? Es una salida olvidada que se marcó por la mañana. Corregir otra
 * cosa (el descanso) la daría por revisada y nómina pagaría todas esas horas.
 */
export function isOvernightTooLong(
    record: Pick<AttendanceRow, 'date' | 'check_in' | 'check_out'>,
    updates: Pick<AttendanceCorrectionItem, 'check_in' | 'check_out'>,
): boolean {
    const checkIn = updates.check_in ?? record.check_in;
    const checkOut = updates.check_out ?? record.check_out;
    return !!checkIn && !!checkOut && endsNextDay({ date: record.date, check_out: checkOut })
        && hoursFrom(checkIn, checkOut) > PAY_RULES.maxUnreviewedShiftHours;
}

/** Por qué no se puede guardar (clave del texto), o null: motivo, descanso y horas */
export function correctionProblem(
    record: Pick<AttendanceRow, 'date' | 'check_in' | 'check_out'>,
    form: Pick<CorrectionForm, 'reason' | 'breakMinutes'>,
    updates: Omit<AttendanceCorrectionItem, 'attendance_id'>,
): string | null {
    if (reasonProblem(form.reason)) return reasonProblem(form.reason);
    if (!isBreakMinutesValid(form.breakMinutes)) return 'tse.break_minutes_invalid';
    if (isCheckOutBeforeCheckIn(record, updates)) return 'tse.check_out_before_check_in';
    if (isOvernightTooLong(record, updates)) return 'tse.overnight_too_long';
    if (isTimeInFuture(updates)) return 'tse.time_in_future';
    if (isBreakOutsideShift(record, updates)) return 'tse.break_outside_shift';
    return null;
}

/**
 * Cambios a guardar: solo lo que cambió respecto a la hoja con la que se abrió
 * el formulario (horas NZ de ese día → instante UTC). Mandar también lo que no se
 * tocó deshacía lo que otra persona hubiera corregido mientras tanto.
 * - Descanso vacío = quitarlo; su duración, si cambió o si nadie marcó el fin
 *   (guardar la confirma).
 * - Sin cambiar nada: van las dos horas (guardar la hoja tal cual las confirma).
 * - Turno que se queda en más de 14 h: con la entrada va también la salida que se
 *   enseñaba; sin ella el servidor no da el turno por revisado (reviewsHours).
 */
export function buildCorrectionUpdates(
    opened: Pick<AttendanceRow, 'date' | 'break_start' | 'break_end' | 'break_minutes'> & Partial<Pick<AttendanceRow, 'check_in' | 'check_out'>>,
    form: CorrectionTimes,
): Omit<AttendanceCorrectionItem, 'attendance_id'> {
    const updates: Omit<AttendanceCorrectionItem, 'attendance_id'> = {};
    // Una hora sin cambiar conserva su instante (los segundos y el día)
    const unchanged = (value: string, iso: string | null | undefined) =>
        iso && value === formatTimeForInput(iso) ? new Date(iso).toISOString() : null;
    const seenIn = form.checkIn ? unchanged(form.checkIn, opened.check_in) ?? nzTimeToIso(opened.date, form.checkIn) : undefined;
    const checkIn = seenIn ?? opened.check_in;
    const sameOut = unchanged(form.checkOut, opened.check_out);
    const seenOut = !form.checkOut ? undefined
        : sameOut && (!checkIn || hoursFrom(checkIn, sameOut) > 0) ? sameOut : checkOutIso(opened.date, form.checkOut, checkIn);
    const checkOut = seenOut ?? opened.check_out;
    const changed = (iso: string | undefined, before: string | null | undefined) =>
        !!iso && (!before || Date.parse(iso) !== Date.parse(before));

    if (changed(seenIn, opened.check_in)) updates.check_in = seenIn;
    if (changed(seenOut, opened.check_out)) updates.check_out = seenOut;
    const previousBreak = opened.break_start ? formatTimeForInput(opened.break_start) : '';
    if (form.breakStart !== previousBreak) {
        updates.break_start = form.breakStart ? breakStartIso(opened.date, form.breakStart, checkIn, checkOut) : null;
    }
    if (form.breakStart && form.breakMinutes) {
        const minutes = Number(form.breakMinutes);
        const previous = opened.break_start ? opened.break_minutes ?? PAY_RULES.mealBreakMinutes : null;
        const unfinished = isBreakUnfinished({ ...opened, check_out: checkOut ?? null });
        if (minutes !== previous || unfinished) updates.break_minutes = minutes;
    }

    const confirming = Object.keys(updates).length === 0;
    if (confirming && seenIn) updates.check_in = seenIn;
    const staysLong = !!checkIn && !!checkOut && hoursFrom(checkIn, checkOut) > PAY_RULES.maxUnreviewedShiftHours;
    if ((confirming || (updates.check_in && staysLong)) && seenOut) updates.check_out = seenOut;
    return updates;
}

/** Estado de revisión de la hoja: rechazada gana a aprobada; sin revisar = pending */
export type TimesheetReviewStatus = 'approved' | 'rejected' | 'pending';

export function reviewStatusOf(
    row: Pick<AttendanceRow, 'verified_by' | 'verified_at' | 'rejected_at'>,
): TimesheetReviewStatus {
    if (row.rejected_at) return 'rejected';
    if (row.verified_by || row.verified_at) return 'approved';
    return 'pending';
}

/**
 * Fila "con aviso": sin hora de salida, o descanso de comida sin anotar o sin fin.
 * Es lo que selecciona «Seleccionar con aviso» en el editor.
 */
export function isFlagged(
    row: Pick<AttendanceRow, 'check_in' | 'check_out' | 'date' | 'break_start' | 'break_end' | 'break_minutes'>,
    today: string = todayNZST(),
    now: Date = new Date(),
): boolean {
    return !row.check_out || isMealBreakMissing(row, today, now) || isBreakUnfinished(row);
}

/**
 * Corrección en lote: la misma hora NZ para cada fichaje, convertida al
 * instante UTC de SU día (la salida, del siguiente si es antes de su entrada).
 * Solo van los campos con valor (vacío = no tocar).
 */
export function buildBatchItems(
    records: Array<Pick<AttendanceRow, 'id' | 'date'> & Partial<Pick<AttendanceRow, 'check_in' | 'check_out' | 'updated_at'>>>,
    form: CorrectionTimes,
): AttendanceCorrectionItem[] {
    return records.map(record => {
        const newCheckIn = form.checkIn ? nzTimeToIso(record.date, form.checkIn) : undefined;
        const checkIn = newCheckIn ?? record.check_in;
        const newCheckOut = form.checkOut ? checkOutIso(record.date, form.checkOut, checkIn) : undefined;
        return {
            attendance_id: record.id,
            ...(newCheckIn ? { check_in: newCheckIn } : {}),
            ...(newCheckOut ? { check_out: newCheckOut } : {}),
            ...(form.breakStart ? { break_start: breakStartIso(record.date, form.breakStart, checkIn, newCheckOut ?? record.check_out) } : {}),
            ...(form.breakMinutes ? { break_minutes: Number(form.breakMinutes) } : {}),
            ...(record.updated_at ? { current_updated_at: record.updated_at } : {}),
        };
    });
}

/** Totales de la hoja diaria (pie de tabla) */
export function dailyTimesheetTotals(rows: Array<{
    hours_worked: number; buckets_total: number; buckets_rejected: number;
    piece_earnings: number; top_up: number; total_earnings: number; is_below_minimum: boolean; pay_type?: DailyTimesheetRecord['pay_type'];
}>): { hours: number; buckets: number; rejected: number; piece: number; topUp: number; total: number; belowMinimum: number } {
    const sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((s, r) => s + f(r), 0);
    return {
        hours: sum(r => r.hours_worked),
        buckets: sum(r => r.buckets_total),
        rejected: sum(r => r.buckets_rejected),
        piece: sum(r => r.piece_earnings),
        topUp: sum(r => r.top_up),
        total: sum(r => r.total_earnings),
        belowMinimum: rows.filter(r => r.is_below_minimum && r.pay_type !== 'hourly').length,
    };
}
