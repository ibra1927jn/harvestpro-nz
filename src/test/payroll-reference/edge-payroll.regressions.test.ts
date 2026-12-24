/**
 * calculate-payroll (computePayroll) con un Supabase en memoria: fallos
 * encontrados por la prueba diferencial, con cifras hechas a mano.
 */
import { describe, it, expect, vi } from 'vitest';
import { computePayroll } from '../../../supabase/functions/_shared/payroll-calc.ts';
import { fakeSupabase, fakeSupabaseError } from './fakeSupabase';

const nz = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+13:00`).toISOString();

function tables(extra: { attendance: object[]; buckets: object[]; contracts?: object[]; pieceRates?: object[] }) {
    return {
        harvest_settings: [{ orchard_id: 'o1', piece_rate: 6.5, min_wage_rate: 23.95 }],
        piece_rates: (extra.pieceRates ?? []).map((r, i) => ({ id: `pr-${i}`, variety: null, orchard_id: 'o1', ...r })),
        daily_attendance: extra.attendance.map((a, i) => ({ id: i, deleted_at: null, break_start: null, break_minutes: null, orchard_id: 'o1', ...a })),
        bucket_records: extra.buckets.map((b, i) => ({ id: i, deleted_at: null, quality_grade: 'A', variety: null, orchard_id: 'o1', ...b })),
        contracts: extra.contracts ?? [],
        pickers: [{ id: 'p1', name: 'Ana' }],
    };
}

describe('computePayroll — turnos que cruzan la medianoche en el borde de la semana', () => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined);

    it('domingo 20:00 → lunes 02:00: las cubetas de después de medianoche son del domingo (antes se perdían de la semana)', async () => {
        // Semana 2026-10-12 (lun) → 2026-10-18 (dom). 10 cubetas a las 21:00 y 10 a la 01:00 del lunes.
        const buckets = [
            ...Array.from({ length: 10 }, () => ({ picker_id: 'p1', scanned_at: nz('2026-10-18', '21:00') })),
            ...Array.from({ length: 10 }, () => ({ picker_id: 'p1', scanned_at: nz('2026-10-19', '01:00') })),
        ];
        const attendance = [{ picker_id: 'p1', date: '2026-10-18', check_in: nz('2026-10-18', '20:00'), check_out: nz('2026-10-19', '02:00'), break_start: nz('2026-10-18', '23:00') }];
        const db = fakeSupabase(tables({ attendance, buckets }));
        const week = await computePayroll(db, { start_date: '2026-10-12', end_date: '2026-10-18' });
        const [p] = week.picker_breakdown;
        // 6 h − 30 min anotados = 5.5 h; 20 × 6.50 = 130.00; mínimo 131.725 → complemento 1.73
        expect([p.buckets, p.hours_worked, p.piece_rate_earnings, p.top_up_required, p.total_earnings]).toEqual([20, 5.5, 130, 1.73, 131.73]);

        // La semana siguiente no vuelve a pagar esas cubetas ni inventa horas el lunes
        const next = await computePayroll(db, { start_date: '2026-10-19', end_date: '2026-10-25' });
        expect(next.picker_breakdown).toEqual([]);
    });
});

describe('computePayroll — tarifa de contrato', () => {
    const attendance = [{ picker_id: 'p1', date: '2026-10-14', check_in: nz('2026-10-14', '08:00'), check_out: nz('2026-10-14', '12:00') }];
    const contract = { employee_id: 'p1', hourly_rate: 30, start_date: '2026-01-01', end_date: null, status: 'active' };

    it('un contrato activo a 30 $/h sube el mínimo de esa persona (4 h × 30 = 120)', async () => {
        const r = await computePayroll(fakeSupabase(tables({ attendance, buckets: [], contracts: [{ ...contract, deleted_at: null }] })), { start_date: '2026-10-12', end_date: '2026-10-18' });
        expect(r.picker_breakdown[0].total_earnings).toBe(120);
    });

    it('un contrato BORRADO (deleted_at) ya no cuenta: 4 h × 23.95 = 95.80 (antes 120)', async () => {
        const r = await computePayroll(fakeSupabase(tables({ attendance, buckets: [], contracts: [{ ...contract, deleted_at: '2026-10-01T00:00:00Z' }] })), { start_date: '2026-10-12', end_date: '2026-10-18' });
        expect(r.picker_breakdown[0].total_earnings).toBe(95.8);
    });
});

// money-1: la tarifa del contrato es de los días que cubre, no de todo el rango
describe('computePayroll — tarifa de contrato por día', () => {
    // Lun 7 → vie 11 de septiembre de 2026 (NZST, +12), 8 h al día sin cubetas
    const at = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+12:00`).toISOString();
    const DAYS = ['2026-09-07', '2026-09-08', '2026-09-09', '2026-09-10', '2026-09-11'];
    const attendance = DAYS.map(date => ({ picker_id: 'p1', date, check_in: at(date, '08:00'), check_out: at(date, '16:00') }));
    const base = { id: 'k1', employee_id: 'p1', hourly_rate: 30, start_date: '2026-01-01', end_date: null as string | null, status: 'active', deleted_at: null, updated_at: '2026-01-01T00:00:00Z', hourly_rate_history: null as { rate: number; until: string }[] | null };
    const pay = async (...contracts: Array<Partial<typeof base>>) => {
        const db = fakeSupabase(tables({ attendance, buckets: [], contracts: contracts.map((c, i) => ({ ...base, id: `k${i}`, ...c })) }));
        const r = await computePayroll(db, { start_date: '2026-09-07', end_date: '2026-09-13' });
        const [p] = r.picker_breakdown;
        return { total: p.total_earnings, minimum: p.minimum_required, perDay: p.days.map(d => d.total) };
    };
    const MIN = 191.6; // 8 h × 23.95
    const K = 240; // 8 h × 30

    it('contrato activo toda la semana: 5 × 240', async () => {
        expect(await pay({})).toEqual({ total: 1200, minimum: 1200, perDay: [K, K, K, K, K] });
    });

    it('terminado el viernes con fecha de fin: la semana trabajada sigue a 30 $/h (antes 958)', async () => {
        expect((await pay({ status: 'terminated', end_date: '2026-09-11', updated_at: at('2026-09-11', '16:30') })).perDay).toEqual([K, K, K, K, K]);
    });

    it('terminado antes de este cambio, sin fecha de fin: vale hasta el día NZ de updated_at', async () => {
        // Jueves 10 a las 09:00 NZ = miércoles 9 a las 21:00 UTC
        expect((await pay({ status: 'terminated', updated_at: at('2026-09-10', '09:00') })).perDay).toEqual([K, K, K, K, MIN]);
    });

    it('de temporada con fin pactado más tarde: no paga después del día en que se terminó', async () => {
        const seasonal = { status: 'terminated', end_date: '2027-04-30' };
        // Terminado el miércoles 9 (o un mes antes): el fin pactado ya no cuenta
        expect((await pay({ ...seasonal, updated_at: at('2026-09-09', '10:00') })).perDay).toEqual([K, K, K, MIN, MIN]);
        expect((await pay({ ...seasonal, updated_at: at('2026-08-09', '10:00') })).perDay).toEqual([MIN, MIN, MIN, MIN, MIN]);
        // Con el fin ya pasado, un cambio posterior en la fila no lo alarga
        expect((await pay({ status: 'terminated', end_date: '2026-09-08', updated_at: at('2026-09-11', '10:00') })).perDay).toEqual([K, K, MIN, MIN, MIN]);
    });

    it('empieza el jueves: lun–mié al mínimo (1054.80, antes 1200)', async () => {
        const r = await pay({ start_date: '2026-09-10' });
        expect(r).toEqual({ total: 1054.8, minimum: 1054.8, perDay: [MIN, MIN, MIN, K, K] });
    });

    it('acabó el lunes: mar–vie al mínimo (1006.40, antes 1200)', async () => {
        expect(await pay({ end_date: '2026-09-07' })).toEqual({ total: 1006.4, minimum: 1006.4, perDay: [K, MIN, MIN, MIN, MIN] });
    });

    it('tarifa bajada de 30 a 26 el miércoles: lo trabajado hasta ese día sigue a 30 (antes toda la semana a 26)', async () => {
        const lowered = { hourly_rate: 26, hourly_rate_history: [{ rate: 30, until: '2026-09-09' }] };
        expect((await pay(lowered)).perDay).toEqual([K, K, K, 208, 208]);
    });

    it('tarifa subida el miércoles: vale toda la semana, puede ser la corrección de una escrita de menos', async () => {
        expect((await pay({ hourly_rate_history: [{ rate: 23.95, until: '2026-09-09' }] })).perDay).toEqual([K, K, K, K, K]);
    });

    it('un contrato nuevo manda sobre el terminado desde el día en que empieza', async () => {
        const old = { status: 'terminated', end_date: '2027-04-30', updated_at: at('2026-09-09', '10:00') };
        expect((await pay(old, { hourly_rate: 26, start_date: '2026-09-10' })).perDay).toEqual([K, K, K, 208, 208]);
    });

    it('un borrador no paga; uno caducado paga los días que cubrió', async () => {
        expect((await pay({ status: 'draft' })).total).toBe(958);
        expect((await pay({ status: 'expired', end_date: '2026-09-08' })).perDay).toEqual([K, K, MIN, MIN, MIN]);
    });

    it('si no se pueden leer los contratos, falla: no paga a todos el mínimo sin avisar', async () => {
        const db = fakeSupabase(tables({ attendance, buckets: [], contracts: [base] }));
        const run = (message: string, code?: string) => computePayroll(
            { ...db, from: (t: string) => t === 'contracts' ? fakeSupabaseError(message, code) : db.from(t) },
            { start_date: '2026-09-07', end_date: '2026-09-13' },
        );
        await expect(run('permission denied', '42501')).rejects.toThrow(/Contracts: permission denied/);
        // Fallo del servidor, no un rechazo: se puede volver a intentar (503)
        await expect(run('canceling statement due to statement timeout', '57014')).rejects.toMatchObject({ status: 503 });
    });

    it('más de 1000 contratos (PostgREST corta en 1000): cuenta el que está en la segunda página', async () => {
        const others = Array.from({ length: 1000 }, (_, i) => ({ employee_id: `x${i}`, status: 'terminated', end_date: '2025-12-31' }));
        const db = fakeSupabase(tables({ attendance, buckets: [], contracts: [...others, {}].map((c, i) => ({ ...base, id: `k${i}`, ...c })) }), { maxRows: 1000 });
        const r = await computePayroll(db, { start_date: '2026-09-07', end_date: '2026-09-13' });
        expect(r.picker_breakdown[0].total_earnings).toBe(1200);
    });
});

