/**
 * manage-attendance (el handler real) contra una BD en memoria: añadir un turno
 * que faltó (undo-3), quitar uno que no existió (undo-8) y los fichajes sin señal
 * del líder de antes cuando RRHH ya movió a la persona (skeptic-5).
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { fakeEdgeDb, type EdgeRow } from './fakeEdgeDb';

const edge = vi.hoisted(() => ({
    handler: null as ((req: Request) => Promise<Response>) | null,
    session: null as unknown,
    service: null as unknown,
}));

vi.mock('https://deno.land/std@0.168.0/http/server.ts', () => ({
    serve: (h: (req: Request) => Promise<Response>) => { edge.handler = h; },
}));
vi.mock('https://esm.sh/@supabase/supabase-js@2', () => ({
    createClient: (_url: string, key: string) => (key === 'SUPABASE_SERVICE_ROLE_KEY' ? edge.service : edge.session),
}));

const id = (n: number) => `${String(n).repeat(8)}-1111-4111-8111-111111111111`;
const [ADMIN, MANAGER, LEADER, OTHER_LEADER, ANA, NEW_SHIFT, HERE, THERE] = [1, 2, 3, 4, 5, 6, 7, 8].map(id);
// Miércoles 9 de septiembre de 2026 (NZST, +12)
const nz = (hhmm: string, day = '2026-09-09') => new Date(`${day}T${hhmm}:00+12:00`).toISOString();
const at = (hhmm: string, day?: string) => vi.setSystemTime(new Date(nz(hhmm, day)));

const shift = (over: EdgeRow = {}): EdgeRow => ({
    id: id(9), picker_id: ANA, orchard_id: HERE, date: '2026-09-09', check_in: nz('07:00'), check_out: nz('11:00'), check_out_provisional: false,
    break_start: null, break_end: null, break_minutes: 30, hours_worked: 4, corrected_at: null, deleted_at: null, notes: null,
    recorded_by: LEADER, updated_at: nz('11:00'), ...over,
});

let rows: EdgeRow[];
let audits: EdgeRow[];
let buckets: EdgeRow[];
let ana: EdgeRow;
/** Cambios de equipo de Ana: hasta esa hora era de ese líder */
let moves: { until: string; leader: string | null }[];
let dayClosed: boolean;

/** Quién llama: la sesión no puede escribir lo que RLS le niega; la clave de servicio, sí */
function as(userId: string, role: string) {
    const tables = {
        daily_attendance: rows, audit_logs: audits, pickers: [ana], bucket_records: buckets,
        users: [{ id: userId, role, orchard_id: role === 'admin' ? null : HERE, is_active: true }],
    };
    const user = { id: userId, email: 'x@test.nz' };
    const rpc = {
        picker_team_leader_at: ({ p_at }: Record<string, unknown>) => {
            const move = moves.find(m => Date.parse(m.until) > Date.parse(String(p_at)));
            return move ? move.leader : ana.team_leader_id;
        },
        is_attendance_day_closed: () => dayClosed,
    };
    edge.service = fakeEdgeDb(tables, user, rpc);
    const session = fakeEdgeDb(tables, user, rpc);
    const refused = { data: null, error: { code: '42501', message: 'new row violates row-level security policy' } };
    edge.session = {
        ...session,
        from: (table: string) => {
            const outOfTeam = role === 'team_leader' && ana.team_leader_id !== null && ana.team_leader_id !== userId;
            if (table !== 'daily_attendance' || !outOfTeam) return session.from(table);
            const no = { select: () => no, eq: () => no, single: async () => refused, then: (ok: (v: unknown) => unknown) => Promise.resolve(refused).then(ok) };
            return { insert: () => no, update: () => no };
        },
    };
}

