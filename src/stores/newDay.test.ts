/**
 * Pantalla abierta al pasar la medianoche (sin bloquear ni perder la red): antes
 * seguía contando las cubetas, horas y pago de ayer como de hoy, para siempre.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { server, channel, live } = vi.hoisted(() => {
  /** Lo que llega en vivo, por tabla */
  const live: Record<string, (payload: { new: unknown; eventType: string }) => void> = {};
  const channel = {
    topic: 'realtime:harvest-live-o1', state: 'joined', subscribe: () => channel,
    on: (_type: string, filter: { table: string }, handler: (typeof live)[string]) => { live[filter.table] = handler; return channel; },
  };
  return { channel, live, server: { offline: false, buckets: [] as { id: string; picker_id: string; scanned_at: string }[], shifts: [] as { date: string }[], fullLoads: 0 } };
});
vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('@/services/dbCrypto', () => ({ initCrypto: vi.fn() }));
vi.mock('@/services/offline.service', () => ({ offlineService: { getPendingBuckets: vi.fn().mockResolvedValue([]) } }));
vi.mock('@/repositories/day-closure.repository', () => ({ dayClosureRepository: { getForDate: vi.fn().mockResolvedValue(null) } }));
vi.mock('@/services/bin.service', () => ({ binService: { getBins: vi.fn().mockResolvedValue([]) } }));
vi.mock('@/services/supabase', () => {
  const answer = () => (server.offline ? { data: null, error: { code: '', message: 'Failed to fetch' } } : { data: { id: 'o1', name: 'T' }, error: null });
  const query = { select: () => query, eq: () => query, order: () => query, is: () => Promise.resolve({ data: [], error: server.offline ? { message: 'x' } : null }), single: () => Promise.resolve(answer()) };
  return { supabase: { from: () => query, channel: () => channel, getChannels: () => [], removeChannel: vi.fn() } };
});
vi.mock('@/repositories/store-sync.repository', () => {
  /** Consulta encadenable de PostgREST que contesta `rows()` */
  const query = (rows: () => unknown[]) => {
    const q = Object.assign({}, { then: (ok: (r: unknown) => unknown) => Promise.resolve(server.offline ? { data: null, error: { message: 'Failed to fetch' } } : { data: rows(), error: null }).then(ok) }) as Record<string, unknown>;
    for (const m of ['is', 'gte', 'order', 'range']) q[m] = () => q;
    return q;
  };
  return {
    storeSyncRepository: {
      getFirstOrchard: vi.fn().mockResolvedValue({ id: 'o1' }),
      getSettings: vi.fn(async () => (server.offline ? null : { piece_rate: 6.5, min_wage_rate: 23.95 })),
      getPickersQuery: (_o: string, today: string, opts?: { onlyStaff?: boolean }) => {
        if (opts?.onlyStaff && !server.offline) server.fullLoads++;
        return query(() => [{ id: 'p1', picker_id: 'P1', name: 'Ana', role: 'picker', status: 'active', orchard_id: 'o1', daily_attendance: server.shifts.filter(s => s.date === today) }]);
      },
      getBucketRecordsQuery: (_o: string, since: string) => query(() => server.buckets.filter(b => Date.parse(b.scanned_at) >= Date.parse(since))),
      getAttendanceChanges: vi.fn().mockResolvedValue([]),
      getOpenShiftsElsewhere: vi.fn().mockResolvedValue([]),
      getPresenceToday: vi.fn().mockResolvedValue([]),
    },
  };
});

import { useHarvestStore } from './useHarvestStore';
import { queryClient, queryKeys } from '@/config/queryClient';

