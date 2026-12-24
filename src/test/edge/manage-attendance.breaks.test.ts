/**
 * manage-attendance (el handler real de la Edge Function) contra una BD en
 * memoria: descansos sin fin y correcciones de la duración (money-3).
 * Los import por URL de Deno se sustituyen con vi.mock.
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { fakeEdgeDb, type EdgeRow } from './fakeEdgeDb';

const edge = vi.hoisted(() => ({
    handler: null as ((req: Request) => Promise<Response>) | null,
    client: null as unknown,
}));

vi.mock('https://deno.land/std@0.168.0/http/server.ts', () => ({
    serve: (h: (req: Request) => Promise<Response>) => { edge.handler = h; },
}));
vi.mock('https://esm.sh/@supabase/supabase-js@2', () => ({ createClient: () => edge.client }));

const MANAGER = '11111111-1111-4111-8111-111111111111';
const PICKER = '22222222-2222-4222-8222-222222222222';
const SHIFT = '33333333-3333-4333-8333-333333333333';
const SHIFT_2 = '44444444-4444-4444-8444-444444444444';
// Miércoles 9 de septiembre de 2026 (NZST, +12)
const nz = (hhmm: string) => new Date(`2026-09-09T${hhmm}:00+12:00`).toISOString();

const shift = (over: EdgeRow = {}): EdgeRow => ({
    id: SHIFT, picker_id: PICKER, orchard_id: 'o1', date: '2026-09-09', check_in: nz('08:00'), check_out: null,
    break_start: nz('12:00'), break_end: null, break_minutes: 30, hours_worked: null, corrected_at: null, deleted_at: null, ...over,
});

let rows: EdgeRow[];
let audits: EdgeRow[];

async function call(body: Record<string, unknown>) {
    const res = await edge.handler!(new Request('http://edge/manage-attendance', {
        method: 'POST', headers: { Authorization: 'Bearer t', 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }));
    return { status: res.status, body: await res.json() as Record<string, unknown> };
}
const row = (id = SHIFT) => rows.find(r => r.id === id)!;
const at = (hhmm: string) => vi.setSystemTime(new Date(nz(hhmm)));

beforeAll(async () => {
    vi.stubGlobal('Deno', { env: { get: () => 'http://edge' } });
    // Ruta en variable: tsc no sigue los import por URL de Deno
    const path = '../../../supabase/functions/manage-attendance/index.ts';
    await import(/* @vite-ignore */ path);
});

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    rows = [shift()];
    audits = [];
    edge.client = fakeEdgeDb({
        daily_attendance: rows,
        audit_logs: audits,
        users: [{ id: MANAGER, role: 'manager', orchard_id: 'o1', is_active: true }],
        pickers: [{ id: PICKER, team_leader_id: null }],
    }, { id: MANAGER, email: 'm@test.nz' });
});
afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe('manage-attendance: descanso sin fin', () => {
    it('al salir descuenta los 30 min normales (antes 120) y queda sin fin anotado, para revisar', async () => {
        at('16:00');
        const r = await call({ action: 'check_out', attendance_id: SHIFT });
        expect(r.status).toBe(200);
        expect(r.body.hours_worked).toBe(7.5);
        expect(row()).toMatchObject({ break_minutes: 30, break_end: null, hours_worked: 7.5 });
    });

    it('descanso empezado 10 min antes de salir: solo lo que quedaba de turno', async () => {
        rows[0].break_start = nz('15:50');
        at('16:00');
        expect((await call({ action: 'check_out', attendance_id: SHIFT })).body.hours_worked).toBe(7.83);
        expect(row().break_minutes).toBe(30);
    });

    it('el fin que llega tarde de la cola sin red sigue poniendo la duración real', async () => {
        at('16:00');
        await call({ action: 'check_out', attendance_id: SHIFT });
        at('16:05');
        const now = Date.now();
        const r = await call({ action: 'break_end', attendance_id: SHIFT, at: nz('12:45'), client_now: now });
        expect(r.body).toMatchObject({ break_minutes: 45, already: false });
        expect(row()).toMatchObject({ break_end: nz('12:45'), break_minutes: 45, hours_worked: 7.25 });
    });

    it('un fin posterior a la salida no cambia nada (no vuelve a sumar hasta 120 min)', async () => {
        at('16:00');
        await call({ action: 'check_out', attendance_id: SHIFT });
        at('16:20');
        const r = await call({ action: 'break_end', attendance_id: SHIFT });
        expect(r.body).toMatchObject({ already: true, break_minutes: 30, break_end: null });
        expect(row()).toMatchObject({ break_minutes: 30, break_end: null, hours_worked: 7.5 });
    });

    it('un descanso terminado de verdad guarda su duración', async () => {
        at('12:50');
        await call({ action: 'break_end', attendance_id: SHIFT });
        at('16:00');
        expect((await call({ action: 'check_out', attendance_id: SHIFT })).body.hours_worked).toBe(7.17);
        expect(row()).toMatchObject({ break_minutes: 50, break_end: nz('12:50') });
    });
});

