/**
 * Resumen de la nómina (computePayroll) con cifras hechas a mano: totales, cuántas
 * personas quedan por debajo del mínimo y qué entra al pedir un solo huerto. Los
 * fallos plantados en estas sumas (empezar en 1, contar a todos, dejar fuera el
 * primer o el último día) no los notaba ningún test.
 */
import { afterAll, beforeAll, describe, it, expect, vi } from 'vitest';
import { computePayroll } from '../../../supabase/functions/_shared/payroll-calc.ts';
import { payrollForOrchard } from '../../../supabase/functions/_shared/payroll-orchard.ts';
import { fakeSupabase } from './fakeSupabase';

const MONDAY = '2026-10-12';
const SUNDAY = '2026-10-18';
const nz = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+13:00`).toISOString();
let n = 0;
/** 4 horas (sin descanso que descontar) y unas cubetas a las 09:00 */
const morning = (picker_id: string, orchard_id: string, date: string, buckets: number) => ({
    shift: { id: ++n, picker_id, orchard_id, date, check_in: nz(date, '08:00'), check_out: nz(date, '12:00'), break_start: null, break_minutes: null, deleted_at: null },
    buckets: Array.from({ length: buckets }, () => ({ id: ++n, picker_id, orchard_id, variety: null, scanned_at: nz(date, '09:00'), quality_grade: 'A', deleted_at: null })),
});
const world = (days: ReturnType<typeof morning>[], minWage = 23.95, roles: Record<string, string> = {}) => fakeSupabase({
    harvest_settings: [{ orchard_id: 'A', piece_rate: 6.5, min_wage_rate: minWage }, { orchard_id: 'B', piece_rate: 6.5, min_wage_rate: minWage }],
    piece_rates: [], contracts: [],
    daily_attendance: days.map(d => d.shift),
    bucket_records: days.flatMap(d => d.buckets),
    pickers: ['p1', 'p2', 'p3', 'p4'].map(id => ({ id, name: `TEST ${id}`, role: roles[id] ?? 'picker' })),
});
const WEEK = [
    morning('p1', 'A', '2026-10-14', 20), // 130.00, por encima de 95.80
    morning('p2', 'A', '2026-10-14', 10), // 65.00 + 30.80 de complemento
    morning('p3', 'A', MONDAY, 20), // solo el primer día en A
    morning('p3', 'B', '2026-10-13', 20),
    morning('p4', 'A', SUNDAY, 2), // solo el último día: 13.00 + 82.80
];
const range = { start_date: MONDAY, end_date: SUNDAY };

beforeAll(() => { vi.spyOn(console, 'info').mockImplementation(() => undefined); });
afterAll(() => { vi.restoreAllMocks(); });

describe('payroll summary', () => {
    it('adds up the whole company', async () => {
        const r = await computePayroll(world(WEEK), range);
        expect(r.summary).toEqual({
            total_buckets: 72, total_hours: 20, total_piece_rate_earnings: 468, total_top_up: 113.6,
            total_earnings: 581.6, total_alternative_holidays_owed: 0, total_estimated_days: 0,
        });
        expect(r.compliance).toEqual({ workers_below_minimum: 2, workers_total: 4, compliance_rate: 50 });
        expect(r.picker_breakdown.map(p => [p.picker_id, p.is_below_minimum, p.hourly_rate])).toEqual([
            ['p3', false, 32.5], ['p1', false, 32.5], ['p2', true, 16.25], ['p4', true, 3.25],
        ]);
    });

    it('one orchard: who worked there on any day of the week, first and last included, with only that part', async () => {
        const a = await computePayroll(world(WEEK), { ...range, orchard_id: 'A' });
        expect(a.picker_breakdown.map(p => [p.picker_id, p.buckets, p.hours_worked, p.total_earnings]).sort()).toEqual([
            ['p1', 20, 4, 130], ['p2', 10, 4, 95.8], ['p3', 20, 4, 130], ['p4', 2, 4, 95.8],
        ]);
        const b = await computePayroll(world(WEEK), { ...range, orchard_id: 'B' });
        expect(b.picker_breakdown.map(p => [p.picker_id, p.buckets, p.total_earnings])).toEqual([['p3', 20, 130]]);
        expect(b.compliance).toEqual({ workers_below_minimum: 0, workers_total: 1, compliance_rate: 100 });
        // Las dos partes son la empresa entera, sin un céntimo de más
        expect(a.summary.total_earnings + b.summary.total_earnings).toBeCloseTo(581.6, 2);
    });

    // Lunes 26-10-2026, Día del Trabajo
    const HOLIDAY = '2026-10-26';
    const holidayWeek = { start_date: HOLIDAY, end_date: '2026-11-01' };
    const hours = (r: Awaited<ReturnType<typeof computePayroll>>) =>
        r.picker_breakdown.map(p => [p.picker_id, p.hours_ordinary, p.hours_holiday, p.alternative_holidays_owed]).sort();

    it('a public holiday: its hours apart from the ordinary ones, and one day owed to who worked it', async () => {
        const days = [
            morning('p1', 'A', HOLIDAY, 20), morning('p1', 'B', '2026-10-27', 5), morning('p1', 'B', '2026-10-28', 5),
            morning('p2', 'A', '2026-10-27', 20),
        ];
        const all = await computePayroll(world(days), holidayWeek);
        expect(hours(all)).toEqual([['p1', 8, 4, 1], ['p2', 4, 0, 0]]);
        expect(all.summary.total_alternative_holidays_owed).toBe(1);
        // El festivo es del huerto donde se trabajó
        expect(hours(await computePayroll(world(days), { ...holidayWeek, orchard_id: 'A' }))).toEqual([['p1', 0, 4, 1], ['p2', 4, 0, 0]]);
        expect(hours(await computePayroll(world(days), { ...holidayWeek, orchard_id: 'B' }))).toEqual([['p1', 8, 0, 0]]);
    });

    it('one orchard: buckets picked there without a check-in there count; those of the day after the week do not', async () => {
        const days = [morning('p1', 'A', '2026-10-14', 20), morning('p2', 'A', '2026-10-14', 4), morning('p3', 'B', '2026-10-19', 9)];
        days[1].buckets.forEach(b => { b.orchard_id = 'B'; });
        const b = await computePayroll(world(days), { ...range, orchard_id: 'B' });
        expect(b.picker_breakdown.map(p => [p.picker_id, p.buckets, p.piece_rate_earnings])).toEqual([['p2', 4, 26]]);
        expect(b.compliance.workers_total).toBe(1);
        const a = await computePayroll(world(days), { ...range, orchard_id: 'A' });
        const all = await computePayroll(world(days), range);
        expect(a.summary.total_earnings + b.summary.total_earnings).toBeCloseTo(all.summary.total_earnings, 2);
    });

    // flex-9: quien cobra por horas (team leader, runner) salía siempre como «por debajo del mínimo»
    it('team leaders and runners are paid by the hour: marked so, not counted below the minimum, and paid the same to the cent', async () => {
        const days = [
            morning('p1', 'A', '2026-10-14', 0), // team leader
            morning('p2', 'A', '2026-10-14', 0), morning('p2', 'B', '2026-10-15', 3), // runner, un día con cubetas suyas
            morning('p3', 'A', '2026-10-14', 0), // recoge y no tiene cubetas: justo lo que hay que mirar
            morning('p4', 'A', '2026-10-14', 20),
        ];
        const roles = { p1: 'team_leader', p2: 'bucket_runner' };
        const before = await computePayroll(world(days), range);
        const r = await computePayroll(world(days, 23.95, roles), range);
        expect(r.picker_breakdown.map(p => [p.picker_id, p.hourly, p.is_below_minimum]).sort()).toEqual([
            ['p1', true, true], ['p2', true, true], ['p3', false, true], ['p4', false, false],
        ]);
        expect(r.compliance).toEqual({ workers_below_minimum: 1, workers_total: 4, compliance_rate: 75 });
        // El dinero, igual que antes: solo cambia la marca
        expect(r.summary).toEqual(before.summary);
        expect(r.picker_breakdown).toEqual(before.picker_breakdown.map(p => ({ ...p, hourly: p.picker_id in roles })));

        const a = await computePayroll(world(days, 23.95, roles), { ...range, orchard_id: 'A' });
        expect(a.compliance.workers_below_minimum).toBe(1);
        // La foto de una semana cerrada, vista desde un huerto
        expect(payrollForOrchard(r, 'A').compliance).toEqual(a.compliance);
        // Las cerradas antes de este cambio no llevan la marca: se cuentan como entonces
        const old = { ...r, picker_breakdown: r.picker_breakdown.map(({ hourly: _hourly, ...p }) => p) };
        expect(payrollForOrchard(old, 'A').compliance.workers_below_minimum).toBe(3);
    });

    it('nobody worked: zeros and nobody below the minimum', async () => {
        const r = await computePayroll(world([]), range);
        expect(r.picker_breakdown).toEqual([]);
        expect(Object.values(r.summary)).toEqual([0, 0, 0, 0, 0, 0, 0]);
        expect(r.compliance).toEqual({ workers_below_minimum: 0, workers_total: 0, compliance_rate: 100 });
    });

    it('a company minimum below the legal one is written down, and the legal one is paid', async () => {
        const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const r = await computePayroll(world([morning('p1', 'A', MONDAY, 1)], 20), { ...range, orchard_id: 'A' });
        expect(r.settings).toMatchObject({ stored_min_wage: 20, min_wage_rate: 23.95 });
        expect(r.summary.total_earnings).toBe(95.8);
        expect(warned.mock.calls.flat().join(' ')).toContain('min_wage_rate=20 < legal floor');
        warned.mockClear();
        await computePayroll(world([morning('p1', 'A', MONDAY, 1)]), { ...range, orchard_id: 'A' });
        expect(warned).not.toHaveBeenCalled();
    });
});
