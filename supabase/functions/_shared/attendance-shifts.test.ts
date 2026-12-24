// @vitest-environment node
/** Qué tramo toca cada fichaje (manage-attendance): reglas puras y fallos de la BD */
import { describe, expect, it, vi } from 'vitest';
import {
    checkIn, confirmedCheckOut, EARLIER_SHIFT_NOTE, findShift, hadLeft, insideProvisional, reviewsHours, type ShiftRow,
} from './attendance-shifts.ts';

const shift = (over: Partial<ShiftRow> = {}): ShiftRow => ({
    id: 's1', picker_id: 'p1', orchard_id: 'B', date: '2026-02-10',
    check_in: '2026-02-09T18:00:00Z', check_out: null, check_out_provisional: false,
    break_start: null, break_end: null, break_minutes: 30, hours_worked: null, corrected_at: null, notes: null,
    ...over,
});

/** Base de datos caída: toda consulta devuelve el error de red de supabase-js (sin código) */
const downDb = () => {
    const answer = { data: null, error: { message: 'fetch failed', details: '', hint: '', code: '' } };
    const query: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve(answer).then(ok) };
    for (const m of ['select', 'eq', 'is', 'lte', 'order', 'limit', 'maybeSingle', 'single', 'insert']) query[m] = () => query;
    return { from: () => query, rpc: () => query };
};

describe('hadLeft: person archived or deleted before the check-in time', () => {
    const at = '2026-02-10T03:00:00Z';
    const person = (over: object) => ({ id: 'p1', status: 'active', archived_at: null, deleted_at: null, ...over });
    it.each([
        ['active', {}, false],
        ['archived before', { status: 'archived', archived_at: '2026-02-10T02:59:59Z' }, true],
        ['terminated (inactive) before', { status: 'inactive', archived_at: '2026-02-10T02:00:00Z' }, true],
        ['archived after: a late offline check-in counts', { status: 'archived', archived_at: '2026-02-10T03:00:01Z' }, false],
        ['archived without a date', { status: 'archived' }, true],
        ['inactive without a date', { status: 'inactive' }, true],
        ['deleted before', { deleted_at: '2026-02-09T00:00:00Z' }, true],
        ['deleted after', { deleted_at: '2026-02-11T00:00:00Z' }, false],
        ['brought back: an old archive date does not count', { archived_at: '2026-01-01T00:00:00Z' }, false],
    ])('%s', (_name, over, expected) => {
        expect(hadLeft(person(over), at)).toBe(expected);
    });
});

describe('reviewsHours: what counts as having checked the hours of a shift', () => {
    const rest = { break_start: null, break_minutes: 30 };
    const normal = { check_in: '2026-02-09T18:00:00Z', check_out: '2026-02-10T02:00:00Z', ...rest };
    const long = { check_in: '2026-02-09T18:00:00Z', check_out: '2026-02-10T17:30:20Z', ...rest };
    const lunch = '2026-02-09T23:00:00Z';
    // El editor de una fila manda siempre las horas que enseña, aunque no se toquen
    const shown = { check_in: long.check_in, check_out: '2026-02-10T17:30:00Z' };
    it.each([
        ['the check-out of a long shift moved', { check_out: '2026-02-10T04:00:00Z' }, long, true],
        ['a long shift saved as it is: confirmed', shown, long, true],
        ['… also with its break as it was', { ...shown, break_start: lunch, break_minutes: 30 }, { ...long, break_start: lunch }, true],
        ['one-row editor, only the break changed', { ...shown, break_start: lunch }, long, false],
        ['one-row editor, only the break length changed', { ...shown, break_minutes: 45 }, { ...long, break_start: lunch }, false],
        ['one-row editor, only the break removed', { ...shown, break_start: null }, { ...long, break_start: lunch }, false],
        ['one-row editor, break and check-out changed', { check_in: long.check_in, check_out: '2026-02-10T17:00:00Z', break_start: lunch }, long, true],
        ['bulk edit of the check-in: nobody looked at the check-out', { check_in: '2026-02-09T18:10:00Z' }, long, false],
        ['bulk edit of the check-in that leaves a normal shift', { check_in: '2026-02-10T05:00:00Z' }, long, true],
        ['only the break of a long shift', { break_start: lunch }, long, false],
        ['only the break of an open shift', { break_start: lunch }, { ...normal, check_out: null }, false],
        ['check-in of an open shift', { check_in: '2026-02-09T18:10:00Z' }, { ...normal, check_out: null }, true],
        ['only the break of a normal shift', { break_start: lunch }, normal, true],
    ])('%s', (_name, correction, current, expected) => {
        expect(reviewsHours(correction, current)).toBe(expected);
    });
});

