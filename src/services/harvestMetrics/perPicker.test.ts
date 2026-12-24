/**
 * perPicker — pure metric computation desde scan data.
 */
import { describe, it, expect } from 'vitest';
import { computePerPicker } from './perPicker';
import type { Picker, BucketRecord, HarvestSettings } from '@/types';

// Turno desde las 07:00: los escaneos de prueba cuentan minutos desde esa hora
const settings: Pick<HarvestSettings, 'piece_rate' | 'min_wage_rate' | 'shift_start_time'> = {
    piece_rate: 6.5,
    min_wage_rate: 23.95,
    shift_start_time: '07:00',
};

function picker(overrides: Partial<Picker> = {}): Picker {
    return {
        id: overrides.id ?? 'uuid-1',
        picker_id: overrides.picker_id ?? 'P001',
        name: overrides.name ?? 'Alice',
        role: overrides.role ?? 'picker',
        team_leader_id: overrides.team_leader_id ?? 'tl1',
    } as Picker;
}

function scan(pickerId: string, minutesFromStart: number): BucketRecord {
    const base = new Date('2026-04-18T07:00:00+12:00').getTime();
    return {
        id: `scan-${pickerId}-${minutesFromStart}`,
        picker_id: pickerId,
        scanned_at: new Date(base + minutesFromStart * 60_000).toISOString(),
        bin_id: 'b1',
    } as BucketRecord;
}

