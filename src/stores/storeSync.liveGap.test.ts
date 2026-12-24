/**
 * Lo que otros móviles suben entre la lectura del huerto y la apertura del canal en
 * vivo (varios segundos con mala señal) no llegaba por ningún lado: la oficina, que no
 * bloquea la pantalla, se quedaba todo el día con cubetas de menos.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown> & { id: string };
const { handlers, status } = vi.hoisted(() => ({
  handlers: new Map<string, (payload: unknown) => void>(),
  status: { send: (_s: string): void => undefined },
}));
vi.mock('@/services/supabase', () => {
  const channel = {
    topic: 'realtime:harvest-live-o1',
    state: 'joined',
    on: (_type: string, filter: { table: string }, fn: (payload: unknown) => void) => { handlers.set(filter.table, fn); return channel; },
    subscribe: (fn: (s: string) => void) => { status.send = fn; return channel; },
  };
  // Lo demás que lee la app (cierre del día, filas, bins): nada
  const empty: unknown = new Proxy({}, {
    get: (_t, step) => (step === 'then' ? (ok: (v: unknown) => void) => ok({ data: [], error: null }) : () => empty),
  });
  return { supabase: { channel: () => channel, getChannels: () => [], removeChannel: vi.fn(), from: () => empty, rpc: () => empty } };
});
vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { useHarvestStore } from './useHarvestStore';
import { fetchOrchardData, setupRealtimeSubscriptions, type StoreSetter } from './storeSync';
import { storeSyncRepository } from '@/repositories/store-sync.repository';
import { RELOAD_SPREAD_MS } from '@/utils/liveAgain';
import { queryClient, queryKeys } from '@/config/queryClient';
import { todayNZST } from '@/utils/nzst';

const NOW = '2026-04-15T02:00:00.000Z';
const set = useHarvestStore.setState as StoreSetter;
const bucket = (id: string): Row => ({ id, picker_id: 'p1', orchard_id: 'o1', quality_grade: 'A', scanned_at: NOW });
let onServer: Row[] = [];
let shifts: Row[] = [];
let sinceAsked: string[] = [];
let answer: Promise<unknown> = Promise.resolve();

/** Consulta de PostgREST: se puede encadenar todo y contesta al hacer await */
function query(rows: () => Row[]) {
  const chain: Record<string, unknown> = {};
  for (const step of ['is', 'order', 'range', 'eq']) chain[step] = () => chain;
  chain.gte = (_column: string, since: string) => { sinceAsked.push(since); return chain; };
  chain.then = (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => {
    const data = rows();
    return answer.then(() => ({ data, error: null })).then(ok, bad);
  };
  return chain as never;
}
const ids = () => useHarvestStore.getState().bucketRecords.map(b => b.id).sort();

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(NOW) });
  onServer = [bucket('b1')];
  shifts = [];
  sinceAsked = [];
  answer = Promise.resolve();
  vi.spyOn(storeSyncRepository, 'getBucketRecordsQuery').mockImplementation(() => query(() => onServer));
  vi.spyOn(storeSyncRepository, 'getPickersQuery').mockImplementation(() => query(() => []));
  vi.spyOn(storeSyncRepository, 'getAttendanceChanges').mockImplementation(async () => shifts as never);
  useHarvestStore.setState({
    orchard: { id: 'o1' }, currentUser: { id: 'm1', name: 'M', role: 'manager' }, buckets: [],
    bucketRecords: [bucket('b1')] as never, lastSyncAt: NOW,
    crew: [{ id: 'p1', picker_id: 'P1', name: 'TEST Ana', role: 'picker', status: 'active' }] as never,
  });
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('between the load and the live channel', () => {
  it('buckets and clock-ins of that gap come in once the channel is open', async () => {
    setupRealtimeSubscriptions('o1', useHarvestStore.getState, set);
    onServer = [bucket('b1'), bucket('b2')];
    shifts = [{ id: 's1', picker_id: 'p1', orchard_id: 'o1', date: todayNZST(), check_in: '2026-04-14T20:00:00.000Z', check_out: null }];
    status.send('SUBSCRIBED');
    await vi.advanceTimersByTimeAsync(RELOAD_SPREAD_MS);
    expect(ids()).toEqual(['b1', 'b2']);
    expect(useHarvestStore.getState().crew[0].check_in).toBe('2026-04-14T20:00:00.000Z');
    // Solo lo que cambió desde la carga, y una sola vez por canal
    expect(storeSyncRepository.getBucketRecordsQuery).toHaveBeenCalledTimes(1);
    expect(sinceAsked).toHaveLength(1);
    expect(Date.parse(NOW) - Date.parse(sinceAsked[0])).toBeLessThanOrEqual(5 * 60_000);
    status.send('SUBSCRIBED');
    await vi.advanceTimersByTimeAsync(RELOAD_SPREAD_MS);
    expect(storeSyncRepository.getBucketRecordsQuery).toHaveBeenCalledTimes(1);
  });

  it('what arrives live while the phone catches up is not erased by the answer', async () => {
    setupRealtimeSubscriptions('o1', useHarvestStore.getState, set);
    let reply: (v?: unknown) => void = () => undefined;
    answer = new Promise(resolve => { reply = resolve; });
    const catchingUp = fetchOrchardData(useHarvestStore.getState, set, undefined, { catchUp: true });
    await vi.advanceTimersByTimeAsync(10);
    handlers.get('bucket_records')!({ eventType: 'INSERT', new: bucket('b3') });
    reply();
    await vi.advanceTimersByTimeAsync(5000);
    await catchingUp;
    expect(ids()).toEqual(['b1', 'b3']);
  });
});

