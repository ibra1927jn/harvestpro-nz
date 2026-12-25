/**
 * La semana de cubetas del panel y de Análisis (miles de filas): se baja una vez y, al
 * volver, solo lo que cambió. Con las consultas y el cálculo de verdad, sobre tablas en memoria.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onlineManager } from '@tanstack/react-query';
import { render, renderHook, waitFor } from '@/test-utils';
import { queryClient, queryKeys } from '@/config/queryClient';
import { analyticsTrendsService } from '@/services/analytics-trends.service';
import { ORDINARY_WORKDAY, setClock, useFixedClock } from '@/test/fixedClock';
import { FakeTables } from '@/test/fakeTables';
import { useCostAnalytics } from '@/hooks/useCostAnalytics';
import WageShieldPanel from './WageShieldPanel';

const { server, copy, store } = vi.hoisted(() => ({
  server: { from: (_table: string): unknown => undefined },
  copy: { at: null as number | null, clockAhead: 0 },
  store: {
    orchard: { id: 'o1' }, crew: [], bucketRecords: [], contractRates: undefined, contractsStatus: 'ok',
    settings: { piece_rate: 6.5, min_wage_rate: 23.95 },
  } as Record<string, unknown>,
}));
vi.mock('@/services/supabase', () => ({ supabase: { from: (table: string) => server.from(table) } }));
vi.mock('@/stores/useHarvestStore', () => ({ useHarvestStore: (pick: (s: unknown) => unknown) => pick(store) }));
vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('@/repositories/piece-rates.repository', () => ({ pieceRatesRepository: { loadRange: async () => [] } }));
vi.mock('@/services/savedCopy', () => ({ savedCopyAt: () => copy.at }));
vi.mock('@/services/storedSession', async importOriginal => ({
  ...(await importOriginal<typeof import('@/services/storedSession')>()), phoneAheadBy: () => copy.clockAhead,
}));
vi.mock('@/components/charts/TrendLineChart', () => ({
  TrendLineChart: ({ data }: { data: { value: number }[] }) => <output>{data.map(d => d.value).join(' ')}</output>,
}));

/** Ayer (día laborable) de 8:00 a 16:00 en Nueva Zelanda, y una cubeta cada 10 minutos */
const YESTERDAY = '2026-04-14';
const at = (h: number, m = 0) => new Date(Date.parse(`${YESTERDAY}T08:00:00+12:00`) + (h * 60 + m) * 60_000).toISOString();
const bucket = (id: string, picker_id: string, minute: number, more: object = {}) => ({
  id, picker_id, orchard_id: 'o1', variety: null, quality_grade: 'A', scanned_at: at(0, minute),
  updated_at: at(0, minute), deleted_at: null, ...more,
});
const shift = (id: string, picker_id: string, more: object = {}) => ({
  id, picker_id, orchard_id: 'o1', date: YESTERDAY, check_in: at(0), check_out: at(8), break_start: null, break_minutes: 0,
  corrected_at: null, updated_at: at(8), deleted_at: null, ...more,
});