async function call(body: Record<string, unknown>) {
    const res = await edge.handler!(new Request('http://edge/manage-attendance', {
        method: 'POST', headers: { Authorization: 'Bearer t', 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }));
    return { status: res.status, body: await res.json() as Record<string, unknown> };
}

beforeAll(async () => {
    vi.stubGlobal('Deno', { env: { get: (name: string) => name } });
    const path = '../../../supabase/functions/manage-attendance/index.ts';
    await import(/* @vite-ignore */ path);
});

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    for (const level of ['info', 'warn', 'error'] as const) vi.spyOn(console, level).mockImplementation(() => undefined);
    rows = [];
    audits = [];
    buckets = [];
    moves = [];
    dayClosed = false;
    ana = { id: ANA, team_leader_id: LEADER, status: 'active', archived_at: null, deleted_at: null };
    at('09:00', '2026-09-14');
    as(MANAGER, 'manager');
});
afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe('add_shift: un turno que nadie fichó', () => {
    const add = (over: Record<string, unknown> = {}) => call({
        action: 'add_shift', client_id: NEW_SHIFT, picker_id: ANA, orchard_id: HERE,
        check_in: nz('07:00'), check_out: nz('15:30'), break_start: nz('12:00'), break_minutes: 30, reason: 'Missed in the roll call', ...over,
    });

    it('el manager lo añade días después: horas pagables, sin aprobar y con motivo en la auditoría', async () => {
        const r = await add();
        expect(r).toMatchObject({ status: 200, body: { success: true, id: NEW_SHIFT, already_added: false, hours_worked: 8 } });
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
            id: NEW_SHIFT, picker_id: ANA, orchard_id: HERE, date: '2026-09-09', check_in: nz('07:00'), check_out: nz('15:30'),
            break_start: nz('12:00'), break_end: nz('12:30'), break_minutes: 30, hours_worked: 8, status: 'present', recorded_by: MANAGER,
        });
        expect(rows[0].verified_by ?? null).toBeNull();
        // El motivo va también en la fila: si la auditoría falla no se pierde
        expect(rows[0].notes).toBe('Added later: Missed in the roll call');
        expect(audits).toMatchObject([{ record_id: NEW_SHIFT, user_id: MANAGER, new_values: { event: 'timesheet_added', reason: 'Missed in the roll call', orchard_id: HERE } }]);
    });

    it('repetir el envío (se perdió la respuesta) no crea otro', async () => {
        await add();
        expect(await add()).toMatchObject({ status: 200, body: { id: NEW_SHIFT, already_added: true } });
        expect([rows.length, audits.length]).toEqual([1, 1]);
        // Ese id de otra persona no es un reintento
        rows[0].picker_id = id(0);
        expect((await add()).status).toBe(409);
    });

    it('sin descanso, y un turno que pasa de medianoche: es del día en que entró', async () => {
        await add({ check_in: nz('20:00'), check_out: nz('02:00', '2026-09-10'), break_start: undefined, break_minutes: undefined });
        expect(rows[0]).toMatchObject({ date: '2026-09-09', hours_worked: 6 });
        expect(rows[0].break_start ?? null).toBeNull();
    });

    it.each([
        ['dentro de otro', shift(), nz('08:00'), nz('10:00')],
        ['en otro huerto', shift({ orchard_id: THERE }), nz('10:59'), nz('15:00')],
        ['abierto', shift({ check_out: null }), nz('12:00'), nz('15:00')],
        ['de la noche anterior', shift({ date: '2026-09-08', check_in: nz('22:00', '2026-09-08'), check_out: nz('03:00') }), nz('02:00'), nz('08:00')],
    ])('se cruza con un turno %s: no se añade', async (_name, existing, check_in, check_out) => {
        rows.push(existing);
        const r = await add({ check_in, check_out, break_start: undefined, break_minutes: undefined });
        expect(r.status).toBe(409);
        expect(String(r.body.error)).toContain('SHIFT_OVERLAP');
        expect([rows.length, audits.length]).toEqual([1, 0]);
    });

    it('justo antes o después de otro, sobre uno quitado o tras una salida olvidada ayer: sí', async () => {
        rows.push(shift(), shift({ id: id(0), deleted_at: nz('12:00'), check_in: nz('11:00'), check_out: nz('16:00') }),
            shift({ id: id(8), date: '2026-09-08', check_in: nz('07:00', '2026-09-08'), check_out: null }));
        expect((await add({ check_in: nz('11:00'), break_start: undefined, break_minutes: undefined })).status).toBe(200);
        expect(rows).toHaveLength(4);
    });

    it.each([
        ['una salida que aún no ha llegado', { check_in: nz('07:00', '2026-09-14'), check_out: nz('15:00', '2026-09-14') }, 'TIME_IN_FUTURE'],
        ['salida antes de la entrada', { check_out: nz('06:00') }, 'CHECK_OUT_BEFORE_CHECK_IN'],
        ['más de 24 h', { check_out: nz('07:01', '2026-09-10') }, 'SHIFT_TOO_LONG'],
        ['descanso fuera del turno', { break_start: nz('16:00') }, 'BREAK_OUTSIDE_SHIFT'],
        ['duración sin descanso', { break_start: undefined }, 'BREAK_NOT_RECORDED'],
    ])('%s: no se guarda', async (_name, over, code) => {
        const r = await add(over);
        expect(r.status).toBe(422);
        expect(String(r.body.error)).toContain(code);
        expect(rows).toEqual([]);
    });

    it('motivo de menos de 5 letras: lo dice', async () => {
        const r = await add({ reason: ' sick ' });
        expect(r.status).toBe(400);
        expect(String(r.body.hint)).toContain('at least 5 characters');
        expect(rows).toEqual([]);
    });

    it('quien ya no trabajaba ese día, no; lo que trabajó antes de la baja, sí', async () => {
        ana = { ...ana, status: 'archived', archived_at: nz('17:00') };
        as(MANAGER, 'manager');
        expect((await add()).status).toBe(200);
        rows.length = 0;
        ana.archived_at = nz('06:00');
        const r = await add();
        expect(r.status).toBe(409);
        expect(String(r.body.error)).toContain('PERSON_ARCHIVED');
        expect(rows).toEqual([]);
    });

    it('quién: el líder a su equipo o a quien no tiene; nunca a otro equipo, en otro huerto ni a uno mismo', async () => {
        as(LEADER, 'team_leader');
        expect((await add()).status).toBe(200);
        as(OTHER_LEADER, 'team_leader');
        expect((await add({ client_id: id(0) })).status).toBe(403);
        ana.team_leader_id = null;
        rows.length = 0;
        expect((await add({ client_id: id(0) })).status).toBe(200);
        expect((await add({ client_id: id(8), picker_id: OTHER_LEADER })).status).toBe(403);
        as(MANAGER, 'manager');
        expect((await add({ client_id: id(8), orchard_id: THERE })).status).toBe(403);
        expect((await add({ client_id: id(8), picker_id: MANAGER })).status).toBe(403);
        expect(rows).toHaveLength(1);
    });
});