describe('provisional check-out', () => {
    const provisional = shift({ check_out: '2026-02-09T21:00:00Z', check_out_provisional: true, notes: EARLIER_SHIFT_NOTE });
    it('accepts what happened before it, not after', () => {
        expect(insideProvisional(provisional, '2026-02-09T20:59:00Z')).toBe(true);
        expect(insideProvisional(provisional, '2026-02-09T21:00:00Z')).toBe(false);
        expect(insideProvisional({ ...provisional, check_out_provisional: false }, '2026-02-09T20:59:00Z')).toBe(false);
    });
    it('the real check-out removes the automatic note, never one written by a person', () => {
        expect(confirmedCheckOut(provisional)).toEqual({ check_out_provisional: false, notes: null });
        expect(confirmedCheckOut(shift({ notes: 'left early, doctor' }))).toEqual({ check_out_provisional: false });
    });
});

describe('database down: retry later (503), never "not found"', () => {
    it.each([
        ['check-out / breaks', () => findShift(downDb(), 's1', 'p1', '2026-02-10T02:00:00Z')],
        ['check-in from the queue', () => checkIn(downDb(), downDb(), { pickerId: 'p1', orchardId: 'B', clientId: 'c1', at: '2026-02-10T02:00:00Z', skewMs: 0, actorId: 'u1' })],
        ['check-in without id', () => checkIn(downDb(), downDb(), { pickerId: 'p1', orchardId: 'B', at: '2026-02-10T02:00:00Z', skewMs: null, actorId: 'u1' })],
    ])('%s', async (_name, run) => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        await expect(run()).rejects.toMatchObject({ status: 503 });
    });
});

describe('moving between orchards: the open shift changed meanwhile', () => {
    // La primera mirada ve el turno de A abierto; al ir a cerrarlo ya no lo está
    const racingDb = () => {
        const calls = { rpc: 0, looks: 0, inserted: 0 };
        const tableQuery = (table: string) => {
            let inserting = false;
            const answer = () => {
                if (inserting) return { data: { id: 'new' }, error: null };
                if (table === 'pickers') return { data: { id: 'p1', status: 'active', archived_at: null, deleted_at: null }, error: null };
                calls.looks += 1;
                const check_out = calls.looks > 1 ? '2026-02-10T01:00:00Z' : null;
                return { data: [{ id: 'a1', orchard_id: 'A', check_in: '2026-02-09T18:00:00Z', check_out }], error: null };
            };
            const query: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve(answer()).then(ok) };
            for (const m of ['select', 'eq', 'is', 'order', 'maybeSingle', 'single']) query[m] = () => query;
            query.insert = () => { inserting = true; calls.inserted += 1; return query; };
            return query;
        };
        const rpc = () => {
            calls.rpc += 1;
            return Promise.resolve({ data: null, error: { code: 'PT409', message: 'SHIFT_CHANGED: the open shift changed meanwhile. Try again.' } });
        };
        return { calls, db: { from: tableQuery, rpc } };
    };
    it('looks again and checks in, instead of sending the phone away', async () => {
        const { calls, db } = racingDb();
        await expect(checkIn(db, db, { pickerId: 'p1', orchardId: 'B', at: '2026-02-10T02:00:00Z', skewMs: null, actorId: 'u1' }))
            .resolves.toEqual({ id: 'new', alreadyCheckedIn: false, closedShiftId: null });
        expect(calls).toEqual({ rpc: 1, looks: 2, inserted: 1 });
    });
});