describe('computePerPicker', () => {
    const now = new Date('2026-04-18T15:00:00+12:00');

    it('excluye pickers sin scans', () => {
        const crew = [picker({ id: 'u1', name: 'Alice' })];
        const result = computePerPicker(crew, [], settings, now);
        expect(result).toEqual([]);
    });

    it('excluye pickers cuyo role !== "picker"', () => {
        const crew = [
            picker({ id: 'u1', role: 'team_leader' as Picker['role'] }),
            picker({ id: 'u2', role: 'runner' as Picker['role'] }),
        ];
        const records = [scan('u1', 60), scan('u2', 60)];
        expect(computePerPicker(crew, records, settings, now)).toEqual([]);
    });

    it('cuenta bins por picker_id UUID', () => {
        const crew = [picker({ id: 'u1', name: 'Alice' })];
        const records = [scan('u1', 30), scan('u1', 60), scan('u1', 90)];
        const result = computePerPicker(crew, records, settings, now);
        expect(result).toHaveLength(1);
        expect(result[0].bins).toBe(3);
        expect(result[0].pickerName).toBe('Alice');
    });

    it('fallback a picker_id corto cuando el scan no usa UUID', () => {
        const crew = [picker({ id: 'u1', picker_id: 'P001' })];
        const records = [scan('P001', 30), scan('P001', 60)];
        const result = computePerPicker(crew, records, settings, now);
        expect(result[0].bins).toBe(2);
    });

    it('ignora records sin picker_id', () => {
        const crew = [picker({ id: 'u1' })];
        const records = [scan('u1', 10), { ...scan('u1', 20), picker_id: undefined as unknown as string }];
        const result = computePerPicker(crew, records, settings, now);
        expect(result[0].bins).toBe(1);
    });

    it('pieceRateEarnings = bins * piece_rate', () => {
        const crew = [picker({ id: 'u1' })];
        const records = [scan('u1', 10), scan('u1', 20), scan('u1', 30), scan('u1', 40)];
        const result = computePerPicker(crew, records, settings, now);
        expect(result[0].pieceRateEarnings).toBeCloseTo(4 * 6.5);
    });

    it('top-up = 0 cuando pieceRate supera minWage * horas', () => {
        const crew = [picker({ id: 'u1' })];
        // 100 bins * 6.5 = 650 > 8h * 23.95 = 191.6
        const records = Array.from({ length: 100 }, (_, i) => scan('u1', 1 + i));
        const result = computePerPicker(crew, records, settings, now);
        expect(result[0].topUp).toBe(0);
        expect(result[0].earned).toBeCloseTo(100 * 6.5);
    });

    it('top-up > 0 cuando pieceRate NO cubre minWage', () => {
        const crew = [picker({ id: 'u1' })];
        // 2 bins = 13; 8h * 23.95 = 191.6; top-up = 178.6
        const records = [scan('u1', 10), scan('u1', 400)];
        const result = computePerPicker(crew, records, settings, now);
        expect(result[0].topUp).toBeGreaterThan(0);
    });

    it('costPerBin = earned / bins', () => {
        const crew = [picker({ id: 'u1' })];
        const records = [scan('u1', 10), scan('u1', 20)];
        const result = computePerPicker(crew, records, settings, now);
        expect(result[0].costPerBin).toBeCloseTo(result[0].earned / 2);
    });

    it('preserva teamLeaderId del picker', () => {
        const crew = [picker({ id: 'u1', team_leader_id: 'tl-xyz' })];
        const records = [scan('u1', 10)];
        const result = computePerPicker(crew, records, settings, now);
        expect(result[0].teamLeaderId).toBe('tl-xyz');
    });

    it('sin precio leído usa el de reserva, y sin mínimo el legal del día', () => {
        const [m] = computePerPicker([picker({ id: 'u1' })], [scan('u1', 10)], { shift_start_time: '07:00' } as never, now);
        expect(m.pieceRateEarnings).toBe(6.5);
        expect(m.minWage).toBe(23.95); // el legal desde el 1 de abril de 2026
    });

    it('un precio de 0 $ (huerto que paga por horas) es 0, como en la nómina, no el de reserva', () => {
        const crew = [{ ...picker({ id: 'u1' }), check_in: '2026-04-18T07:00:00+12:00', check_out: '2026-04-18T11:00:00+12:00' } as Picker];
        const [m] = computePerPicker(crew, [scan('u1', 10), scan('u1', 20)], { ...settings, piece_rate: 0 }, now);
        expect(m.pieceRateEarnings).toBe(0);
        expect(m.topUp).toBe(95.8); // 4 h × 23.95
        expect(m.earned).toBe(95.8);
        expect(m.costPerBin).toBe(47.9);
    });

    it('sin cubetas el coste por cubeta es 0, no infinito', () => {
        const crew = [{ ...picker({ id: 'u1' }), check_in: '2026-04-18T07:00:00+12:00', check_out: '2026-04-18T11:00:00+12:00' } as Picker];
        const [m] = computePerPicker(crew, [], settings, now);
        expect(m.costPerBin).toBe(0);
        expect(m.pieceRateEarnings).toBe(0);
        expect(m.holidayPremium).toBe(0);
    });

    it('los escaneos de ayer no son la paga de hoy', () => {
        const [m] = computePerPicker([picker({ id: 'u1' })], [scan('u1', 10), scan('u1', 10 - 24 * 60)], settings, now);
        expect(m.pieceRateEarnings).toBe(6.5);
    });
});

describe('computePerPicker — horas desde el fichaje del team leader', () => {
    const now = new Date('2026-04-18T18:00:00+12:00');
    const withShift = (extra: Partial<Picker>): Picker =>
        ({ ...picker(), ...extra }) as Picker;

    it('usa entrada/salida del fichaje, no los escaneos, y descuenta el descanso anotado', () => {
        const crew = [withShift({
            check_in: '2026-04-18T07:00:00+12:00',
            check_out: '2026-04-18T17:00:00+12:00',
            break_start: '2026-04-18T12:00:00+12:00',
        })];
        const records = [scan('uuid-1', 60), scan('uuid-1', 120)]; // escaneos de 08:00 a 09:00
        const [m] = computePerPicker(crew, records, settings, now);
        expect(m.hoursSource).toBe('timesheet');
        expect(m.hoursWorked).toBe(9.5);
        // 2 cubetas × 6.50 = 13; 9.5 h × 23.95 = 227.53 → complemento 214.53
        expect(m.topUp).toBe(214.53);
    });

    it('sin descanso anotado no descuenta nada (decisión del dueño 2026-10-14)', () => {
        const crew = [withShift({ check_in: '2026-04-18T07:00:00+12:00', check_out: '2026-04-18T17:00:00+12:00' })];
        const [m] = computePerPicker(crew, [], settings, now);
        expect(m.hoursWorked).toBe(10);
        expect(m.topUp).toBe(239.5);
    });

    it('quien fichó y aún no tiene cubetas aparece igualmente (cobra el mínimo)', () => {
        const crew = [withShift({ check_in: '2026-04-18T07:00:00+12:00', check_out: '2026-04-18T11:00:00+12:00' })];
        const [m] = computePerPicker(crew, [], settings, now);
        expect(m.bins).toBe(0);
        expect(m.hoursWorked).toBe(4);
        expect(m.topUp).toBe(95.8);
    });

    it('no cuenta cubetas rechazadas por QC ni borradas', () => {
        const ok = scan('uuid-1', 10);
        const rejected = { ...scan('uuid-1', 20), quality_grade: 'reject' } as BucketRecord;
        const deleted = { ...scan('uuid-1', 30), deleted_at: '2026-04-18T09:00:00+12:00' } as BucketRecord;
        const [m] = computePerPicker([picker()], [ok, rejected, deleted], settings, now);
        expect(m.bins).toBe(1);
    });
});