describe('remove_shift: no vino, se fichó por error', () => {
    const remove = (over: Record<string, unknown> = {}) => call({ action: 'remove_shift', attendance_id: id(9), reason: 'Wrong name tapped', ...over });

    beforeEach(() => { rows.push(shift()); });

    it('solo un admin', async () => {
        for (const [who, role] of [[MANAGER, 'manager'], [LEADER, 'team_leader']]) {
            as(who, role);
            expect((await remove()).status).toBe(403);
        }
        expect(rows[0].deleted_at).toBeNull();
        expect(audits).toEqual([]);
    });

    it('el admin lo quita con motivo: queda oculto, no borrado, y en la auditoría', async () => {
        as(ADMIN, 'admin');
        expect(await remove()).toMatchObject({ status: 200, body: { success: true, attendance_id: id(9) } });
        expect(rows[0].deleted_at).toBe(new Date().toISOString());
        expect(audits).toMatchObject([{ record_id: id(9), user_id: ADMIN, new_values: { event: 'timesheet_removed', reason: 'Wrong name tapped' }, old_values: { check_in: nz('07:00') } }]);
        // Repetido: ya estaba hecho
        expect((await remove()).body).toMatchObject({ success: true });
        expect(audits).toHaveLength(1);
    });

    it('con cubetas ese día y ningún otro turno avisa antes: sin turno, la semana no se cierra', async () => {
        as(ADMIN, 'admin');
        buckets.push(...['09:00', '10:00'].map(h => ({ picker_id: ANA, scanned_at: nz(h), deleted_at: null })),
            { picker_id: ANA, scanned_at: nz('10:30'), deleted_at: nz('11:00') }, { picker_id: ANA, scanned_at: nz('09:00', '2026-09-10'), deleted_at: null });
        expect(await remove()).toMatchObject({ status: 200, body: { success: false, reason: 'HAS_BUCKETS', buckets: 2 } });
        expect(rows[0].deleted_at).toBeNull();
        expect(await remove({ with_buckets: true })).toMatchObject({ status: 200, body: { success: true } });
        expect(rows[0].deleted_at).not.toBeNull();
    });

    it('si le queda otro turno ese día, las cubetas ya tienen el suyo: sin aviso', async () => {
        as(ADMIN, 'admin');
        rows.push(shift({ id: id(0), check_in: nz('12:00'), check_out: nz('16:00') }));
        buckets.push({ picker_id: ANA, scanned_at: nz('09:00'), deleted_at: null });
        expect((await remove()).body).toMatchObject({ success: true });
    });

    it('si alguien lo cambió después de abrirlo, no se quita sin mirarlo otra vez', async () => {
        as(ADMIN, 'admin');
        const r = await remove({ current_updated_at: nz('10:00') });
        expect(r.status).toBe(409);
        expect(String(r.body.error)).toContain('TIMESHEET_CHANGED');
        expect(rows[0].deleted_at).toBeNull();
    });
});