describe('computePayroll — casos del borde de la semana y festivos', () => {
    it('cubeta del lunes 00:10 cubierta por el turno del lunes (y por el del domingo, solapado): es del lunes, fuera de la semana', async () => {
        const attendance = [
            { picker_id: 'p1', date: '2026-10-18', check_in: nz('2026-10-18', '22:00'), check_out: nz('2026-10-19', '00:15') },
            { picker_id: 'p1', date: '2026-10-19', check_in: nz('2026-10-19', '00:05'), check_out: nz('2026-10-19', '00:30') },
        ];
        const buckets = [{ picker_id: 'p1', scanned_at: nz('2026-10-19', '00:10') }];
        const r = await computePayroll(fakeSupabase(tables({ attendance, buckets })), { start_date: '2026-10-12', end_date: '2026-10-18' });
        expect(r.picker_breakdown[0].buckets).toBe(0);
    });

    it('turno sin cerrar en festivo y sin cubetas (0 h, revisar): no genera día alternativo', async () => {
        // 26-oct-2026 = Labour Day
        const attendance = [{ picker_id: 'p1', date: '2026-10-26', check_in: nz('2026-10-26', '08:00'), check_out: null }];
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-11-03T00:00:00Z'));
        const r = await computePayroll(fakeSupabase(tables({ attendance, buckets: [] })), { start_date: '2026-10-26', end_date: '2026-11-01' })
            .finally(() => vi.useRealTimers());
        expect(r.picker_breakdown[0].estimated_days).toBe(1);
        expect(r.picker_breakdown[0].alternative_holidays_owed).toBe(0);
        expect(r.summary.total_alternative_holidays_owed).toBe(0);
    });
});

