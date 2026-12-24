/**
 * Los formateadores de fecha se crean una vez. Crear uno cuesta ~40 µs (más en un
 * móvil) y cada cubeta en vivo creaba 2.800: la pantalla se congelaba.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  dateInNZST, nowNZST, nzDayRangeMs, nzEndOfDay, nzMidnight, nzOffsetOn, startOfWeekNZ, todayNZST, toNZST, yesterdayNZST,
} from './nzst';

/** toNZST tal como era: los dos formateadores en cada llamada */
function toNZSTBefore(date: Date): string {
  const opts = { timeZone: 'Pacific/Auckland', hourCycle: 'h23' } as const;
  const parts = new Intl.DateTimeFormat('en-GB', {
    ...opts, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => parts.find(p => p.type === type)?.value || '00';
  const nz = new Intl.DateTimeFormat('en-US', {
    ...opts, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(date);
  const n = (type: string) => parseInt(nz.find(p => p.type === type)?.value || '0');
  const asUtc = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour') % 24, n('minute'), n('second'));
  const hours = Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 3600000);
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}:${get('second')}+${String(hours).padStart(2, '0')}:00`;
}
const dateBefore = (iso: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Auckland', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));

/** Cada 37 minutos de los días de cambio de hora y un muestreo del resto del año */
function instants(): Date[] {
  const out: Date[] = [];
  for (const day of ['2026-04-04', '2026-04-05', '2026-09-26', '2026-09-27', '2026-12-31']) {
    const start = Date.parse(`${day}T00:00:00Z`);
    for (let m = 0; m < 1440; m += 37) out.push(new Date(start + m * 60_000 + 417));
  }
  for (let i = 0; i < 365; i++) out.push(new Date(Date.UTC(2026, 0, 1, (i * 7) % 24, (i * 13) % 60, i % 60) + i * 86_400_000));
  return out;
}

afterEach(() => vi.unstubAllGlobals());

describe('nzst formatters', () => {
  it('builds no formatter per call', () => {
    const Real = Intl.DateTimeFormat;
    let built = 0;
    vi.stubGlobal('Intl', { ...Intl, DateTimeFormat: function (...a: ConstructorParameters<typeof Real>) { built++; return new Real(...a); } });
    for (let i = 0; i < 50; i++) {
      nowNZST(); todayNZST(); yesterdayNZST(); startOfWeekNZ(); toNZST(new Date());
      dateInNZST('2026-12-18T01:00:00Z'); nzOffsetOn('2026-12-18'); nzMidnight('2026-12-18'); nzEndOfDay('2026-12-18');
    }
    expect(built).toBe(0);
  });

  it('gives the same date, time and offset as before, daylight-saving changes included', () => {
    for (const d of instants()) {
      expect(toNZST(d)).toBe(toNZSTBefore(d));
      expect(dateInNZST(d.toISOString())).toBe(dateBefore(d.toISOString()));
    }
  });
});

describe('nzDayRangeMs', () => {
  it('holds exactly the instants of that NZ day, also when the day has 23 or 25 hours', () => {
    for (const [day, hours] of [['2026-12-18', 24], ['2026-07-01', 24], ['2026-04-05', 25], ['2026-09-27', 23]] as const) {
      const { start, end } = nzDayRangeMs(day);
      expect((end - start) / 3_600_000).toBe(hours);
      for (const [ms, inside] of [[start, true], [end - 1, true], [start - 1, false], [end, false]] as const) {
        expect(dateBefore(new Date(ms).toISOString()) === day).toBe(inside);
      }
    }
  });
});
