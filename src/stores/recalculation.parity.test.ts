/**
 * El recálculo rápido da los MISMOS números que el anterior. Aquí queda una copia
 * de cómo se calculaba (una hora formateada por persona y una fecha por cubeta) y
 * se compara con el actual en días de cosecha generados.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { useHarvestStore } from './useHarvestStore';
import type { HarvestStoreState } from './storeTypes';
import { bucketsOfNZDay } from '@/hooks/useManagerActions';
import { checkPickerCompliance, type ComplianceViolation } from '@/services/compliance.service';
import { computePerPicker, dayPay, isNZPublicHoliday, nzDateOf, PAY_RULES, shiftHours } from '@/services/harvestMetrics';
import { selectPresentPickers } from '@/services/harvestMetrics/roster';
import { setClock } from '@/test/fixedClock';
import type { BucketRecord, Picker } from '@/types';

const TZ = 'Pacific/Auckland';
const dateBefore = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
/** new Date(nowNZST()): la hora actual sin los milisegundos */
const nowBefore = () => new Date(`${new Date().toISOString().slice(0, 19)}Z`);

function recalculateBefore(state: HarvestStoreState) {
  const { crew, settings } = state;
  const active = crew.filter(p => p.status !== 'archived');
  const pending = state.buckets.filter(b => !b.synced).map(b => ({
    id: b.id, picker_id: b.picker_id, bin_id: '', timestamp: b.timestamp, scanned_at: b.timestamp, quality_grade: b.quality_grade, orchard_id: b.orchard_id,
  })) as BucketRecord[];
  const perPicker = computePerPicker(active, [...state.bucketRecords, ...pending], settings);
  const byId = new Map(perPicker.map(m => [m.pickerId, m]));
  let piece = 0;
  let topUp = 0;
  for (const m of perPicker) { piece += m.pieceRateEarnings; topUp += m.topUp; }
  const alerts: ComplianceViolation[] = [];
  for (const p of active) {
    const m = byId.get(p.id);
    const hours = m?.hoursWorked ?? 0;
    const status = checkPickerCompliance({
      pickerId: p.id, bucketCount: m?.bins ?? 0, hoursWorked: hours, consecutiveMinutesWorked: 120, totalMinutesToday: hours * 60,
      lastRestBreakAt: null, lastMealBreakAt: p.break_start ? new Date(p.break_start) : null, lastHydrationAt: null,
      workStartTime: p.check_in ? new Date(p.check_in) : new Date(nowBefore().getTime() - hours * 3600000),
      pay: m ? dayPay({
        buckets: m.bins, pieceEarnings: m.pieceRateEarnings, hours, pieceRate: settings.piece_rate || 6.5,
        minWage: settings.min_wage_rate || PAY_RULES.minWageFloor, isPublicHoliday: isNZPublicHoliday(nzDateOf(new Date())),
      }) : undefined,
    });
    alerts.push(...status.violations.map(v => ({ ...v, details: { ...v.details, pickerId: p.id, pickerName: p.name } })));
  }
  const totalBuckets = perPicker.reduce((sum, m) => sum + m.bins, 0);
  const cents = (n: number) => Math.round(n * 100) / 100;
  return {
    alerts,
    payroll: { totalPiece: cents(piece), totalMinimum: cents(topUp), finalTotal: cents(piece + topUp) },
    totalBuckets,
    tons: totalBuckets * 0.025,
    presentCount: selectPresentPickers(crew).length,
    people: crew.map(p => {
      const m = byId.get(p.id);
      return [p.id, m?.bins ?? 0, m?.hoursWorked ?? shiftHours({
        checkIn: p.check_in, checkOut: p.check_out, breakStart: p.break_start, breakMinutes: p.break_minutes, now: new Date(),
      }).hours];
    }),
  };
}

/** Azar repetible */
function random(seed: number): () => number {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
}

