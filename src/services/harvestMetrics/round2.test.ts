/**
 * Redondeo a céntimos: UNO solo (round2 de pay.ts) en nómina, avisos, hojas de
 * horas y exportaciones. Con Math.round(n * 100) / 100, 1.5 h × 23.95 = 35.925
 * daba 35.92 en unas pantallas y 35.93 en la nómina.
 */
import { describe, expect, it } from 'vitest';
import { checkPickerCompliance, checkWageCompliance } from '@/services/compliance.service';
import { buildPayrollEntries } from '@/services/hhrr/hrLogic';
import { buildDailyRecord, dayTopUpFor } from '@/services/payroll/timesheetLogic';
import type { Employee } from '@/services/hhrr.service';
import type { TimesheetEntry } from '@/services/payroll/payroll.types';
import { dayPay, round2 } from './pay';
import * as edge from '../../../supabase/functions/_shared/pay-rules.ts';
import { payrollForOrchard } from '../../../supabase/functions/_shared/payroll-orchard.ts';

/** Céntimos exactos (medio céntimo hacia arriba) de a/100 × b/100, con enteros */
const exactCents = (a: number, b: number) => Number((BigInt(a) * BigInt(b) * 2n + 100n) / 200n);

describe('round2', () => {
  it('rounds half a cent up in both directions, without floating point noise', () => {
    expect([35.925, 1.005, 2.675, 6.525, 1.115, 0.125].map(round2)).toEqual([35.93, 1.01, 2.68, 6.53, 1.12, 0.13]);
    expect([-35.925, -1.005].map(round2)).toEqual([-35.93, -1.01]);
    expect([0, 0.004, 23.95, 100].map(round2)).toEqual([0, 0, 23.95, 100]);
  });

  it('is exact for every hours × rate of a shift and leaves amounts already in cents alone', () => {
    let wrong = 0;
    for (const rate of [2395, 2250, 3000, 2435, 650, 395]) {
      for (let hours = 0; hours <= 1500; hours++) if (Math.round(round2((hours / 100) * (rate / 100)) * 100) !== exactCents(hours, rate)) wrong++;
    }
    for (let cents = 0; cents <= 200_000; cents++) if (round2(cents / 100) !== cents / 100) wrong++;
    expect(wrong).toBe(0);
  });

  it('is the same function in the Edge Functions', () => {
    expect(edge.round2(35.925)).toBe(35.93);
  });
});

describe('every screen gives the cents of payroll', () => {
  // 1.5 h sin cubetas al mínimo: nómina paga 35.93
  const paid = dayPay({ buckets: 0, pieceEarnings: 0, hours: 1.5, pieceRate: 6.5, minWage: 23.95, date: '2026-10-14' });

  it('payroll itself', () => {
    expect([paid.topUp, paid.total, paid.minimumEarnings]).toEqual([35.93, 35.93, 35.93]);
  });

  it('wage alert (compliance.service)', () => {
    expect(checkWageCompliance(0, 1.5, 6.5, 23.95).topUpRequired).toBe(paid.topUp);
    expect(checkWageCompliance(1, 1, 1.005, 23.95).effectiveHourlyRate).toBe(1.01);
    // Festivo: 35.93 − 34.925 de media = 1.005 por hora
    const alert = checkPickerCompliance({
      pickerId: 'p1', bucketCount: 1, hoursWorked: 2, consecutiveMinutesWorked: 0, totalMinutesToday: 0,
      lastRestBreakAt: new Date(), lastMealBreakAt: new Date(), lastHydrationAt: new Date(), workStartTime: new Date(),
      pay: { belowMinimum: true, pieceHourlyRate: 0, minWageApplied: 1.005, topUp: 0 },
    }).violations.find(v => v.type === 'wage_below_minimum');
    expect(alert?.details.shortfall).toBe(1.01);
  });

  it('weekly staff payroll (hrLogic)', () => {
    const employee: Employee = {
      id: 'p1', full_name: 'A', email: '', role: 'picker', status: 'active', contract_type: 'seasonal', contract_start: '',
      hourly_rate: 23.95, visa_status: 'not_recorded', hire_date: '',
    };
    const [row] = buildPayrollEntries([employee], [{ id: 'p1', hours: 1.5, buckets: 0, piece: 0, topUp: 35.93, total: 35.93 }], 23.95,
      { start: '2026-10-12', end: '2026-10-18' });
    expect(row.hourly_earnings).toBe(paid.minimumEarnings);
  });

  it('daily timesheet (timesheetLogic): minimum of the day and holiday premium', () => {
    const day = dayTopUpFor({
      day: { belowMinimum: true, isPublicHoliday: false, byOrchard: [{ orchardId: 'o1', hours: 1.5, buckets: 0, pieceEarnings: 0, holidayPremium: 0, topUp: 35.93, total: 35.93 }] },
      orchardId: 'o1', hours: 1.5, minWageRate: 23.95, pieceRate: 6.5, localBuckets: 0, localEarnings: 0, isPublicHoliday: false, date: '2026-10-14',
    });
    expect(day.minimum).toBe(paid.minimumEarnings);

    // Festivo: 2.01 en cubetas + la mitad (1.005 → 1.01), como dayPay
    const holiday = dayPay({ buckets: 1, pieceEarnings: 2.01, hours: 0.01, pieceRate: 2.01, minWage: 23.95, isPublicHoliday: true });
    const record = buildDailyRecord({} as TimesheetEntry, { total: 1, rejected: 0, earnings: 2.01, grades: {} }, false, undefined, 2.01, true);
    expect(record.total_earnings).toBe(holiday.total);
  });

  it('one orchard of a closed week (payrollForOrchard)', () => {
    const day = (orchardId: string, hours: number) => ({
      date: '2026-10-14', hours, buckets: 0, breakMinutes: 0, bucketsByVariety: {}, segments: [], pieceLines: [],
      pieceEarnings: 0, holidayPremium: 0, topUp: 0, total: 0, belowMinimum: false, estimated: false, isPublicHoliday: false,
      byOrchard: [{ orchardId, hours, buckets: 0, pieceEarnings: 0, holidayPremium: 0, topUp: 0, total: 0 }],
    });
    type Company = Parameters<typeof payrollForOrchard>[0];
    const company = {
      orchard_id: 'company', date_range: { start: '2026-10-12', end: '2026-10-18' }, summary: {}, compliance: {}, settings: {},
      picker_breakdown: [{ picker_id: 'p1', picker_name: 'A', minimum_required: 35.925 * 2, days: [day('o1', 1.5), day('o2', 1.5)] }],
    } as unknown as Company;
    expect(payrollForOrchard(company, 'o1').picker_breakdown[0].minimum_required).toBe(35.93);
  });
});
