/**
 * Quien cobra por horas (team leader, runner): el cálculo lo paga como un día sin
 * cubetas, todo en «complemento al mínimo», pero es su jornal. Aquí se separa para
 * enseñarlo y exportarlo con su nombre. El total no cambia.
 */
import { PAY_RULES, round2 } from '@/services/harvestMetrics/pay';
import type { PickerBreakdown } from './payroll.types';

type Paid = Pick<PickerBreakdown, 'hourly' | 'days'>;

/**
 * Jornal de una persona: horas normales y, en festivo, la media parte extra aparte
 * (como la de las cubetas). Un día en que también recogió sigue siendo cubetas + complemento.
 */
export function hourlyPay(p: Paid): { hours: number; ordinary: number; holidayPremium: number } {
  const pay = { hours: 0, ordinary: 0, holidayPremium: 0 };
  if (!p.hourly) return pay;
  for (const d of p.days ?? []) {
    if (d.pieceEarnings > 0) continue;
    const ordinary = d.isPublicHoliday ? round2(d.topUp / PAY_RULES.publicHolidayMultiplier) : d.topUp;
    pay.hours = round2(pay.hours + d.hours);
    pay.ordinary = round2(pay.ordinary + ordinary);
    pay.holidayPremium = round2(pay.holidayPremium + d.topUp - ordinary);
  }
  return pay;
}

/** Suma de los jornales: la parte de total_top_up que no es complemento al mínimo */
export const totalHourlyPay = (people: ReadonlyArray<Paid>): number => people.reduce((sum, p) => {
  const { ordinary, holidayPremium } = hourlyPay(p);
  return round2(sum + ordinary + holidayPremium);
}, 0);

/** Complemento al mínimo de una persona, sin su jornal */
export const minimumTopUp = (p: Paid & Pick<PickerBreakdown, 'top_up_required'>): number => round2(p.top_up_required - totalHourlyPay([p]));

/** Con sus cubetas no llegó al mínimo. Quien cobra por horas no cuenta: no hay nada que mirar */
export const neededTopUp = (p: Pick<PickerBreakdown, 'hourly' | 'is_below_minimum'>): boolean => p.is_below_minimum && !p.hourly;