describe('computePerPicker — tramos y variedades', () => {
    it('suma dos tramos del día con un solo descanso y paga cada variedad a su precio', () => {
        const now = new Date('2026-10-12T18:00:00+13:00');
        const crew = [{
            id: 'p1', picker_id: 'P1', name: 'Ana', role: 'picker', status: 'active',
            shifts: [
                { check_in: '2026-10-12T07:00:00+13:00', check_out: '2026-10-12T11:00:00+13:00' },
                { check_in: '2026-10-12T12:00:00+13:00', check_out: '2026-10-12T16:00:00+13:00', break_start: '2026-10-12T14:00:00+13:00' },
            ],
        }] as unknown as Parameters<typeof computePerPicker>[0];
        const bucket = (variety: string) => ({ id: variety + Math.random(), picker_id: 'p1', bin_id: 'b', timestamp: '', scanned_at: '2026-10-12T09:00:00+13:00', variety, orchard_id: 'A' });
        const buckets = [...Array.from({ length: 10 }, () => bucket('Royal Gala')), ...Array.from({ length: 10 }, () => bucket('Braeburn'))];
        const [m] = computePerPicker(crew, buckets, {
            piece_rate: 6.5, min_wage_rate: 23.95, shift_start_time: undefined,
            piece_rates: [{ orchardId: 'A', variety: 'Braeburn', effectiveDate: '2026-10-01', pieceRate: 8 }],
        }, now);
        expect(m.hoursWorked).toBe(7.5);
        expect(m.pieceRateEarnings).toBe(145); // 10 × 6.5 + 10 × 8
        expect(m.hoursSource).toBe('timesheet');
    });

    it('usa el precio de HOY: el de una variedad fijado mañana todavía no cuenta', () => {
        const now = new Date('2026-10-12T18:00:00+13:00');
        const crew = [{ id: 'p1', picker_id: 'P1', name: 'Ana', role: 'picker', status: 'active' }] as unknown as Parameters<typeof computePerPicker>[0];
        const bucket = (variety: string, orchard_id?: string) => ({ id: variety + Math.random(), picker_id: 'p1', bin_id: 'b', timestamp: '', scanned_at: '2026-10-12T09:00:00+13:00', variety, orchard_id });
        const [m] = computePerPicker(crew, [bucket('Braeburn', 'A'), bucket('Braeburn'), bucket('Fuji', 'A')], {
            piece_rate: 7, min_wage_rate: 23.95, shift_start_time: undefined,
            piece_rates: [
                { orchardId: 'A', variety: null, effectiveDate: '2026-10-12', pieceRate: 7 },
                { orchardId: 'A', variety: 'Braeburn', effectiveDate: '2026-10-10', pieceRate: 8 },
                { orchardId: 'A', variety: 'Braeburn', effectiveDate: '2026-10-13', pieceRate: 9 },
            ],
        }, now);
        // 2 Braeburn a 8 (también la cubeta aún sin huerto: la del huerto cargado) + 1 Fuji al general 7
        expect(m.pieceRateEarnings).toBe(23);
    });
});
