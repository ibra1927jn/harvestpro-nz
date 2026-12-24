// @vitest-environment node
/**
 * computePayroll mientras la gente trabaja: entre una página y la siguiente
 * llegan cubetas y fichajes (un móvil que recupera la señal manda los de hace
 * horas). Leyendo por posición, cada fila que entraba antes de la página en
 * curso repetía otra ya leída y esa cubeta se pagaba dos veces.
 */
import { describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from '../../../src/test/payroll-reference/fakeSupabase';
import { computePayroll } from './payroll-calc.ts';

const DAY = { start_date: '2026-10-14', end_date: '2026-10-14' };
const START = Date.parse('2026-10-14T08:00:00+13:00');
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const bucket = (n: number, atMs: number) => ({
  id: uid(n), picker_id: 'p1', orchard_id: 'o1', variety: null, quality_grade: 'A', deleted_at: null, scanned_at: new Date(atMs).toISOString(),
});

describe('payroll read while scans keep arriving', () => {
  vi.spyOn(console, 'info').mockImplementation(() => undefined);

  it('no bucket is paid twice and none is lost', async () => {
    // 2500 cubetas en 3 páginas, de tres en tres con la misma hora
    const buckets = Array.from({ length: 2500 }, (_, i) => bucket((i * 7919) % 100_003, START + Math.floor(i / 3) * 5_000));
    const shift = (n: number, picker_id: string) => ({
      id: uid(n), picker_id, orchard_id: 'o1', date: '2026-10-14', deleted_at: null, break_start: null, break_minutes: null, corrected_at: null,
      check_in: '2026-10-14T08:00:00+13:00', check_out: '2026-10-14T16:00:00+13:00',
    });
    const tables = {
      harvest_settings: [{ orchard_id: 'o1', piece_rate: 6.5, min_wage_rate: 23.95 }],
      piece_rates: [], contracts: [], pickers: [{ id: 'p1', name: 'Ana' }],
      // 1500 personas fichadas: dos páginas
      daily_attendance: Array.from({ length: 1500 }, (_, i) => shift(1000 + i, i === 0 ? 'p1' : `x${i}`)),
      bucket_records: buckets,
    };
    const reads: Record<string, number> = {};
    const db = fakeSupabase(tables, {
      maxRows: 1000,
      afterRead: table => {
        reads[table] = (reads[table] ?? 0) + 1;
        if (reads[table] !== 1) return;
        // Llegan 40 cubetas de otra persona, de primera hora, y su fichaje
        if (table === 'bucket_records') tables.bucket_records.push(...Array.from({ length: 40 }, (_, i) => ({ ...bucket(200_000 + i, START + i), picker_id: 'late' })));
        if (table === 'daily_attendance') tables.daily_attendance.push(shift(1, 'late'));
      },
    });
    const { picker_breakdown } = await computePayroll(db, DAY);
    expect(reads).toMatchObject({ bucket_records: 3, daily_attendance: 2 });
    expect(picker_breakdown.find(p => p.picker_id === 'p1')?.buckets).toBe(2500);
    expect(new Set(picker_breakdown.map(p => p.picker_id)).size).toBe(1500);
  });
});