describe('fichajes sin señal del líder de antes, con la persona ya en otro equipo', () => {
    const phone = (hhmm: string) => ({ at: nz(hhmm), client_now: Date.now(), clock_skew_ms: 0 });
    const checkIn = (hhmm: string, over: Record<string, unknown> = {}) =>
        call({ action: 'check_in', picker_id: ANA, orchard_id: HERE, client_id: NEW_SHIFT, ...phone(hhmm), ...over });
    const checkOut = (hhmm: string) => call({ action: 'check_out', attendance_id: id(9), picker_id: ANA, ...phone(hhmm) });

    beforeEach(() => {
        // RRHH la pasó de LEADER a OTHER_LEADER a las 12:00; el móvil de LEADER coge señal a las 17:00
        moves = [{ until: nz('12:00'), leader: LEADER }];
        ana.team_leader_id = OTHER_LEADER;
        at('17:00');
        as(LEADER, 'team_leader');
    });

    it('la entrada de las 07:00 se guarda a su nombre y queda anotado (antes 403 y a la lista roja)', async () => {
        expect(await checkIn('07:00')).toMatchObject({ status: 200, body: { id: NEW_SHIFT } });
        expect(rows).toMatchObject([{ id: NEW_SHIFT, check_in: nz('07:00'), recorded_by: LEADER }]);
        expect(audits).toMatchObject([{ record_id: NEW_SHIFT, user_id: LEADER, new_values: { event: 'recorded_before_team_change', action: 'check_in' } }]);
    });

    it('la salida y el descanso de un turno que empezó siendo suya, también si salió después del cambio', async () => {
        rows.push(shift({ check_out: null, hours_worked: null }));
        expect((await call({ action: 'break_start', attendance_id: id(9), picker_id: ANA, ...phone('10:00') })).status).toBe(200);
        expect((await call({ action: 'break_end', attendance_id: id(9), picker_id: ANA, ...phone('10:30') })).status).toBe(200);
        expect(await checkOut('15:30')).toMatchObject({ status: 200, body: { hours_worked: 8 } });
        expect(rows[0]).toMatchObject({ check_out: nz('15:30'), break_start: nz('10:00'), break_minutes: 30 });
    });

    it('lo que fichó después de que se la quitaran, no', async () => {
        expect((await checkIn('12:01')).status).toBe(403);
        rows.push(shift({ check_in: nz('12:30'), check_out: null, recorded_by: OTHER_LEADER }));
        expect((await checkOut('15:30')).status).toBe(403);
        expect(rows[0].check_out).toBeNull();
        // Sin hora del móvil (con señal) manda el equipo de ahora
        expect((await checkIn('07:00', { at: undefined })).status).toBe(403);
    });

    it('nunca a quien no fue suya: ni otro líder, ni el turno de cuando no tenía equipo', async () => {
        as(id(0), 'team_leader');
        expect((await checkIn('07:00')).status).toBe(403);
        moves = [{ until: nz('12:00'), leader: null }];
        rows.push(shift({ check_out: null }));
        expect((await checkOut('15:30')).status).toBe(403);
        // La entrada de cuando no tenía equipo sí: a esa hora cualquiera del huerto podía ficharla
        rows.length = 0;
        expect((await checkIn('07:00')).status).toBe(200);
    });

    it('con el día cerrado, tampoco; y corregir la hoja sigue siendo del equipo de ahora', async () => {
        dayClosed = true;
        const r = await checkIn('07:00');
        expect(r.status).toBe(409);
        expect(String(r.body.error)).toContain('DAY_CLOSED');
        rows.push(shift());
        expect((await call({ action: 'correct', attendance_id: id(9), check_out: nz('12:00'), reason: 'Left at noon' })).status).toBe(403);
        expect(rows).toEqual([shift()]);
    });
});