describe('manage-attendance: corregir la duración del descanso', () => {
    const closed = (over: EdgeRow = {}) => shift({ check_out: nz('16:00'), break_end: nz('14:00'), break_minutes: 120, hours_worked: 6, ...over });
    const correct = (over: Record<string, unknown>) => call({ action: 'correct', attendance_id: SHIFT, reason: 'Break length fixed', ...over });

    beforeEach(() => at('17:00'));

    it('break_minutes cambia la duración, el fin y las horas, y queda en la auditoría (antes se ignoraba: 6 h)', async () => {
        rows[0] = closed();
        expect((await correct({ break_minutes: 30 })).status).toBe(200);
        expect(row()).toMatchObject({ break_start: nz('12:00'), break_minutes: 30, break_end: nz('12:30'), hours_worked: 7.5 });
        expect(audits[0]).toMatchObject({ old_values: { break_minutes: 120 }, new_values: { break_minutes: 30 } });
    });

    it('hora y duración a la vez', async () => {
        rows[0] = closed();
        await correct({ break_start: nz('12:30'), break_minutes: 45 });
        expect(row()).toMatchObject({ break_start: nz('12:30'), break_minutes: 45, break_end: nz('13:15'), hours_worked: 7.25 });
    });

    it('solo mover la hora conserva la duración; una corrección sin descanso no lo toca', async () => {
        rows[0] = closed({ break_minutes: 45, break_end: nz('12:45') });
        await correct({ break_start: nz('12:30') });
        expect(row()).toMatchObject({ break_minutes: 45, break_end: nz('13:15'), hours_worked: 7.25 });
        await correct({ check_out: nz('17:00') });
        expect(row()).toMatchObject({ break_minutes: 45, break_end: nz('13:15'), hours_worked: 8.25 });
    });

    it('quitar el descanso y anotar otro después: el nuevo dura 30, no lo del borrado', async () => {
        rows[0] = closed();
        await correct({ break_start: null });
        expect(row()).toMatchObject({ break_start: null, break_end: null, break_minutes: 30, hours_worked: 8 });
        await correct({ break_start: nz('12:00') });
        expect(row()).toMatchObject({ break_minutes: 30, break_end: nz('12:30'), hours_worked: 7.5 });
    });

    it('duración sin ningún descanso anotado: error claro, no se guarda nada', async () => {
        rows[0] = closed({ break_start: null, break_end: null, break_minutes: 30, hours_worked: 8 });
        const r = await correct({ break_minutes: 45 });
        expect(r.status).toBe(422);
        expect(String(r.body.error)).toContain('BREAK_NOT_RECORDED');
        expect(row()).toMatchObject({ break_minutes: 30, hours_worked: 8 });
        expect(audits).toEqual([]);
    });

    it('fuera de 0–120 se rechaza', async () => {
        rows[0] = closed();
        expect((await correct({ break_minutes: 121 })).status).toBe(400);
        expect((await correct({ break_minutes: -1 })).status).toBe(400);
        expect(row().break_minutes).toBe(120);
    });

    it('en lote: cada fichaje con su resultado', async () => {
        rows.splice(0, 1, closed(), closed({ id: SHIFT_2, break_start: null, break_end: null, break_minutes: 30, hours_worked: 8 }));
        const r = await call({
            action: 'correct_batch', reason: 'Break length fixed',
            items: [{ attendance_id: SHIFT, break_minutes: 30 }, { attendance_id: SHIFT_2, break_minutes: 30 }],
        });
        expect(r.body).toMatchObject({ succeeded: 1, failed: 1 });
        expect(row()).toMatchObject({ break_minutes: 30, hours_worked: 7.5 });
        expect(row(SHIFT_2)).toMatchObject({ break_start: null, hours_worked: 8 });
    });
});
