import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { LateBucketsNotice, MissingRulesNotice, WeekendHolidayNotice } from './WeekendHolidayNotice';
import { NZ_PUBLIC_HOLIDAYS, NZ_WEEKEND_HOLIDAYS } from '@/constants/nz-law';
import { NZ_MIN_WAGE_HISTORY } from '@/services/harvestMetrics/pay';
import { PayrollResultSchema } from '@/schemas/api.schemas';

const show = (start: string, end: string) => render(<WeekendHolidayNotice start={start} end={end} />);
const weekday = (ymd: string) => new Date(`${ymd}T00:00:00Z`).getUTCDay();

describe('WeekendHolidayNotice', () => {
  it.each([
    ['2026-12-21', '2026-12-27', 'the week of the real date'],
    ['2026-12-28', '2027-01-03', 'the week of the moved date'],
  ])('%s → %s warns (%s)', (start, end) => {
    show(start, end);
    expect(screen.getByRole('note').textContent).toMatch(/26.*28/);
  });

  it('a week without a weekend holiday shows nothing', () => {
    show('2026-10-05', '2026-10-11');
    expect(screen.queryByRole('note')).toBeNull();
  });

  // Si alguien añade un año a la lista y se olvida de esta, aquí salta
  it('covers every moved holiday of the list: real date on a weekend, not itself paid as a holiday', () => {
    for (const { actual, observed } of NZ_WEEKEND_HOLIDAYS) {
      expect([0, 6], actual).toContain(weekday(actual));
      expect(NZ_PUBLIC_HOLIDAYS, observed).toContain(observed);
      expect(NZ_PUBLIC_HOLIDAYS, actual).not.toContain(actual);
    }
    const fixed = ['01-01', '01-02', '02-06', '04-25', '12-25', '12-26'];
    const years = [...new Set(NZ_PUBLIC_HOLIDAYS.map(d => d.slice(0, 4)))];
    const expected = years.flatMap(y => fixed.map(d => `${y}-${d}`)).filter(d => [0, 6].includes(weekday(d)));
    expect(NZ_WEEKEND_HOLIDAYS.map(h => h.actual)).toEqual(expected);
  });
});

describe('MissingRulesNotice', () => {
  const notice = (end: string) => render(<MissingRulesNotice end={end} />).container.textContent;
  // El último mínimo de la lista vale hasta el 31 de marzo siguiente
  const lastYear = Number(NZ_MIN_WAGE_HISTORY[NZ_MIN_WAGE_HISTORY.length - 1].from.slice(0, 4));

  it('nothing while the app knows the holidays and the minimum wage of the week', () => {
    expect(notice(`${lastYear}-12-27`)).toBe('');
    expect(notice(`${lastYear + 1}-03-31`)).toBe('');
  });

  it('warns when the legal minimum wage of the week is not in the app', () => {
    expect(notice(`${lastYear + 1}-04-04`)).toMatch(/legal minimum wage/);
    expect(notice(`${lastYear + 1}-04-04`)).not.toMatch(/public holidays/);
  });

  it('warns when the week is beyond the list of public holidays', () => {
    const next = Number([...NZ_PUBLIC_HOLIDAYS].sort().pop()!.slice(0, 4)) + 1;
    expect(notice(`${next}-01-02`)).toContain(`public holidays for ${next}`);
  });
});

describe('LateBucketsNotice', () => {
  const day = (extra: object) => ({
    date: '2026-10-13', segments: [], hours: 5, breakMinutes: 0, buckets: 2, bucketsByVariety: {}, pieceEarnings: 13,
    topUp: 0, total: 13, belowMinimum: false, estimated: false, isPublicHoliday: false, ...extra,
  });
  const person = (name: string, extra: object) => ({
    picker_id: name, picker_name: name, buckets: 2, hours_worked: 5, piece_rate_earnings: 13, hourly_rate: 2.6,
    minimum_required: 0, top_up_required: 0, total_earnings: 13, is_below_minimum: false, days: [day({}), day(extra)],
  });
  // Tal como llega del servidor: el esquema quita lo que no conoce
  const pickers = (...people: object[]) => PayrollResultSchema.shape.picker_breakdown.parse(people);

  it('names who has buckets from well after the check-out', () => {
    render(<LateBucketsNotice pickers={pickers(person('Ana', { lateBuckets: true }), person('Bo', {}))} />);
    expect(screen.getByRole('note').textContent).toMatch(/after the last check-out: Ana\./);
  });

  it('nothing when nobody does', () => {
    expect(render(<LateBucketsNotice pickers={pickers(person('Bo', {}))} />).container).toBeEmptyDOMElement();
  });
});
