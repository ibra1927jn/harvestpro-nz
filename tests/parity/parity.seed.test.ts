/**
 * parity.seed.test.ts
 * El informe semanal y el panel del manager dan lo mismo para el mismo día:
 * buildWeekBreakdown (el cálculo del informe cuando no responde el servidor de nómina)
 * frente a computePerPicker + computeKPIs (las cifras del panel).
 *
 * Las horas llevan el desfase de NZ («+12:00»): la mañana del día 14 en NZ es
 * todavía el día 13 en UTC, y tiene que contar como día 14 en los dos sitios.
 */
import { describe, it, expect } from 'vitest';
import { buildWeekBreakdown, summarizeBreakdown } from '@/hooks/useWeeklyReport';
import { computePerPicker } from '@/services/harvestMetrics/perPicker';
import { computeKPIs } from '@/services/harvestMetrics/kpis';
import type { ContractRate } from '@/services/harvestMetrics/pay';
import type { BucketRecord, Picker } from '@/types';

const TEST_DATE = '2026-04-14';
const SETTINGS = { piece_rate: 6.5, min_wage_rate: 23.95, shift_start_time: '07:00' };
const nz = (hhmm: string) => `${TEST_DATE}T${hhmm}:00+12:00`;
/** Ya han acabado todos los turnos */
const NOW = new Date(nz('17:30'));

/** Una llega al mínimo con sus cubetas, otra no, y otra tiene en su contrato una tarifa mejor */
const PEOPLE = [
    { id: 'p1', name: 'TEST Ana', check_in: nz('07:00'), check_out: nz('17:00'), break_start: nz('12:00'), buckets: 60 },
    { id: 'p2', name: 'TEST Bea', check_in: nz('07:00'), check_out: nz('17:00'), break_start: nz('12:00'), buckets: 28 },
    { id: 'p3', name: 'TEST Cruz', check_in: nz('08:30'), check_out: nz('15:15'), break_start: null, buckets: 11 },
];
const CONTRACTS: ReadonlyMap<string, ContractRate[]> = new Map([
    ['p3', [{ hourly_rate: 29.4, start_date: '2026-01-01', end_date: null, status: 'active' }]],
]);

const SCANS = PEOPLE.flatMap(p => [
    ...Array.from({ length: p.buckets }, (_, i) => ({
        id: `${p.id}-${i}`, picker_id: p.id, orchard_id: 'o1',
        scanned_at: nz(`${String(9 + (i % 6)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}`),
    })),
    { id: `${p.id}-reject`, picker_id: p.id, orchard_id: 'o1', scanned_at: nz('10:00'), quality_grade: 'reject' },
]);

const dashboard = () => computeKPIs(computePerPicker(
    PEOPLE.map(({ buckets: _buckets, ...p }) => ({ ...p, picker_id: p.id, role: 'picker', orchard_id: 'o1' })) as unknown as Picker[],
    SCANS as unknown as BucketRecord[], SETTINGS, NOW, CONTRACTS,
));

const weeklyReport = (from: string, to: string) => summarizeBreakdown(buildWeekBreakdown({
    attendance: PEOPLE.map(p => ({
        picker_id: p.id, orchard_id: 'o1', date: TEST_DATE,
        check_in: p.check_in, check_out: p.check_out, break_start: p.break_start,
    })),
    buckets: SCANS, crew: PEOPLE, pieceRate: SETTINGS.piece_rate, minWage: SETTINGS.min_wage_rate,
    contracts: CONTRACTS, range: { from, to }, now: NOW,
}));

describe('parity.seed — el informe semanal y el panel dicen lo mismo', () => {
    it('las cubetas, el coste y el coste por cubeta', () => {
        const day = weeklyReport(TEST_DATE, TEST_DATE);
        const panel = dashboard();

        expect(day.paidBuckets).toBe(99); // sin las tres rechazadas
        expect(day.paidBuckets).toBe(panel.totalBins);
        expect(day.totalEarnings).toBeCloseTo(panel.totalLabour, 2);
        expect(day.costPerBin).toBeCloseTo(panel.costPerBin, 2);
        // Con complemento: más que las cubetas a su precio
        expect(panel.minWageTopUp).toBeGreaterThan(0);
        expect(day.totalEarnings).toBeGreaterThan(99 * SETTINGS.piece_rate);
    });

    it('los demás días de la semana no suman ni restan', () => {
        expect(weeklyReport('2026-04-13', '2026-04-19')).toEqual(weeklyReport(TEST_DATE, TEST_DATE));
        expect(weeklyReport('2026-04-15', '2026-04-19')).toMatchObject({ paidBuckets: 0, totalHours: 0, totalEarnings: 0 });
    });
});