describe('what changed while the phone was locked', () => {
  const settings = { piece_rate: 7, piece_rates: [], min_wage_rate: 23.95, shift_start_time: '07:00' };
  const unlock = async () => {
    const done = fetchOrchardData(useHarvestStore.getState, set, undefined, { catchUp: true });
    await vi.advanceTimersByTimeAsync(5000);
    await done;
  };
  beforeEach(() => { useHarvestStore.setState({ settings: settings as never }); });

  it('the price and the settings of today are the new ones', async () => {
    vi.spyOn(storeSyncRepository, 'getSettings').mockResolvedValue({ ...settings, piece_rate: 8, shift_start_time: '06:30' } as never);
    await unlock();
    expect(useHarvestStore.getState().settings).toMatchObject({ piece_rate: 8, shift_start_time: '06:30' });
  });

  it('with nothing changed the settings are not touched (a manager may be typing in them)', async () => {
    const before = useHarvestStore.getState().settings;
    vi.spyOn(storeSyncRepository, 'getSettings').mockResolvedValue({ ...settings } as never);
    await unlock();
    expect(useHarvestStore.getState().settings).toBe(before);
  });

  it('if they cannot be read the last known ones stay; without the prices of today, the known prices', async () => {
    const read = vi.spyOn(storeSyncRepository, 'getSettings').mockRejectedValue(new Error('offline'));
    await unlock();
    expect(useHarvestStore.getState().settings).toEqual(settings);
    read.mockResolvedValue({ ...settings, piece_rate: 6.5, piece_rates: null, min_wage_rate: 24 } as never);
    useHarvestStore.setState({ settings: { ...settings, piece_rates: [{ orchardId: 'o1', variety: null, effectiveDate: '2026-04-01', pieceRate: 7 }] } as never });
    await unlock();
    expect(useHarvestStore.getState().settings).toMatchObject({ piece_rate: 7, min_wage_rate: 24, piece_rates: [{ pieceRate: 7 }] });
  });

  it('what the manager saves meanwhile is not undone by the answer', async () => {
    let reply: (v: unknown) => void = () => undefined;
    vi.spyOn(storeSyncRepository, 'getSettings').mockReturnValue(new Promise(r => { reply = r; }) as never);
    const done = fetchOrchardData(useHarvestStore.getState, set, undefined, { catchUp: true });
    await vi.advanceTimersByTimeAsync(10);
    useHarvestStore.setState({ settings: { ...settings, piece_rate: 9 } as never });
    reply({ ...settings, piece_rate: 8 });
    await vi.advanceTimersByTimeAsync(5000);
    await done;
    expect(useHarvestStore.getState().settings).toMatchObject({ piece_rate: 9 });
  });
});

describe('HR moves a person to another team', () => {
  const person = (over: Row) => ({ picker_id: 'P1', name: 'TEST Ana', role: 'picker', status: 'active', team_leader_id: 'tl1', ...over });
  const catchUpWith = async (people: Row[]) => {
    vi.spyOn(storeSyncRepository, 'getPickersQuery').mockImplementation(() => query(() => people));
    await fetchOrchardData(useHarvestStore.getState, set, undefined, { catchUp: true });
    await vi.advanceTimersByTimeAsync(5000);
  };

  it('the roll call list of the team leader is read again, once', async () => {
    useHarvestStore.setState({ crew: [person({ id: 'p1' })] as never });
    const reread = vi.spyOn(queryClient, 'invalidateQueries');
    const rosters = () => reread.mock.calls.filter(c => c[0]?.queryKey?.[0] === queryKeys.pickers.all[0]).length;
    await catchUpWith([person({ id: 'p1', harness_number: '7' })]);
    expect(rosters()).toBe(0);
    await catchUpWith([person({ id: 'p1', team_leader_id: 'tl2' })]);
    expect(rosters()).toBe(1);
    await catchUpWith([person({ id: 'p1', team_leader_id: 'tl2' })]);
    expect(rosters()).toBe(1);
    // Alguien nuevo en el equipo, y alguien que se va
    await catchUpWith([person({ id: 'p2' })]);
    expect(rosters()).toBe(2);
    await catchUpWith([person({ id: 'p2', status: 'archived' })]);
    expect(rosters()).toBe(3);
    await catchUpWith([person({ id: 'p2', status: 'archived' })]);
    expect(rosters()).toBe(3);
  });
});

describe('phone or PC with the clock ahead', () => {
  it('asks from the time of the server: from its own, what the others sent never came in', async () => {
    // Una hora adelantado: el token dice las 02:00 + 1 h y aquí se guardó una hora más tarde
    const real = Date.parse(NOW);
    vi.setSystemTime(real + 3_600_000);
    const claims = btoa(JSON.stringify({ exp: real / 1000 + 3600 }));
    sessionStorage.setItem('harvestpro_tab_id', 'tab_1_a');
    localStorage.setItem('sb-harvestpro-auth-tab_1_a', JSON.stringify({
      access_token: `h.${claims}.s`, refresh_token: 'r', expires_in: 3600, expires_at: real / 1000 + 7200, user: { id: 'm1' },
    }));
    await fetchOrchardData(useHarvestStore.getState, set, undefined, { catchUp: true });
    await vi.advanceTimersByTimeAsync(5000);
    expect(Date.parse(useHarvestStore.getState().lastSyncAt!)).toBeLessThanOrEqual(real + 10_000);
    localStorage.removeItem('sb-harvestpro-auth-tab_1_a');
  });
});
