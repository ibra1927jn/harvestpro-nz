/**
 * Salario mínimo por fecha (auditoría 2026-10-16, hallazgo 8): cada día se
 * paga con el mínimo legal que regía ese día, también en la semana en que
 * cambia (siempre el 1 de abril, que puede caer a mitad de semana).
 */
import { afterEach, describe, it, expect, vi } from 'vitest';
import { companyMinWageOn, contractRateOn, dayPay, minWageFloorOn, NZ_MIN_WAGE_HISTORY, PAY_RULES } from './pay';

describe('minWageFloorOn', () => {
    it('uses the rate in force on each day', () => {
        expect(minWageFloorOn('2024-06-01')).toBe(23.15);
        expect(minWageFloorOn('2025-04-01')).toBe(23.5);
        expect(minWageFloorOn('2026-03-31')).toBe(23.5);
        expect(minWageFloorOn('2026-04-01')).toBe(23.95);
    });

    it('accepts full timestamps and uses only the date part', () => {
        expect(minWageFloorOn('2026-04-01T06:30:00+13:00')).toBe(23.95);
    });

    describe('with next year\'s rate already in the list', () => {
        const rows = NZ_MIN_WAGE_HISTORY as { from: string; rate: number }[];
        afterEach(() => { rows.splice(rows.findIndex(r => r.rate === 24.5), 1); vi.useRealTimers(); });

        it('«today\'s minimum» changes on 1 April in New Zealand, not when the row is added', () => {
            rows.push({ from: '2027-04-01', rate: 24.5 });
            // 1-abr 00:30 en NZ (NZDT) = 31-mar 11:30 UTC
            for (const [now, rate] of [['2027-01-15T00:00:00Z', 23.95], ['2027-03-31T10:30:00Z', 23.95], ['2027-03-31T11:30:00Z', 24.5]] as const) {
                vi.useFakeTimers({ now: new Date(now) });
                expect(PAY_RULES.minWageFloor, now).toBe(rate);
                expect(minWageFloorOn(), now).toBe(rate);
            }
            expect(minWageFloorOn('2026-10-16')).toBe(23.95);
        });
    });

    it('before the first entry, uses the oldest rate', () => {
        expect(minWageFloorOn('2020-01-01')).toBe(NZ_MIN_WAGE_HISTORY[0].rate);
    });

    it('history is ordered and every change starts on 1 April', () => {
        for (let i = 1; i < NZ_MIN_WAGE_HISTORY.length; i++) {
            expect(NZ_MIN_WAGE_HISTORY[i].from > NZ_MIN_WAGE_HISTORY[i - 1].from).toBe(true);
            expect(NZ_MIN_WAGE_HISTORY[i].rate).toBeGreaterThan(NZ_MIN_WAGE_HISTORY[i - 1].rate);
        }
        for (const row of NZ_MIN_WAGE_HISTORY) expect(row.from.slice(5)).toBe('04-01');
    });
});

describe('dayPay applies the minimum wage of the day being paid', () => {
    // 8 h, 10 cubetas a 6.50 = 65.00 → por debajo del mínimo los dos días
    const base = { buckets: 10, hours: 8, pieceRate: 6.5, minWage: 0 };

    it('Tuesday 31 March 2026 tops up to $23.50/h', () => {
        const p = dayPay({ ...base, date: '2026-03-31' });
        expect(p.minWageApplied).toBe(23.5);
        expect(p.total).toBe(188);
        expect(p.topUp).toBe(123);
    });

    it('Wednesday 1 April 2026 (same pay week) tops up to $23.95/h', () => {
        const p = dayPay({ ...base, date: '2026-04-01' });
        expect(p.minWageApplied).toBe(23.95);
        expect(p.total).toBe(191.6);
        expect(p.topUp).toBe(126.6);
    });

    it('a company rate above the legal minimum still wins', () => {
        const p = dayPay({ ...base, minWage: 25, date: '2024-06-01' });
        expect(p.minWageApplied).toBe(25);
    });

    it('public holiday multiplies the minimum of that day', () => {
        const p = dayPay({ ...base, date: '2025-04-25', isPublicHoliday: true });
        expect(p.minWageApplied).toBe(35.25);
    });
});

describe('rates that changed', () => {
    const contract = (hourly_rate: number, ...hourly_rate_history: { rate: number; until: string }[]) =>
        [{ hourly_rate, hourly_rate_history, start_date: '2026-01-01', end_date: null, status: 'active' }];

    it('a lower contract rate starts the day after; each day keeps its own', () => {
        const cuts = contract(25, { rate: 28, until: '2026-10-08' }, { rate: 26, until: '2026-10-20' });
        expect(['2026-10-01', '2026-10-08', '2026-10-09', '2026-10-20', '2026-10-21'].map(d => contractRateOn(cuts, d)))
            .toEqual([28, 28, 26, 26, 25]);
    });

    it('a wrong rate in force two days does not pay the days before it', () => {
        // 26.95 → 36.95 por error el miércoles 7 → 26.95 el jueves 8
        const typo = contract(26.95, { rate: 26.95, until: '2026-10-07' }, { rate: 36.95, until: '2026-10-08' });
        expect(['2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09'].map(d => contractRateOn(typo, d)))
            .toEqual([26.95, 36.95, 36.95, 26.95]);
    });

    // Es lo que dice RRHH › Contratos al finalizar uno hecho por error
    it('a contract made by mistake pays its days until the right one, with the same start, replaces it', () => {
        const mistake = { hourly_rate: 40, start_date: '2026-12-21', end_date: '2026-12-24', status: 'terminated', updated_at: '2026-12-24T01:00:00Z' };
        const right = { hourly_rate: 25, start_date: '2026-12-21', end_date: null, status: 'active' };
        const paid = (...contracts: Parameters<typeof contractRateOn>[0]) => ['2026-12-20', '2026-12-21', '2026-12-24', '2026-12-25'].map(d => contractRateOn(contracts, d));
        expect(paid(mistake)).toEqual([0, 40, 40, 0]);
        expect(paid(mistake, right)).toEqual([0, 25, 25, 25]);
    });

    it('the company minimum is the highest of the orchards on that day, and changes with the wage year', () => {
        const orchards = [
            { min_wage_rate: 24.5, min_wage_history: [{ rate: 23.95, until: '2027-04-06' }] },
            { min_wage_rate: '24.00', min_wage_history: null },
            { min_wage_rate: null },
        ];
        expect(['2027-03-31', '2027-04-01', '2027-04-07'].map(d => companyMinWageOn(orchards, d))).toEqual([24, 24.5, 24.5]);
        expect(companyMinWageOn([], '2027-04-01')).toBe(0);
    });
});
