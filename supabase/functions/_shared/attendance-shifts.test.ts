// @vitest-environment node
/** Qué tramo toca cada fichaje (manage-attendance): reglas puras y fallos de la BD */
import { describe, expect, it, vi } from 'vitest';
import { fakeEdgeDb, type EdgeRow } from '../../../src/test/edge/fakeEdgeDb';
import {
    checkIn, confirmedCheckOut, EARLIER_SHIFT_NOTE, findShift, hadLeft, insideProvisional, reviewsHours, type ShiftRow,
} from './attendance-shifts.ts';
import { correctionCovers, shiftNeedsReview } from './pay-rules.ts';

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
        ['only the break of a shift open since long ago (its check-out may still arrive, with nobody looking)', { break_start: lunch }, { ...normal, check_out: null }, false],
        ['check-in of an open shift', { check_in: '2026-02-09T18:10:00Z' }, { ...normal, check_out: null }, true],
        ['only the break of a normal shift', { break_start: lunch }, normal, true],
    ])('%s', (_name, correction, current, expected) => {
        expect(reviewsHours(correction, current)).toBe(expected);
    });

    // M9: la hoja no decía quién había corregido el descanso de un turno en marcha
    it('only the break of a shift going on: the sheet says who, and no check-out gets past 14 h by it', () => {
        const open = { ...normal, check_out: null };
        const after = (hours: number) => Date.parse(normal.check_in) + hours * 3_600_000;
        expect(reviewsHours({ break_start: lunch }, open, after(5))).toBe(true);
        expect(reviewsHours({ break_minutes: 45 }, { ...open, break_start: lunch }, after(14))).toBe(true);
        expect(reviewsHours({ break_start: lunch }, open, after(14.01))).toBe(false);
        // Una salida que llega después de corregir: no la cubre; una de antes cabe en 14 h
        const correctedAt = new Date(after(14)).toISOString();
        expect(correctionCovers(correctedAt, new Date(after(14.5)).toISOString())).toBe(false);
        expect(shiftNeedsReview({ checkIn: normal.check_in, checkOut: correctedAt })).toBe(false);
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

/**
 * Fichar y buscar el tramo contra una base en memoria. 14 de 25 fallos plantados en
 * estas reglas solo los veían los tests de Deno, que no corren en cada cambio.
 */
const DATE = '2026-02-10';
const stored = (over: EdgeRow = {}): EdgeRow => ({ ...shift(), date: DATE, deleted_at: null, ...over });
function world(attendance: EdgeRow[], person: EdgeRow | null = { id: 'p1', status: 'active', archived_at: null, deleted_at: null }) {
    const tables = { daily_attendance: attendance, pickers: person ? [person] : [] };
    const rpc = vi.fn(async (_name: string, _args: Record<string, unknown>) => ({ data: 'moved', error: null as { message: string } | null }));
    return { db: { ...fakeEdgeDb(tables, { id: 'u1', email: 'test@test.nz' }), rpc }, attendance, rpc };
}
const input = { pickerId: 'p1', orchardId: 'B', clientId: 'c1', at: '2026-02-09T19:00:00Z', skewMs: 1200, actorId: 'u1' };

describe('checkIn', () => {
    it('opens a shift as recorded, not as approved', async () => {
        const w = world([]);
        await expect(checkIn(w.db, w.db, input)).resolves.toEqual({ id: 'c1', alreadyCheckedIn: false, closedShiftId: null });
        expect(w.attendance).toEqual([{
            id: 'c1', picker_id: 'p1', orchard_id: 'B', date: DATE, check_in: input.at, check_in_clock_skew_ms: 1200, status: 'present', recorded_by: 'u1',
        }]);
    });

    it('the same check-in sent again does not make another shift', async () => {
        const w = world([stored({ id: 'c1', check_out: '2026-02-10T01:00:00Z' })]);
        await expect(checkIn(w.db, w.db, input)).resolves.toEqual({ id: 'c1', alreadyCheckedIn: true, closedShiftId: null });
        expect(w.attendance).toHaveLength(1);
    });

    it('nor when a phone without ids repeats it at the same instant, with the shift already ended', async () => {
        const w = world([stored({ id: 's1', check_in: input.at, check_out: '2026-02-10T01:00:00Z' })]);
        await expect(checkIn(w.db, w.db, { ...input, clientId: undefined })).resolves.toEqual({ id: 's1', alreadyCheckedIn: true, closedShiftId: null });
        // A esa hora en otro huerto es otro fichaje
        const other = world([stored({ id: 's1', orchard_id: 'A', check_in: input.at, check_out: '2026-02-10T01:00:00Z' })]);
        await expect(checkIn(other.db, other.db, input)).resolves.toMatchObject({ id: 'c1', alreadyCheckedIn: false });
    });

    it('an id that belongs to somebody else is refused, and a deleted shift is not brought back', async () => {
        const other = world([stored({ id: 'c1', picker_id: 'p2' })]);
        await expect(checkIn(other.db, other.db, input)).rejects.toMatchObject({ status: 409 });
        const gone = world([stored({ id: 'c1', deleted_at: '2026-02-10T00:00:00Z' })]);
        await expect(checkIn(gone.db, gone.db, input)).rejects.toMatchObject({ status: 404, message: expect.stringContaining('SHIFT_NOT_FOUND') });
        expect(gone.attendance).toHaveLength(1);
    });

    it('somebody who does not exist or had already left is not clocked in', async () => {
        const nobody = world([], null);
        await expect(checkIn(nobody.db, nobody.db, input)).rejects.toMatchObject({ status: 404 });
        const left = world([], { id: 'p1', status: 'archived', archived_at: '2026-02-09T00:00:00Z', deleted_at: null });
        await expect(checkIn(left.db, left.db, input)).rejects.toMatchObject({ status: 409, message: expect.stringContaining('PERSON_ARCHIVED') });
        expect([...nobody.attendance, ...left.attendance]).toEqual([]);
    });

    it('somebody already working here stays in the same shift', async () => {
        const w = world([stored()]);
        await expect(checkIn(w.db, w.db, input)).resolves.toEqual({ id: 's1', alreadyCheckedIn: true, closedShiftId: null });
        expect(w.attendance).toHaveLength(1);
    });

    it('a check-in less than a minute before the open one is the same (double tap, two phones)', async () => {
        const at = (ms: number) => new Date(Date.parse(input.at) - ms).toISOString();
        const near = world([stored({ check_in: input.at })]);
        await expect(checkIn(near.db, near.db, { ...input, at: at(60_000) })).resolves.toMatchObject({ id: 's1', alreadyCheckedIn: true });
        const far = world([stored({ check_in: input.at })]);
        await expect(checkIn(far.db, far.db, { ...input, at: at(60_001) })).resolves.toMatchObject({ id: 'c1', alreadyCheckedIn: false });
    });

    it('a check-in that arrives late ends where the next shift starts, until its real check-out comes', async () => {
        const w = world([stored({ check_in: '2026-02-09T21:00:00Z' })]);
        await checkIn(w.db, w.db, input);
        expect(w.attendance[0]).toMatchObject({ id: 's1', check_in: '2026-02-09T21:00:00Z', check_out: null });
        expect(w.attendance[1]).toMatchObject({ id: 'c1', check_out: '2026-02-09T21:00:00Z', check_out_provisional: true, hours_worked: 2, notes: EARLIER_SHIFT_NOTE });
    });

    it('with an open shift in another orchard, both change together', async () => {
        const w = world([stored({ id: 'a1', orchard_id: 'A' })]);
        await expect(checkIn(w.db, w.db, input)).resolves.toEqual({ id: 'moved', alreadyCheckedIn: false, closedShiftId: 'a1' });
        expect(w.rpc).toHaveBeenCalledWith('check_in_from_other_orchard', {
            p_actor: 'u1', p_open_shift_id: 'a1', p_shift_id: 'c1', p_picker_id: 'p1', p_orchard_id: 'B', p_at: input.at, p_clock_skew_ms: 1200,
        });
        expect(w.attendance).toHaveLength(1);
    });

    it('checked in at another orchard at that same instant: somebody has to look at it', async () => {
        const w = world([stored({ id: 'a1', orchard_id: 'A', check_in: input.at })]);
        await expect(checkIn(w.db, w.db, input)).rejects.toMatchObject({ status: 409, message: expect.stringContaining('CHECK_IN_CONFLICT') });
        expect(w.rpc).not.toHaveBeenCalled();
    });

    it('a change that keeps crossing is tried twice, not for ever', async () => {
        const w = world([stored({ id: 'a1', orchard_id: 'A' })]);
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        w.rpc.mockResolvedValue({ data: 'x', error: Object.assign(new Error('SHIFT_CHANGED'), { code: 'PT409' }) });
        await expect(checkIn(w.db, w.db, input)).rejects.toBeInstanceOf(Error);
        expect(w.rpc).toHaveBeenCalledTimes(2);
    });
});

describe('findShift: which shift a check-out or a break belongs to', () => {
    const at = '2026-02-10T02:00:00Z';
    const find = (rows: EdgeRow[], id: string, picker?: string, when = at) => { const { db } = world(rows); return findShift(db, id, picker, when); };
    const provisional = { id: 'late', check_in: '2026-02-09T18:00:00Z', check_out: '2026-02-09T21:00:00Z', check_out_provisional: true, notes: EARLIER_SHIFT_NOTE };

    it('the one with that id, open or ended', async () => {
        await expect(find([stored({ id: 'other' }), stored({ check_out: '2026-02-10T01:00:00Z' })], 's1')).resolves.toMatchObject({ id: 's1' });
    });

    it('an id nobody knows: the open shift of that person on that day, never one that started later', async () => {
        await expect(find([stored()], 'lost', 'p1')).resolves.toMatchObject({ id: 's1' });
        await expect(find([stored({ check_in: '2026-02-10T02:00:01Z' })], 'lost', 'p1')).rejects.toMatchObject({ status: 404 });
        await expect(find([stored({ picker_id: 'p2' })], 'lost', 'p1')).rejects.toMatchObject({ status: 404 });
        await expect(find([stored({ deleted_at: at })], 's1')).rejects.toMatchObject({ status: 404 });
    });

    it('a shift ended by itself: before that hour it is still that one, after it is the one that goes on', async () => {
        const rows = [stored(provisional), stored({ id: 'next', check_in: '2026-02-09T21:00:00Z' })];
        await expect(find(rows, 'late', undefined, '2026-02-09T20:00:00Z')).resolves.toMatchObject({ id: 'late' });
        await expect(find(rows, 'late')).resolves.toMatchObject({ id: 'next' });
    });

    it('if the one that goes on is in another orchard, it stays with its own', async () => {
        const rows = [stored(provisional), stored({ id: 'next', orchard_id: 'A', check_in: '2026-02-09T21:00:00Z' })];
        await expect(find(rows, 'late')).resolves.toMatchObject({ id: 'late', check_out: provisional.check_out });
    });

    it('if nothing goes on, a shift that came in late is still open for its phone; any other stays ended', async () => {
        const ended = stored({ id: 'next', check_in: '2026-02-09T21:00:00Z', check_out: '2026-02-10T01:00:00Z' });
        await expect(find([stored(provisional), ended], 'late')).resolves.toMatchObject({ id: 'late', check_out: null });
        await expect(find([stored({ ...provisional, notes: 'Auto-closed: x' }), ended], 'late')).resolves.toMatchObject({ id: 'late', check_out: provisional.check_out });
    });
});