describe('the week of buckets behind the pay charts', () => {
  useFixedClock();
  let tables: FakeTables;
  /** Filas que ha dado el servidor en cada consulta de cubetas */
  let reads: number[];
  let offline: boolean;
  const noSignal = (cut: boolean) => { offline = cut; onlineManager.setOnline(!cut); };

  beforeEach(() => {
    queryClient.clear();
    reads = [];
    noSignal(false);
    Object.assign(copy, { at: null, clockAhead: 0 });
    tables = new FakeTables({
      bucket_records: [
        ...Array.from({ length: 20 }, (_, i) => bucket(`a${i}`, 'ana', i * 10)),
        ...Array.from({ length: 10 }, (_, i) => bucket(`b${i}`, 'ben', i * 10)),
      ],
      daily_attendance: [shift('s1', 'ana'), shift('s2', 'ben')],
      piece_rates: [],
    });
    server.from = table => {
      const query = tables.from(table);
      const then = query.then.bind(query);
      const answer: typeof then = (ok, bad) => (offline ? Promise.reject(new TypeError('Failed to fetch')) : then(r => {
        if (table === 'bucket_records') reads.push((r.data as unknown[]).length);
        return r;
      })).then(ok, bad);
      return Object.assign(query, { then: answer });
    };
  });

  afterEach(() => onlineManager.setOnline(true));

  /** Entrar en el panel y volver a salir. Lo que enseña el gráfico del complemento */
  const visitDashboard = async (): Promise<string> => {
    const { container, unmount } = render(
      <WageShieldPanel crew={[]} teamLeaders={[]} settings={{ piece_rate: 6.5, min_wage_rate: 23.95 }} />,
    );
    const chart = () => container.querySelector('output');
    await waitFor(() => expect(chart()?.textContent).not.toBe(''));
    const shown = chart()?.textContent ?? 'not read';
    unmount();
    return shown;
  };
  const visitInsights = async () => {
    const { result, unmount } = renderHook(() => useCostAnalytics());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    const shown = result.current.costTrend.map(p => [p.meta?.date, p.value]);
    unmount();
    return shown;
  };
  const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
  const later = (minutes: number) => setClock(minutesFromNow(minutes));
  const change = (table: string, id: string, patch: object, when = minutesFromNow(0)) =>
    Object.assign(tables.tables[table].find(r => r.id === id) ?? {}, patch, { updated_at: when });

  // 8 h × 23,95 = 191,60 cada uno; Ana lleva 130 y Ben 65: faltan 61,60 + 126,60
  const FIRST = '0 0 0 0 0 188 0';

  it('is not downloaded again when going back to the dashboard within a minute', async () => {
    expect(await visitDashboard()).toBe(FIRST);
    expect(await visitDashboard()).toBe(FIRST);
    expect(reads).toEqual([30]);
  });

  it('is the same for Insights, and read once for the pay and for the totals', async () => {
    await visitDashboard();
    expect(await visitInsights()).toEqual([[YESTERDAY, 12.77]]); // 2 × 191,60 entre 30
    expect(reads).toEqual([30]);
  });

  it('later on only what changed is asked for, and the chart says what a full read would say', async () => {
    await visitDashboard();
    later(10);
    tables.tables.bucket_records.push(bucket('late', 'ana', 300, { updated_at: minutesFromNow(0) })); // de un móvil sin señal
    change('bucket_records', 'a0', { deleted_at: minutesFromNow(0) });
    change('bucket_records', 'a1', { quality_grade: 'reject' });
    change('bucket_records', 'a2', { picker_id: 'ben' });
    change('daily_attendance', 's2', { check_out: at(6), corrected_at: minutesFromNow(0) });
    later(10);
    // Ana: 191,60 - 18 cubetas (117); Ben: 6 h (143,70) - 11 cubetas (71,50)
    expect(await visitDashboard()).toBe('0 0 0 0 0 147 0');
    expect(reads).toEqual([30, 4]);
    queryClient.clear();
    expect(await visitDashboard()).toBe('0 0 0 0 0 147 0');
  });

  it('a shift corrected on this phone is seen at once, not a minute later', async () => {
    await visitDashboard();
    change('daily_attendance', 's2', { check_out: at(6) });
    await queryClient.invalidateQueries({ queryKey: queryKeys.attendance.all }); // lo que hace useAttendance al guardar
    expect(await visitDashboard()).toBe('0 0 0 0 0 140 0'); // Ben: 143,70 - 65
    expect(reads).toEqual([30, 0]);
  });

  it('without signal the last figures stay; when there were none, it says so', async () => {
    noSignal(true);
    expect(await visitDashboard()).toBe('not read');
    noSignal(false);
    expect(await visitDashboard()).toBe(FIRST);
    later(10);
    noSignal(true);
    expect(await visitDashboard()).toBe(FIRST);
  });

  it('answered with the copy of this phone: the next time asks for everything since that copy', async () => {
    copy.at = Date.parse(minutesFromNow(-180));
    expect(await visitDashboard()).toBe(FIRST);
    copy.at = null;
    // Subidas hace una hora: la copia no las tenía
    tables.tables.bucket_records.push(...[1, 2].map(n => bucket(`late${n}`, 'ben', 300 + n, { updated_at: minutesFromNow(-60) })));
    later(2);
    expect(await visitDashboard()).toBe('0 0 0 0 0 175 0'); // 13 menos
  });

  it('with the clock of the phone three hours ahead, what others upload meanwhile is not missed', async () => {
    copy.clockAhead = 180 * 60_000;
    await visitDashboard();
    later(10);
    tables.tables.bucket_records.push(...[1, 2].map(n => bucket(`late${n}`, 'ben', 300 + n, { updated_at: minutesFromNow(-185) })));
    expect(await visitDashboard()).toBe('0 0 0 0 0 175 0');
  });

  it('a copy of this phone, or what was read before it corrected its clock, does not count as just read', async () => {
    const uploaded = (id: string, minute: number, minutesAgo: number) =>
      tables.tables.bucket_records.push(bucket(id, 'ben', minute, { updated_at: minutesFromNow(-minutesAgo) }));
    copy.at = Date.parse(minutesFromNow(-180));
    await visitDashboard();
    // Vuelve la señal y se vuelve al panel a los pocos segundos
    copy.at = null;
    uploaded('late1', 301, 60);
    uploaded('late2', 302, 60);
    expect(await visitDashboard()).toBe('0 0 0 0 0 175 0');
    // El móvil iba tres horas adelantado y se corrige: para él, eso se leyó «dentro de tres horas»
    later(-180);
    uploaded('late3', 303, 0);
    uploaded('late4', 304, 0);
    later(5);
    expect(await visitDashboard()).toBe('0 0 0 0 0 162 0');
  });

  it('two hours without looking at it: still only what changed', async () => {
    vi.useFakeTimers({ now: new Date(ORDINARY_WORKDAY) });
    const look = () => analyticsTrendsService.getDailyBleed('o1', 7, 'en-NZ', { piece_rate: 6.5, min_wage_rate: 23.95 });
    await look();
    await vi.advanceTimersByTimeAsync(2 * 3_600_000);
    await look();
    expect(reads).toEqual([30, 0]);
  });

  it('the totals of the day are the same from these rows as from their own query', async () => {
    const edge = (id: string, nz: string, more: object = {}) => bucket(id, 'cy', 0, { scanned_at: new Date(nz).toISOString(), ...more });
    tables.tables.bucket_records.push(
      edge('e1', '2026-04-13T23:59:00+12:00'), edge('e2', '2026-04-14T00:01:00+12:00', { quality_grade: 'reject' }),
      edge('e3', '2026-04-12T23:59:00+12:00'), edge('e4', '2026-04-15T00:01:00+12:00'),
    );
    const week = () => analyticsTrendsService.getDailyTrendsV2('o1', '2026-04-13', '2026-04-15');
    const own = await week();
    expect(own.totalBins.map(p => [p.label, p.value])).toEqual([['2026-04-13', 1], ['2026-04-14', 30], ['2026-04-15', 1]]);
    expect(own.workforceSize.map(p => p.value)).toEqual([1, 3, 1]);
    // El informe semanal, después del panel: sus días ya están en el móvil
    await visitDashboard();
    reads.length = 0;
    expect(await week()).toEqual(own);
    expect(reads).toEqual([]);
  });
});
