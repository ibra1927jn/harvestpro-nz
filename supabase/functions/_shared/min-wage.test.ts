// @vitest-environment node
/**
 * Mínimo por hora de cada persona (calculate-payroll y check-compliance):
 * check-compliance miraba solo el ajuste del huerto y daba por bueno un día por
 * debajo de la tarifa firmada en el contrato.
 */
import { describe, it, expect } from 'vitest';
import { fakeSupabase, fakeSupabaseError } from '../../../src/test/payroll-reference/fakeSupabase';
import { minWageReader } from './min-wage.ts';

const contract = (employee_id: string, hourly_rate: number, extra: object = {}) =>
    ({ id: `${employee_id}-${hourly_rate}`, employee_id, hourly_rate, start_date: '2026-10-01', end_date: null, status: 'active', deleted_at: null, updated_at: null, ...extra });
const orchards = [{ min_wage_rate: 23.95 }, { min_wage_rate: 24.5 }];

describe('minWageReader', () => {
    it('the highest of the company, or the rate of the contract on the days it covers', async () => {
        const db = fakeSupabase({ contracts: [contract('p1', 28), contract('p2', 24), contract('p3', 40, { deleted_at: '2026-10-02T00:00:00Z' })] });
        const min = await minWageReader(orchards, db, ['p1', 'p2', 'p3']);
        expect(min('p1', '2026-10-13')).toBe(28);
        expect(min('p1', '2026-09-30')).toBe(24.5);
        expect([min('p2', '2026-10-13'), min('p3', '2026-10-13'), min('nobody', '2026-10-13')]).toEqual([24.5, 24.5, 24.5]);
    });

    it('whoever cannot read contracts gets the company minimum', async () => {
        const min = await minWageReader(orchards, fakeSupabase({}), ['p1']);
        expect(min('p1', '2026-10-13')).toBe(24.5);
    });

    it('fails when the contracts cannot be read, instead of paying the minimum in silence', async () => {
        await expect(minWageReader(orchards, { from: () => fakeSupabaseError('down') }, ['p1'])).rejects.toThrow();
    });
});
