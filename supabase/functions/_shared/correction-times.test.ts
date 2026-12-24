// @vitest-environment node
/**
 * Horas que no pueden ser verdad en una corrección de la hoja, justo en el borde.
 * 19 de 25 fallos plantados en estas reglas pasaban sin que ningún test lo notara.
 */
import { describe, expect, it } from 'vitest';
import { assertCorrectionTimes, assertSeenVersion } from './correction-times.ts';
import { FUTURE_TOLERANCE_MS } from './device-time.ts';

const NOW = Date.parse('2026-02-12T00:00:00Z');
// 07:00–15:30 del 10 de febrero en Nueva Zelanda (UTC+13)
const shift = { date: '2026-02-10', check_in: '2026-02-09T18:00:00Z', check_out: '2026-02-10T02:30:00Z', break_start: '2026-02-09T23:00:00Z' };
const plus = (iso: string, ms: number) => new Date(Date.parse(iso) + ms).toISOString();
const SECOND = 1000;
const HOUR = 3600 * SECOND;
const check = (change: object, over: object = {}, now = NOW) => () => assertCorrectionTimes({ ...shift, ...over }, change, now);

describe('assertCorrectionTimes', () => {
    it('a correction that says the truth goes through', () => {
        expect(check({ check_in: '2026-02-09T18:15:00Z', check_out: '2026-02-10T03:00:00Z', break_start: '2026-02-09T22:30:00Z' })).not.toThrow();
        expect(check({})).not.toThrow();
        expect(check({ check_in: null, break_start: null })).not.toThrow();
    });

    it.each(['check_in', 'check_out'] as const)('%s: not after now, with the margin of a phone clock', key => {
        const edge = plus(shift.check_out, FUTURE_TOLERANCE_MS);
        const over = key === 'check_in' ? { check_out: null } : {};
        const now = Date.parse(shift.check_out);
        expect(check({ [key]: edge }, over, now)).not.toThrow();
        expect(check({ [key]: plus(edge, 1) }, over, now)).toThrow('TIME_IN_FUTURE');
    });

    it('a check-out already stored in the future does not block another correction', () => {
        expect(check({ break_start: '2026-02-09T22:00:00Z' }, {}, Date.parse('2026-02-09T20:00:00Z'))).not.toThrow();
    });

    it('the check-in is on the day of the sheet or the one next to it (night shifts)', () => {
        const open = { check_out: null, break_start: null };
        expect(check({ check_in: '2026-02-08T11:00:00Z' }, open)).not.toThrow(); // 9 feb, 00:00 NZ
        expect(check({ check_in: '2026-02-08T10:59:00Z' }, open)).toThrow('CHECK_IN_OTHER_DAY'); // 8 feb, 23:59
        expect(check({ check_in: '2026-02-11T10:59:00Z' }, open)).not.toThrow(); // 11 feb, 23:59
        expect(check({ check_in: '2026-02-11T11:00:00Z' }, open)).toThrow('CHECK_IN_OTHER_DAY'); // 12 feb, 00:00
    });

    it.each([
        ['the check-out moved to before the check-in', { check_out: plus(shift.check_in, -1) }],
        ['the check-out moved to the same instant', { check_out: shift.check_in }],
        ['the check-in moved to the check-out', { check_in: shift.check_out }],
    ])('%s is refused', (_name, change) => {
        expect(check(change, { break_start: null })).toThrow('CHECK_OUT_BEFORE_CHECK_IN');
    });

    it('one second of work is still a shift', () => {
        expect(check({ check_out: plus(shift.check_in, SECOND) }, { break_start: null })).not.toThrow();
    });

    it('no shift is longer than 24 hours, and exactly 24 is one', () => {
        expect(check({ check_out: plus(shift.check_in, 24 * HOUR) })).not.toThrow();
        expect(check({ check_out: plus(shift.check_in, 24 * HOUR + 1) })).toThrow('SHIFT_TOO_LONG');
    });

    it('a sheet stored wrong can still be put right one value at a time', () => {
        // Guardada con 30 h: mover la entrada no la hace peor ni bloquea el arreglo
        const long = { check_out: plus(shift.check_in, 30 * HOUR) };
        expect(check({ check_in: plus(shift.check_in, HOUR) }, long)).not.toThrow();
        // Con la salida antes de la entrada: se puede quitar o cambiar otra cosa
        const upside = { check_out: plus(shift.check_in, -HOUR), break_start: null };
        expect(check({ check_out: upside.check_out }, upside)).not.toThrow();
    });

    it('the break starts inside the shift: at the check-in yes, at the check-out no', () => {
        const none = { break_start: null };
        expect(check({ break_start: shift.check_in }, none)).not.toThrow();
        expect(check({ break_start: plus(shift.check_in, -1) }, none)).toThrow('BREAK_OUTSIDE_SHIFT');
        expect(check({ break_start: plus(shift.check_out, -1) }, none)).not.toThrow();
        expect(check({ break_start: shift.check_out }, none)).toThrow('BREAK_OUTSIDE_SHIFT');
        expect(check({ break_start: plus(shift.check_out, HOUR) }, { ...none, check_out: null })).not.toThrow();
        expect(check({ break_start: shift.check_in }, { break_start: null, check_in: null })).not.toThrow();
    });
});

describe('assertSeenVersion: a sheet that somebody else corrected meanwhile', () => {
    const stored = { ...shift, break_minutes: 30, updated_at: '2026-02-11T00:00:00.000Z' };
    const old = '2026-02-10T20:00:00Z';
    const save = (change: object, seen: string | undefined = old) => () => assertSeenVersion(stored, change, seen);

    it('on the version that was read, or without saying which one, anything can change', () => {
        expect(save({ check_out: '2026-02-10T04:00:00Z' }, '2026-02-11T00:00:00+00:00')).not.toThrow();
        expect(save({ check_out: '2026-02-10T04:00:00Z' }, '')).not.toThrow();
    });

    it.each([
        ['the check-in', { check_in: '2026-02-09T19:00:00Z' }],
        ['the check-out', { check_out: '2026-02-10T04:00:00Z' }],
        ['the check-out, removed', { check_out: null }],
        ['the break', { break_start: '2026-02-09T22:00:00Z' }],
        ['the length of the break', { break_minutes: 45 }],
        ['one value among others left as they are', { check_in: stored.check_in, check_out: stored.check_out, break_minutes: 0 }],
    ])('on an old copy, changing %s is a conflict', (_name, change) => {
        expect(save(change)).toThrow('TIMESHEET_CHANGED');
    });

    it('the same correction sent again is not a conflict', () => {
        expect(save({ check_in: '2026-02-09T18:00:00+00:00', check_out: stored.check_out, break_start: stored.break_start, break_minutes: 30 })).not.toThrow();
        expect(save({ break_minutes: 30 })).not.toThrow();
        expect(save({})).not.toThrow();
    });
});
