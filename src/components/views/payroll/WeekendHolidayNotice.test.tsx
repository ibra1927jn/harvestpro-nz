import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { WeekendHolidayNotice } from './WeekendHolidayNotice';
import { NZ_PUBLIC_HOLIDAYS, NZ_WEEKEND_HOLIDAYS } from '@/constants/nz-law';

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
