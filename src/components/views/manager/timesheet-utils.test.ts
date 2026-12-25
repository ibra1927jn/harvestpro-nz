/**
 * timesheet-utils — Pure Function Tests
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('@/utils/logger', () => ({
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
    formatTimeForInput, formatTime, calculateHours, isAbnormal, nzTimeToIso,
    buildCorrectionUpdates, correctionFormFor, dailyTimesheetTotals, isMealBreakMissing,
    buildBatchItems, isFlagged, isBreakUnfinished, isBreakMinutesValid, endsNextDay, isCheckOutBeforeCheckIn, isOvernightTooLong,
} from './timesheet-utils';

describe('timesheet-utils', () => {
    describe('isMealBreakMissing (aviso al team leader: solo se descuenta lo anotado)', () => {
        const r = (check_in: string | null, check_out: string | null, extra: Record<string, unknown> = {}) =>
            ({ date: '2026-03-07', check_in, check_out, ...extra });
        it('closed shift over 4 h without a break: missing', () => {
            expect(isMealBreakMissing(r('2026-03-07T07:00:00Z', '2026-03-07T11:30:00Z'), '2026-03-07')).toBe(true);
        });
        it('4 h or less: not needed', () => {
            expect(isMealBreakMissing(r('2026-03-07T07:00:00Z', '2026-03-07T11:00:00Z'), '2026-03-07')).toBe(false);
        });
        it('break recorded inside the shift: not missing', () => {
            expect(isMealBreakMissing(r('2026-03-07T07:00:00Z', '2026-03-07T15:00:00Z', { break_start: '2026-03-07T11:00:00Z' }), '2026-03-07')).toBe(false);
        });
        it('open shift today counts until now', () => {
            expect(isMealBreakMissing(r('2026-03-07T07:00:00Z', null), '2026-03-07', new Date('2026-03-07T10:00:00Z'))).toBe(false);
            expect(isMealBreakMissing(r('2026-03-07T07:00:00Z', null), '2026-03-07', new Date('2026-03-07T12:00:00Z'))).toBe(true);
        });
        it('open shift of a past day is flagged as not closed instead', () => {
            expect(isMealBreakMissing(r('2026-03-07T07:00:00Z', null), '2026-03-08')).toBe(false);
        });
    });

    describe('formatTimeForInput', () => {
        it('formats ISO string to HH:MM pattern', () => {
            const result = formatTimeForInput('2026-03-07T09:30:00Z');
            expect(result).toMatch(/^\d{2}:\d{2}$/);
        });

        it('handles midnight correctly', () => {
            const result = formatTimeForInput('2026-03-07T00:00:00Z');
            expect(result).toMatch(/^\d{2}:\d{2}$/);
        });
    });

    describe('formatTime', () => {
        it('returns dash for null', () => {
            expect(formatTime(null)).toBe('—');
        });

        it('formats valid ISO string to a non-dash value', () => {
            const result = formatTime('2026-03-07T14:30:00Z');
            expect(result).toBeTruthy();
            expect(result).not.toBe('—');
        });
    });

    describe('calculateHours (cálculo único: descanso de 30 min no pagado)', () => {
        const row = (check_in: string | null, check_out: string | null, extra: Record<string, unknown> = {}) =>
            ({ date: '2026-03-07', check_in, check_out, ...extra });

        it('returns null when no check-in', () => {
            expect(calculateHours(row(null, null), '2026-03-07')).toBeNull();
        });

        it('8 h shift with the break recorded pays 7.5 h', () => {
            expect(calculateHours(row('2026-03-07T07:00:00Z', '2026-03-07T15:00:00Z', { break_start: '2026-03-07T11:00:00Z' }), '2026-03-07')).toBe(7.5);
        });

        it('8 h shift without a recorded break pays 8 h (nothing deducted)', () => {
            expect(calculateHours(row('2026-03-07T07:00:00Z', '2026-03-07T15:00:00Z'), '2026-03-07')).toBe(8);
        });

        it('short shift (≤ 4 h) has no break deducted', () => {
            expect(calculateHours(row('2026-03-07T07:00:00Z', '2026-03-07T10:30:00Z'), '2026-03-07')).toBe(3.5);
        });

        it('recorded break outside the shift is not deducted', () => {
            expect(calculateHours(row('2026-03-07T07:00:00Z', '2026-03-07T15:00:00Z', { break_start: '2026-03-06T12:00:00Z' }), '2026-03-07')).toBe(8);
        });

        it('open shift today counts until now', () => {
            const now = new Date('2026-03-07T09:00:00Z');
            expect(calculateHours(row('2026-03-07T07:00:00Z', null), '2026-03-07', now)).toBe(2);
        });

        it('open shift on a past day is not counted (must be closed)', () => {
            expect(calculateHours(row('2026-03-07T07:00:00Z', null), '2026-03-08')).toBeNull();
        });
    });

    describe('nzTimeToIso (hora NZ del día → UTC)', () => {
        it('summer (NZDT, +13)', () => {
            expect(nzTimeToIso('2026-10-12', '07:30')).toBe('2026-10-11T18:30:00.000Z');
        });

        it('the day the clock changes: before and after the change (a night shift ends there)', () => {
            // Domingo 27-09-2026: a las 02:00 pasan a ser las 03:00
            expect(nzTimeToIso('2026-09-27', '00:30')).toBe('2026-09-26T12:30:00.000Z');
            expect(nzTimeToIso('2026-09-27', '03:30')).toBe('2026-09-26T14:30:00.000Z');
            // Domingo 04-04-2027: a las 03:00 vuelven a ser las 02:00
            expect(nzTimeToIso('2027-04-04', '00:30')).toBe('2027-04-03T11:30:00.000Z');
            expect(nzTimeToIso('2027-04-04', '07:00')).toBe('2027-04-03T19:00:00.000Z');
        });

        it('winter (NZST, +12) — before it always used +13 and was an hour off', () => {
            expect(nzTimeToIso('2026-06-15', '07:30')).toBe('2026-06-14T19:30:00.000Z');
        });
    });

    describe('formatTime in NZ time regardless of browser zone', () => {
        it('shows NZ hour', () => {
            expect(formatTime('2026-10-11T18:30:00.000Z')).toBe('07:30');
            expect(formatTimeForInput('2026-06-14T19:30:00.000Z')).toBe('07:30');
        });
    });

    describe('isAbnormal', () => {
        it('returns false for null', () => {
            expect(isAbnormal(null)).toBe(false);
        });

        it('returns false for normal hours', () => {
            expect(isAbnormal(8)).toBe(false);
            expect(isAbnormal(12)).toBe(false);
        });

        it('returns true for > 12 hours', () => {
            expect(isAbnormal(13)).toBe(true);
        });

        it('returns true for negative hours', () => {
            expect(isAbnormal(-1)).toBe(true);
        });
    });
});

// ── Corrección y totales (extraídos de TimesheetEditor) ──

describe('correction form', () => {
    // 2026-10-13 es horario de verano NZ (+13:00); 2026-06-01 invierno (+12:00)
    it('prefills NZ HH:MM from the stored instants', () => {
        expect(correctionFormFor({ check_in: '2026-10-12T19:30:00Z', check_out: null, break_start: '2026-10-12T23:00:00Z' }))
            .toEqual({ checkIn: '08:30', checkOut: '', breakStart: '12:00', breakMinutes: '30', reason: '' });
        expect(correctionFormFor({ check_in: null, check_out: null, break_start: '2026-10-12T23:00:00Z', break_minutes: 45 }).breakMinutes).toBe('45');
        expect(correctionFormFor({ check_in: null, check_out: null, break_start: null, break_minutes: 30 }).breakMinutes).toBe('');
    });

    // money-3: antes la duración no se podía corregir (un descanso sin fin quedaba en 120 min)
    it('sends the break length only when it changed', () => {
        const rec = { date: '2026-10-13', break_start: '2026-10-12T23:00:00Z', break_end: '2026-10-13T01:00:00Z', break_minutes: 120, check_out: '2026-10-13T03:30:00Z' };
        const form = { checkIn: '', checkOut: '', breakStart: '12:00' };
        expect(buildCorrectionUpdates(rec, { ...form, breakMinutes: '120' })).toEqual({});
        expect(buildCorrectionUpdates(rec, { ...form, breakMinutes: '' })).toEqual({});
        expect(buildCorrectionUpdates(rec, { ...form, breakMinutes: '30' })).toEqual({ break_minutes: 30 });
        expect(buildCorrectionUpdates(rec, { ...form, breakStart: '', breakMinutes: '30' })).toEqual({ break_start: null });
    });

    it('new break: its length goes with it; break without an end: saving confirms the length shown', () => {
        expect(buildCorrectionUpdates({ date: '2026-10-13', break_start: null, break_minutes: 30 }, { checkIn: '', checkOut: '', breakStart: '12:00', breakMinutes: '45' }))
            .toEqual({ break_start: '2026-10-12T23:00:00.000Z', break_minutes: 45 });
        const unfinished = { date: '2026-10-13', break_start: '2026-10-12T23:00:00Z', break_end: null, break_minutes: 30, check_out: '2026-10-13T03:30:00Z' };
        expect(buildCorrectionUpdates(unfinished, { checkIn: '', checkOut: '', breakStart: '12:00', breakMinutes: '30' })).toEqual({ break_minutes: 30 });
        // Descanso en curso (sin salida): no se da por terminado al corregir otra cosa
        expect(buildCorrectionUpdates({ ...unfinished, check_out: null }, { checkIn: '', checkOut: '', breakStart: '12:00', breakMinutes: '30' })).toEqual({});
    });

    it('break length: empty or whole minutes from 0 to 120', () => {
        expect(['', '0', '30', '120'].map(isBreakMinutesValid)).toEqual([true, true, true, true]);
        expect(['121', '-5', '30.5', 'x'].map(isBreakMinutesValid)).toEqual([false, false, false, false]);
    });

    it('converts NZ times of that day to UTC with the right offset', () => {
        const u = buildCorrectionUpdates({ date: '2026-06-01', break_start: null }, { checkIn: '07:00', checkOut: '15:30', breakStart: '' });
        expect(u).toEqual({ check_in: '2026-05-31T19:00:00.000Z', check_out: '2026-06-01T03:30:00.000Z' });
    });

    it('sends the break only when it changed, and null to clear it', () => {
        const rec = { date: '2026-10-13', break_start: '2026-10-12T23:00:00Z' };
        expect(buildCorrectionUpdates(rec, { checkIn: '', checkOut: '', breakStart: '12:00' })).toEqual({});
        expect(buildCorrectionUpdates(rec, { checkIn: '', checkOut: '', breakStart: '' })).toEqual({ break_start: null });
        expect(buildCorrectionUpdates(rec, { checkIn: '', checkOut: '', breakStart: '12:30' })).toEqual({ break_start: '2026-10-12T23:30:00.000Z' });
    });
});

// money-9: la salida se ponía siempre en el día de la entrada (salida < entrada: el servidor la rechaza)
describe('shift that ends after midnight', () => {
    // Packhouse: martes 13-10-2026 (NZDT, +13) de 16:00 a 00:30 del miércoles
    const night = {
        date: '2026-10-13', check_in: '2026-10-13T03:00:00Z', check_out: '2026-10-13T11:30:00Z',
        break_start: '2026-10-13T07:00:00Z', break_end: '2026-10-13T07:30:00Z', break_minutes: 30,
    };
    const form = (over: Partial<ReturnType<typeof correctionFormFor>> = {}) => ({ ...correctionFormFor(night), ...over });

    it('a check-out earlier than the check-in is on the next day', () => {
        expect(buildCorrectionUpdates(night, form({ checkOut: '01:00' })).check_out).toBe('2026-10-13T12:00:00.000Z');
        expect(buildCorrectionUpdates(night, form({ checkOut: '23:45' })).check_out).toBe('2026-10-13T10:45:00.000Z');
    });

    it('correcting only the break or the check-in keeps the check-out on its own day', () => {
        expect(buildCorrectionUpdates(night, form({ breakStart: '20:30' }))).toEqual({ break_start: '2026-10-13T07:30:00.000Z' });
        expect(buildCorrectionUpdates(night, form({ checkIn: '15:30' }))).toEqual({ check_in: '2026-10-13T02:30:00.000Z' });
        // La nueva entrada es después de la salida que había: esa salida pasa al día siguiente
        const early = { ...night, check_in: '2026-10-12T18:00:00Z', check_out: '2026-10-12T20:00:00Z', break_start: null }; // 07:00 → 09:00
        expect(buildCorrectionUpdates(early, { ...correctionFormFor(early), checkIn: '22:00' }))
            .toEqual({ check_in: '2026-10-13T09:00:00.000Z', check_out: '2026-10-13T20:00:00.000Z' });
    });

    // offices-1: el formulario mandaba siempre la entrada y la salida que enseñaba, y
    // corregir el descanso devolvía la salida que otra persona ya había corregido
    it('sends only what changed since the form was opened; saving as it is confirms the times', () => {
        expect(buildCorrectionUpdates(night, form({ breakMinutes: '45' }))).toEqual({ break_minutes: 45 });
        expect(buildCorrectionUpdates(night, form({ checkOut: '23:45' }))).toEqual({ check_out: '2026-10-13T10:45:00.000Z' });
        // Nada cambiado: es confirmar las horas (salida provisional, turno largo)
        expect(buildCorrectionUpdates(night, form())).toEqual({ check_in: '2026-10-13T03:00:00.000Z', check_out: '2026-10-13T11:30:00.000Z' });
    });

    it('a shift that stays over 14 h: changing the check-in also says which check-out was seen', () => {
        const long = { ...night, check_in: '2026-10-12T16:00:00Z', check_out: '2026-10-13T08:00:00Z', break_start: null }; // 05:00 → 21:00
        expect(buildCorrectionUpdates(long, { ...correctionFormFor(long), checkIn: '05:30' }))
            .toEqual({ check_in: '2026-10-12T16:30:00.000Z', check_out: '2026-10-13T08:00:00.000Z' });
        // Solo el descanso no da por vista la salida
        expect(buildCorrectionUpdates(long, { ...correctionFormFor(long), breakStart: '12:00' })).toEqual({ break_start: '2026-10-12T23:00:00.000Z' });
    });

    it('a break after midnight is on the next day too; a break before the check-in is not', () => {
        const late = { ...night, check_in: '2026-10-13T08:00:00Z', check_out: '2026-10-13T16:00:00Z' }; // 21:00 → 05:00
        const f = { ...correctionFormFor(late), breakStart: '01:00' };
        expect(buildCorrectionUpdates(late, f).break_start).toBe('2026-10-13T12:00:00.000Z');
        const day = { ...night, check_in: '2026-10-12T19:00:00Z', check_out: '2026-10-13T03:00:00Z' }; // 08:00 → 16:00
        expect(buildCorrectionUpdates(day, { ...correctionFormFor(day), breakStart: '07:00' }).break_start).toBe('2026-10-12T18:00:00.000Z');
    });

    it('still open: a break after midnight is on the next day; one before a morning check-in is not', () => {
        const late = { ...night, check_in: '2026-10-13T08:00:00Z', check_out: null, break_start: null }; // 21:00
        const f = { ...correctionFormFor(late), breakStart: '01:00' };
        expect(buildCorrectionUpdates(late, f).break_start).toBe('2026-10-13T12:00:00.000Z');
        expect(buildBatchItems([{ id: 'a', ...late }], { checkIn: '', checkOut: '', breakStart: '01:00' })[0].break_start).toBe('2026-10-13T12:00:00.000Z');
        const day = { ...late, check_in: '2026-10-12T19:00:00Z' }; // 08:00
        expect(buildCorrectionUpdates(day, { ...correctionFormFor(day), breakStart: '07:00' }).break_start).toBe('2026-10-12T18:00:00.000Z');
    });

    it('closing a forgotten night shift: check-out typed, none before', () => {
        const open = { ...night, check_out: null };
        expect(buildCorrectionUpdates(open, { ...correctionFormFor(open), checkOut: '00:15' }).check_out).toBe('2026-10-13T11:15:00.000Z');
    });

    it('a 04:30 typed instead of 16:30 does not become a 21 h shift: it stays before the check-in and is refused', () => {
        const day = { ...night, check_in: '2026-10-12T18:00:00Z', check_out: null, break_start: null }; // 07:00
        const f = { ...correctionFormFor(day), checkOut: '04:30' };
        expect(buildCorrectionUpdates(day, f).check_out).toBe('2026-10-12T15:30:00.000Z');
        expect(isCheckOutBeforeCheckIn(day, buildCorrectionUpdates(day, f))).toBe(true);
        expect(isCheckOutBeforeCheckIn(night, buildCorrectionUpdates(night, form({ checkOut: '01:00' })))).toBe(false);
        expect(isCheckOutBeforeCheckIn(night, buildCorrectionUpdates(night, form({ checkOut: '16:00' })))).toBe(true);
        expect(isCheckOutBeforeCheckIn(day, {})).toBe(false);
    });

    it('a forgotten check-out marked the next morning cannot be confirmed by correcting something else', () => {
        // 07:00 → 07:30 del día siguiente (24.5 h): anotar el descanso la daba por revisada y pagaba las 24 h
        const forgotten = { ...night, check_in: '2026-10-12T18:00:00Z', check_out: '2026-10-13T18:30:00Z', break_start: null, break_end: null };
        const f = correctionFormFor(forgotten);
        expect(isOvernightTooLong(forgotten, buildCorrectionUpdates(forgotten, { ...f, breakStart: '12:00' }))).toBe(true);
        expect(isOvernightTooLong(forgotten, buildCorrectionUpdates(forgotten, { ...f, checkOut: '16:30' }))).toBe(false);
        expect(isOvernightTooLong(night, buildCorrectionUpdates(night, form({ breakStart: '20:30' })))).toBe(false);
        // Más de 14 h sin pasar de medianoche: como siempre, la hora que ve quien corrige
        const long = { ...night, check_in: '2026-10-12T16:00:00Z', check_out: '2026-10-13T08:00:00Z' }; // 05:00 → 21:00
        expect(isOvernightTooLong(long, buildCorrectionUpdates(long, correctionFormFor(long)))).toBe(false);
    });

    it('works across the daylight saving change (Sunday 27-09-2026, 02:00 → 03:00)', () => {
        // Sábado 26 a las 18:00 (+12) → 03:30 del domingo (+13): 8.5 h
        const dst = { ...night, date: '2026-09-26', check_in: '2026-09-26T06:00:00Z', check_out: null, break_start: null };
        expect(buildCorrectionUpdates(dst, { ...correctionFormFor(dst), checkOut: '03:30' }).check_out).toBe('2026-09-26T14:30:00.000Z');
    });

    it('batch: each timesheet by its own check-in', () => {
        const items = buildBatchItems([
            { id: 'night', date: '2026-10-13', check_in: '2026-10-13T03:00:00Z', check_out: null },
            { id: 'late', date: '2026-10-13', check_in: '2026-10-13T08:00:00Z', check_out: '2026-10-14T11:30:00Z' }, // cerrado un día tarde
            { id: 'day', date: '2026-10-13', check_in: '2026-10-12T18:00:00Z', check_out: null },
        ], { checkIn: '', checkOut: '00:30', breakStart: '' });
        expect(items.map(i => i.check_out)).toEqual(['2026-10-13T11:30:00.000Z', '2026-10-13T11:30:00.000Z', '2026-10-12T11:30:00.000Z']);
        // La versión que se ve en la lista: si otra persona la corrigió después, no se pisa
        expect(buildBatchItems([{ id: 'v', date: '2026-10-13', updated_at: '2026-10-13T03:00:00.123456+00:00' }], { checkIn: '16:00', checkOut: '', breakStart: '' })[0].current_updated_at)
            .toBe('2026-10-13T03:00:00.123456+00:00');
        const both = buildBatchItems([{ id: 'x', date: '2026-10-13' }], { checkIn: '16:00', checkOut: '00:30', breakStart: '20:00' });
        expect(both).toEqual([{ attendance_id: 'x', check_in: '2026-10-13T03:00:00.000Z', check_out: '2026-10-13T11:30:00.000Z', break_start: '2026-10-13T07:00:00.000Z' }]);
    });

    it('endsNextDay: to show "+1 day" next to the check-out', () => {
        expect(endsNextDay(night)).toBe(true);
        expect(endsNextDay({ date: '2026-10-13', check_out: '2026-10-13T10:30:00Z' })).toBe(false); // 23:30
        expect(endsNextDay({ date: '2026-10-13', check_out: null })).toBe(false);
    });
});

describe('batch correction (#9)', () => {
    it('isFlagged: no check-out or meal break missing on a > 4 h shift', () => {
        const today = '2026-10-13';
        const now = new Date('2026-10-13T06:00:00Z'); // 19:00 NZ
        // Sin salida hoy: con aviso
        expect(isFlagged({ check_in: '2026-10-12T18:00:00Z', check_out: null, date: today, break_start: null }, today, now)).toBe(true);
        // 8 h sin descanso anotado: con aviso
        expect(isFlagged({ check_in: '2026-10-12T18:00:00Z', check_out: '2026-10-13T02:00:00Z', date: today, break_start: null }, today, now)).toBe(true);
        // 8 h con descanso anotado: sin aviso
        expect(isFlagged({ check_in: '2026-10-12T18:00:00Z', check_out: '2026-10-13T02:00:00Z', date: today, break_start: '2026-10-12T23:00:00Z' }, today, now)).toBe(false);
        // Turno corto cerrado: sin aviso
        expect(isFlagged({ check_in: '2026-10-12T18:00:00Z', check_out: '2026-10-12T21:00:00Z', date: today, break_start: null }, today, now)).toBe(false);
    });

    it('isFlagged: a closed shift whose break has no recorded end (30 min were deducted)', () => {
        const row = { check_in: '2026-10-12T18:00:00Z', check_out: '2026-10-13T02:00:00Z', date: '2026-10-13', break_start: '2026-10-12T23:00:00Z' };
        expect(isBreakUnfinished({ ...row, break_end: null })).toBe(true);
        expect(isFlagged({ ...row, break_end: null }, '2026-10-13')).toBe(true);
        expect(isBreakUnfinished({ ...row, break_end: '2026-10-12T23:30:00Z' })).toBe(false);
        // Antes el servidor lo cerraba a la hora de salida y descontaba hasta 120 min
        expect(isBreakUnfinished({ ...row, break_end: '2026-10-13T02:00:00+00:00', break_minutes: 120 })).toBe(true);
        // Aún trabajando: está en descanso, no falta nada
        expect(isBreakUnfinished({ ...row, check_out: null, break_end: null })).toBe(false);
        expect(isBreakUnfinished({ ...row, break_start: null, break_end: null })).toBe(false);
    });

    it('buildBatchItems: break length for every timesheet', () => {
        expect(buildBatchItems([{ id: 'a', date: '2026-10-13' }], { checkIn: '', checkOut: '', breakStart: '', breakMinutes: '30' }))
            .toEqual([{ attendance_id: 'a', break_minutes: 30 }]);
    });

    it('buildBatchItems: the same NZ time becomes the UTC instant of each timesheet\'s own day; empty fields are left out', () => {
        const items = buildBatchItems(
            [{ id: 'a', date: '2026-10-13' }, { id: 'b', date: '2026-06-01' }],
            { checkIn: '', checkOut: '16:30', breakStart: '12:00' },
        );
        expect(items).toEqual([
            { attendance_id: 'a', check_out: '2026-10-13T03:30:00.000Z', break_start: '2026-10-12T23:00:00.000Z' }, // +13
            { attendance_id: 'b', check_out: '2026-06-01T04:30:00.000Z', break_start: '2026-06-01T00:00:00.000Z' }, // +12
        ]);
        expect(buildBatchItems([{ id: 'a', date: '2026-10-13' }], { checkIn: '', checkOut: '', breakStart: '' }))
            .toEqual([{ attendance_id: 'a' }]);
    });
});

describe('dailyTimesheetTotals', () => {
    it('sums every column and counts people below minimum', () => {
        const row = (h: number, b: number, r: number, p: number, t: number, below: boolean) => ({
            hours_worked: h, buckets_total: b, buckets_rejected: r, piece_earnings: p, top_up: t, total_earnings: p + t, is_below_minimum: below,
        });
        expect(dailyTimesheetTotals([row(8, 40, 1, 260, 0, false), row(7.5, 10, 0, 65, 114.63, true)])).toEqual({
            hours: 15.5, buckets: 50, rejected: 1, piece: 325, topUp: 114.63, total: 439.63, belowMinimum: 1,
        });
        expect(dailyTimesheetTotals([]).total).toBe(0);
        // Quien cobra por horas no está «por debajo del mínimo»: su jornal suma, su marca no
        const hourly = { ...row(8, 0, 0, 0, 240, true), pay_type: 'hourly' as const };
        expect(dailyTimesheetTotals([hourly, row(7.5, 10, 0, 65, 114.63, true)])).toMatchObject({ topUp: 354.63, belowMinimum: 1 });
    });
});

describe('reviewStatusOf', () => {
    it('rejected wins over approved; nothing = pending', async () => {
        const { reviewStatusOf } = await import('./timesheet-utils');
        expect(reviewStatusOf({ verified_by: 'u', verified_at: 'x', rejected_at: null })).toBe('approved');
        expect(reviewStatusOf({ verified_by: null, verified_at: null, rejected_at: 'x' })).toBe('rejected');
        expect(reviewStatusOf({ verified_by: 'u', rejected_at: 'x' })).toBe('rejected');
        expect(reviewStatusOf({})).toBe('pending');
    });
});
