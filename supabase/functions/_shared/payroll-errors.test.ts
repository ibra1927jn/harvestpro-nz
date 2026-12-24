// @vitest-environment node
/**
 * computePayroll cuando la BD falla a media lectura: es un fallo pasajero (503),
 * no un rechazo de los datos (400).
 */
import { describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from '../../../src/test/payroll-reference/fakeSupabase';
import { toStatusError } from './errors.ts';
import { computePayroll } from './payroll-calc.ts';

const nz = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+13:00`).toISOString();
const WEEK = { start_date: '2026-10-12', end_date: '2026-10-18' };

function database(failing?: string) {
  const db = fakeSupabase({
    harvest_settings: [{ orchard_id: 'o1', piece_rate: 6.5, min_wage_rate: 23.95 }],
    piece_rates: [],
    daily_attendance: [{
      id: 'a1', picker_id: 'p1', orchard_id: 'o1', date: '2026-10-14', deleted_at: null, break_start: null, break_minutes: null,
      check_in: nz('2026-10-14', '08:00'), check_out: nz('2026-10-14', '12:00'),
    }],
    bucket_records: [],
    contracts: [{ employee_id: 'p1', hourly_rate: 30, start_date: '2026-01-01', end_date: null, status: 'active', deleted_at: null }],
    pickers: [{ id: 'p1', name: 'Ana' }],
  });
  const error = { code: '57014', message: 'canceling statement due to statement timeout', details: null, hint: null };
  // Cualquier cadena de filtros de la tabla que falla acaba en el error
  const broken: Record<string, unknown> = {
    then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: null, error }).then(ok),
  };
  for (const m of ['select', 'is', 'eq', 'in', 'gt', 'gte', 'lt', 'lte', 'order', 'range', 'limit']) broken[m] = () => broken;
  return { rpc: db.rpc, from: (table: string) => (table === failing ? broken : db.from(table)) };
}

describe('computePayroll with a failing database', () => {
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);

  it('pays the contract rate when every read works (4 h x 30)', async () => {
    expect((await computePayroll(database(), WEEK)).summary.total_earnings).toBe(120);
  });

  it.each(['harvest_settings', 'daily_attendance', 'bucket_records'])('fails as temporarily unavailable when %s cannot be read', async table => {
    const failure = await computePayroll(database(table), WEEK).catch((e: unknown) => e);
    expect(toStatusError(failure)?.status).toBe(503);
  });
});