// Auditoría 23-10 (A4): subir el precio el miércoles recalculaba toda la semana ($19.403 → $22.474)
describe('computePayroll — precio por cubeta por día, huerto y variedad', () => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const day = (d: string, n: number, variety: string | null = null) =>
        Array.from({ length: n }, () => ({ picker_id: 'p1', scanned_at: nz(d, '10:00'), variety }));
    // Lunes 6.50 (desde antes de la semana), miércoles 7.25; Braeburn 8.10 desde el jueves
    const pieceRates = [
        { effective_date: '2026-09-01', piece_rate: 6.5 },
        { effective_date: '2026-10-14', piece_rate: 7.25 },
        { variety: 'Braeburn', effective_date: '2026-10-15', piece_rate: 8.1 },
    ];

    it('un cambio a mitad de semana no reescribe los días anteriores', async () => {
        const buckets = [...day('2026-10-12', 20), ...day('2026-10-13', 20), ...day('2026-10-14', 20), ...day('2026-10-15', 10, 'Braeburn'), ...day('2026-10-15', 10, 'Fuji')];
        const r = await computePayroll(fakeSupabase(tables({ attendance: [], buckets, pieceRates })), { start_date: '2026-10-12', end_date: '2026-10-18' });
        const pay = Object.fromEntries(r.picker_breakdown[0].days.map(d => [d.date, d.pieceEarnings]));
        expect(pay).toMatchObject({ '2026-10-12': 130, '2026-10-13': 130, '2026-10-14': 145, '2026-10-15': 153.5 }); // 10 × 8.10 + 10 × 7.25
        expect(r.picker_breakdown[0].piece_rate_earnings).toBe(558.5);
    });

    it('el precio de antes del rango viene de piece_rates_as_of (el último fijado antes del lunes)', async () => {
        const r = await computePayroll(fakeSupabase(tables({ attendance: [], buckets: day('2026-10-19', 10), pieceRates })), { start_date: '2026-10-19', end_date: '2026-10-25' });
        expect(r.picker_breakdown[0].piece_rate_earnings).toBe(72.5); // 10 × 7.25
    });

    it('sin precios por día: harvest_settings.piece_rate', async () => {
        const r = await computePayroll(fakeSupabase(tables({ attendance: [], buckets: day('2026-10-19', 10) })), { start_date: '2026-10-19', end_date: '2026-10-25' });
        expect(r.picker_breakdown[0].piece_rate_earnings).toBe(65);
    });
});