/** Un día de 300 personas: turnos abiertos, cerrados y olvidados, descansos, rechazos, dos variedades y escaneos sin subir */
function generateDay(nowIso: string, seed: number) {
  const rnd = random(seed);
  const now = Date.parse(nowIso);
  const ago = (hours: number) => new Date(now - hours * 3_600_000).toISOString();
  const crew = Array.from({ length: 300 }, (_, i) => {
    const base = { id: `p${i}`, picker_id: `LOC-${i}`, name: `TEST ${i}`, orchard_id: 'o1', team_leader_id: `tl${i % 8}`, total_buckets_today: 0, hours: 0,
      role: i % 40 === 0 ? 'team_leader' : i % 37 === 0 ? 'runner' : 'picker', status: i % 50 === 7 ? 'archived' : 'active' };
    if (rnd() < 0.35) return base;
    const started = rnd() < 0.03 ? 15 + rnd() * 3 : 0.2 + rnd() * 9;
    const check_out = rnd() < 0.3 ? ago(started * rnd() * 0.5) : null;
    const break_start = rnd() < 0.5 ? ago(started * 0.6) : null;
    const shift = { check_in: ago(started), check_out, break_start, break_minutes: rnd() < 0.2 ? 45 : null };
    return { ...base, ...shift, checked_in_today: true, shifts: [{ id: `s${i}`, orchard_id: 'o1', ...shift }] };
  });
  const scan = (i: number) => ({ id: `b${i}`, picker_id: rnd() < 0.1 ? `LOC-${Math.floor(rnd() * 300)}` : `p${Math.floor(rnd() * 300)}`, orchard_id: 'o1' });
  const bucketRecords = Array.from({ length: 3800 }, (_, i) => ({
    ...scan(i), scanned_at: ago(rnd() * 30), quality_grade: rnd() < 0.05 ? 'reject' : 'A', variety: rnd() < 0.4 ? 'Lapins' : 'Sweetheart', deleted_at: rnd() < 0.01 ? ago(0) : null,
  }));
  const buckets = Array.from({ length: 60 }, (_, i) => ({ ...scan(9000 + i), quality_grade: 'A', timestamp: ago(rnd()), synced: rnd() < 0.5 }));
  return { crew: crew as unknown as Picker[], bucketRecords: bucketRecords as unknown as BucketRecord[], buckets: buckets as HarvestStoreState['buckets'] };
}

const NOWS: [string, string][] = [
  ['un miércoles normal', '2026-04-15T02:00:00.417Z'],
  ['Navidad (festivo)', '2026-12-25T01:00:00.000Z'],
  ['el día que se atrasa el reloj', '2026-04-05T00:30:00.250Z'],
  ['el día que se adelanta el reloj', '2026-09-27T01:15:07.999Z'],
  ['recién pasada la medianoche', '2026-12-17T11:00:30.000Z'],
];

describe('same numbers as before', () => {
  afterEach(() => { vi.useRealTimers(); });

  it.each(NOWS)('pay, hours, buckets, tons and alerts: %s', (_name, now) => {
    setClock(now);
    useHarvestStore.setState({
      ...generateDay(now, now.length * 7 + Date.parse(now) % 1000),
      orchard: { id: 'o1' },
      settings: { piece_rate: 6.8, min_wage_rate: 23.95, min_buckets_per_hour: 4, target_tons: 40,
        piece_rates: [{ orchardId: 'o1', effectiveDate: dateBefore(now), variety: 'Lapins', pieceRate: 9 }] } as never,
    });
    const before = recalculateBefore(useHarvestStore.getState());
    useHarvestStore.getState().recalculateIntelligence();
    const after = useHarvestStore.getState();

    expect(before.totalBuckets).toBeGreaterThan(1000);
    expect(before.alerts.length).toBeGreaterThan(50);
    expect(after.payroll).toEqual(before.payroll);
    expect(after.stats).toMatchObject({ totalBuckets: before.totalBuckets, tons: before.tons, payEstimate: before.payroll.finalTotal });
    expect(after.presentCount).toBe(before.presentCount);
    expect(after.crew.map(p => [p.id, p.total_buckets_today, p.hours])).toEqual(before.people);
    expect(after.alerts).toEqual(before.alerts);
  });

  it.each(NOWS)('buckets of today: %s', (_name, now) => {
    const { bucketRecords } = generateDay(now, 11);
    const today = dateBefore(now);
    const before = bucketRecords.filter(r => dateBefore(r.scanned_at as string) === today);
    expect(before.length).toBeGreaterThan(0);
    expect(before.length).toBeLessThan(bucketRecords.length);
    expect(bucketsOfNZDay(bucketRecords, today)).toEqual(before);
  });
});

describe('one clock reading per recalculation', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('every alert of the same recalculation carries the same time', () => {
    let ms = Date.parse('2026-04-15T02:00:00.000Z');
    useHarvestStore.setState({ ...generateDay('2026-04-15T02:00:00.000Z', 5), orchard: { id: 'o1' } });
    vi.spyOn(Date, 'now').mockImplementation(() => (ms += 1500)); // un móvil lento
    const RealDate = Date;
    vi.stubGlobal('Date', new Proxy(RealDate, { construct: (T, a: []) => (a.length ? new T(...a) : new T((ms += 1500))) }));
    useHarvestStore.getState().recalculateIntelligence();
    vi.unstubAllGlobals();
    const times = new Set(useHarvestStore.getState().alerts.map(a => a.occurredAt.getTime()));
    expect(useHarvestStore.getState().alerts.length).toBeGreaterThan(50);
    expect(times.size).toBe(1);
  });
});