const nz = (ymd: string, hm: string) => new Date(`${ymd}T${hm}:00+13:00`).toISOString();
const store = useHarvestStore.getState;
const shown = () => ({ buckets: store().stats.totalBuckets, hours: store().crew[0].hours, tl: store().crew[0].total_buckets_today });
const setHidden = (value: boolean) => Object.defineProperty(document, 'hidden', { value, configurable: true });

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date(nz('2026-12-15', '23:30')) });
  Object.assign(server, { offline: false, fullLoads: 0,
    buckets: Array.from({ length: 30 }, (_, i) => ({ id: `y${i}`, picker_id: 'p1', orchard_id: 'o1', quality_grade: 'A', scanned_at: nz('2026-12-15', '10:00') })),
    shifts: [{ id: 's1', picker_id: 'p1', orchard_id: 'o1', date: '2026-12-15', check_in: nz('2026-12-15', '07:00'), check_out: nz('2026-12-15', '15:00'), break_start: null, break_minutes: null }],
  });
  useHarvestStore.setState({ currentUser: { id: 'm1', name: 'M', role: 'manager' }, crew: [], bucketRecords: [], buckets: [], lastSyncAt: null, fetchBlocks: vi.fn().mockResolvedValue(undefined) });
  await store().fetchGlobalData('o1');
  expect(shown()).toEqual({ buckets: 30, hours: 8, tl: 30 });
  server.fullLoads = 0;
});
afterEach(() => { setHidden(false); vi.clearAllTimers(); vi.useRealTimers(); });

describe('a screen left open past midnight', () => {
  it.each(['manager', 'admin', 'team_leader', 'runner', 'payroll_admin'])('starts the new day by itself (%s)', async role => {
    useHarvestStore.setState({ currentUser: { id: 'x', name: 'X', role } });
    await vi.advanceTimersByTimeAsync(29 * 60_000);
    expect(server.fullLoads).toBe(0); // aún es el mismo día
    await vi.advanceTimersByTimeAsync(3 * 60_000);
    expect(shown()).toEqual({ buckets: 0, hours: 0, tl: 0 });
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(server.fullLoads).toBe(1); // una sola carga, no una por minuto
  });

  it('without signal at midnight it keeps trying until the new day is loaded', async () => {
    server.offline = true;
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(shown().buckets).toBe(30); // sin red no se borra nada
    server.offline = false;
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    expect(shown()).toEqual({ buckets: 0, hours: 0, tl: 0 });
    expect(server.fullLoads).toBe(1);
  });

  it('a scan of yesterday that is still on the phone stays waiting to be sent', async () => {
    const pending = { id: 'late', picker_id: 'p1', orchard_id: 'o1', quality_grade: 'A' as const, timestamp: nz('2026-12-15', '23:40'), synced: false };
    useHarvestStore.setState({ buckets: [pending] });
    await vi.advanceTimersByTimeAsync(32 * 60_000);
    expect(server.fullLoads).toBe(1);
    expect(store().buckets).toEqual([pending]);
  });

  it('a locked phone does nothing at midnight: it loads the day when unlocked', async () => {
    setHidden(true);
    await vi.advanceTimersByTimeAsync(2 * 60 * 60_000);
    expect(server.fullLoads).toBe(0);
  });

  it('scans of yesterday that another phone uploads this morning are not counted as today', async () => {
    await vi.advanceTimersByTimeAsync(8 * 60 * 60_000); // 07:30 del día 16
    const arrives = (id: string, scanned_at: string) => live.bucket_records({ eventType: 'INSERT', new: { id, picker_id: 'p1', orchard_id: 'o1', quality_grade: 'A', scanned_at } });
    arrives('late', nz('2026-12-15', '16:00'));
    arrives('today', nz('2026-12-16', '07:20'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(store().bucketRecords.map(b => b.id)).toEqual(['today']);
    expect(shown()).toMatchObject({ buckets: 1, tl: 1 });
  });

  it.each([
    ['at midnight', async () => { await vi.advanceTimersByTimeAsync(32 * 60_000); }],
    ['when the phone is unlocked the next morning', async () => {
      setHidden(true);
      await vi.advanceTimersByTimeAsync(7 * 60 * 60_000);
      setHidden(false);
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(1000);
    }],
  ])('the roll call is read again too, it kept who was clocked in yesterday (%s)', async (_when, nextDay) => {
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const reads = () => invalidate.mock.calls.filter(([f]) => f?.queryKey === queryKeys.attendance.all).length;
    await vi.advanceTimersByTimeAsync(20 * 60_000);
    document.dispatchEvent(new Event('visibilitychange')); // desbloquear el mismo día no lo relee
    await vi.advanceTimersByTimeAsync(1000);
    expect(reads()).toBe(0);
    await nextDay();
    expect(reads()).toBe(1);
    invalidate.mockRestore();
  });
});