// calendar-5: el mínimo de la empresa de cada día, no el de hoy
describe('computePayroll — mínimo por hora de la empresa por día', () => {
    // Lun 29 de marzo → vie 2 de abril de 2027 (NZDT, +13), 8 h al día sin cubetas
    const DAYS = ['2027-03-29', '2027-03-30', '2027-03-31', '2027-04-01', '2027-04-02'];
    const attendance = DAYS.map(date => ({ picker_id: 'p1', date, check_in: nz(date, '08:00'), check_out: nz(date, '16:00') }));
    const perDay = async (min_wage_rate: number, min_wage_history: { rate: number; until: string }[] | null) => {
        const db = fakeSupabase({ ...tables({ attendance, buckets: [] }), harvest_settings: [{ orchard_id: 'o1', piece_rate: 6.5, min_wage_rate, min_wage_history }] });
        const r = await computePayroll(db, { start_date: '2027-03-29', end_date: '2027-04-04' });
        // El lunes 29 es festivo (Lunes de Pascua): fuera de la comparación
        return r.picker_breakdown[0].days.slice(1).map(d => d.total);
    };

    it('subido a 24.50 el 1 de abril: marzo sigue a 23.95 (antes 196 también el martes 30)', async () => {
        expect(await perDay(24.5, [{ rate: 23.95, until: '2027-04-01' }])).toEqual([191.6, 191.6, 196, 196]);
    });

    it('subido tarde, el 2 de abril: el jueves 1 también cobra el nuevo', async () => {
        expect(await perDay(24.5, [{ rate: 23.95, until: '2027-04-02' }])).toEqual([191.6, 191.6, 196, 196]);
    });

    it('bajado el 1 de abril: lo trabajado hasta ese día conserva el que había', async () => {
        expect(await perDay(24.5, [{ rate: 26, until: '2027-04-01' }])).toEqual([208, 208, 208, 196]);
    });

    it('sin cambios: el de siempre', async () => {
        expect(await perDay(24.5, null)).toEqual([196, 196, 196, 196]);
    });
});

// undo-1: quien tiene cubetas y ningún turno impide cerrar la semana y no salía en ninguna lista
describe('computePayroll — días con cubetas y sin turno (noShift)', () => {
    const range = { start_date: '2026-10-12', end_date: '2026-10-18' };
    const buckets = [9, 10, 11].map(h => ({ picker_id: 'p1', orchard_id: 'o1', scanned_at: nz('2026-10-14', `${String(h).padStart(2, '0')}:00`) }));
    const dayOf = async (attendance: object[], orchard_id?: string) => {
        const r = await computePayroll(fakeSupabase(tables({ attendance, buckets })), { ...range, orchard_id });
        return r.picker_breakdown[0].days[0];
    };

    it('sin ningún turno ese día: marcado, también en la vista del huerto', async () => {
        expect(await dayOf([])).toMatchObject({ estimated: true, noShift: true, segments: [], hours: 2 });
        expect(await dayOf([], 'o1')).toMatchObject({ estimated: true, noShift: true });
    });

    it('turno abierto en OTRO huerto: el manager de este no lo ve, pero no le falta turno', async () => {
        const elsewhere = [{ picker_id: 'p1', orchard_id: 'o2', date: '2026-10-14', check_in: nz('2026-10-14', '08:00'), check_out: null }];
        const here = await dayOf(elsewhere, 'o1');
        expect(here.segments).toEqual([]);
        expect(here.estimated).toBe(true);
        expect(here.noShift).toBeUndefined();
    });
});
