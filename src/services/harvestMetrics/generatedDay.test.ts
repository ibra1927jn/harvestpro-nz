/**
 * Las cifras del día (cubetas, horas, por cubetas, plus de festivo, complemento y
 * total) contra un cálculo aparte (src/test/harvestDay.ts) en días generados.
 */
import { describe, expect, it } from 'vitest';
import { computeKPIs, computePerPicker, computePerTeam } from '@/services/harvestMetrics';
import { harvestDay } from '@/test/harvestDay';
import { CHRISTMAS_DAY, ORDINARY_WORKDAY } from '@/test/fixedClock';

const cents = (n: number) => Math.round(n * 100);

describe.each([
  ['un día normal', ORDINARY_WORKDAY, false],
  ['Navidad (festivo)', CHRISTMAS_DAY, true],
] as const)('figures of the day against an independent calculation: %s', (_name, now, holiday) => {
  it.each([1, 7, 2026])('seed %i', seed => {
    const day = harvestDay(now, { seed, holiday });
    const metrics = computePerPicker(day.crew, day.bucketRecords, day.settings, day.now, day.contractRates);
    const byId = new Map(metrics.map(m => [m.pickerId, m]));

    expect(metrics).toHaveLength(day.expected.people.length);
    for (const p of day.expected.people) {
      const m = byId.get(p.id);
      expect(m && {
        buckets: m.bins, hours: m.hoursWorked, piece: cents(m.pieceRateEarnings), premium: cents(m.holidayPremium),
        topUp: cents(m.topUp), total: cents(m.earned), minWage: m.minWage,
      }, p.name).toEqual({
        buckets: p.buckets, hours: p.hours, piece: p.piece, premium: p.premium, topUp: p.topUp, total: p.total, minWage: p.minWage,
      });
    }

    const kpis = computeKPIs(metrics);
    expect(kpis.totalBins).toBe(day.expected.buckets);
    expect(kpis.totalPieceRate).toBe(day.expected.piece / 100);
    expect(kpis.holidayPremium).toBe(day.expected.premium / 100);
    expect(kpis.minWageTopUp).toBe(day.expected.topUp / 100);
    expect(kpis.totalLabour).toBe(day.expected.total / 100);

    const teams = computePerTeam(metrics, day.crew);
    expect(teams.reduce((s, t) => s + t.totalBins, 0)).toBe(day.expected.buckets);
    expect(cents(teams.reduce((s, t) => s + t.totalEarnings, 0))).toBe(day.expected.total);
  });
});

describe('contract rate in the pay of the day', () => {
  it('without contracts read, the minimum of the company is used', () => {
    const day = harvestDay(ORDINARY_WORKDAY);
    const metrics = computePerPicker(day.crew, day.bucketRecords, day.settings, day.now);
    expect(new Set(metrics.map(m => m.minWage))).toEqual(new Set([24.1]));
  });
});
