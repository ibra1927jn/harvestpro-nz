/**
 * Datos que llegan en vivo: la cubeta o el fichaje entra en el store al momento,
 * pero el cálculo de pago y avisos de toda la plantilla va agrupado. Antes se
 * repetía entero por cada cubeta y un runner que volvía a tener cobertura
 * congelaba las pantallas de todo el huerto.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Handler = (payload: unknown) => void;
const { handlers, channel } = vi.hoisted(() => {
  const handlers = new Map<string, Handler>();
  const channel = {
    topic: 'realtime:harvest-live-o1',
    state: 'joined',
    on: (_type: string, filter: { table: string }, fn: Handler) => { handlers.set(filter.table, fn); return channel; },
    subscribe: () => channel,
  };
  return { handlers, channel };
});
vi.mock('@/services/supabase', () => ({
  supabase: { channel: () => channel, getChannels: () => [], removeChannel: vi.fn() },
}));
vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { useHarvestStore } from './useHarvestStore';
import { setupRealtimeSubscriptions, type StoreSetter } from './storeSync';
import { LIVE_RECALC_MS } from './liveRecalculation';
import { todayNZST } from '@/utils/nzst';

const store = useHarvestStore.getState;
let runs = 0;
const bucket = (i: number) => ({ eventType: 'INSERT', new: { id: `b${i}`, picker_id: 'p1', orchard_id: 'o1', quality_grade: 'A', scanned_at: new Date().toISOString() } });
const live = (table: string, payload: unknown) => handlers.get(table)!(payload);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-04-15T02:00:00.000Z') });
  channel.state = 'joined';
  useHarvestStore.setState({
    orchard: { id: 'o1' }, currentUser: { id: 'm1', name: 'M', role: 'manager' }, bucketRecords: [], buckets: [],
    crew: [{ id: 'p1', picker_id: 'P1', name: 'Ana', role: 'picker', status: 'active', check_in: '2026-04-14T22:00:00.000Z', checked_in_today: true }] as never,
  });
  const real = store().recalculateIntelligence;
  runs = 0;
  useHarvestStore.setState({ recalculateIntelligence: () => { runs++; real(); } });
  setupRealtimeSubscriptions('o1', store, useHarvestStore.setState as StoreSetter);
  return () => useHarvestStore.setState({ recalculateIntelligence: real });
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

describe('live events', () => {
  it('a burst of 50 buckets is stored at once and recalculated once, with every bucket counted', () => {
    for (let i = 0; i < 50; i++) live('bucket_records', bucket(i));
    expect(store().bucketRecords).toHaveLength(50); // el llenado del bin lee esta lista
    expect(runs).toBe(0);
    vi.advanceTimersByTime(LIVE_RECALC_MS);
    expect(runs).toBe(1);
    expect(store().stats.totalBuckets).toBe(50);
  });

  it('events that keep coming recalculate at most once per interval, and the last one always counts', () => {
    expect(LIVE_RECALC_MS).toBeGreaterThanOrEqual(250);
    expect(LIVE_RECALC_MS).toBeLessThanOrEqual(500);
    for (let i = 0; i < 40; i++) { live('bucket_records', bucket(i)); vi.advanceTimersByTime(50); } // 2 s seguidos
    expect(runs).toBeGreaterThan(0);
    expect(runs).toBeLessThanOrEqual(Math.ceil(2000 / LIVE_RECALC_MS));
    vi.advanceTimersByTime(LIVE_RECALC_MS);
    expect(store().stats.totalBuckets).toBe(40);
  });

  it('a bucket of this phone counts while it waits, and no longer once the server refuses it', () => {
    const scanned = { id: 'b1', picker_id: 'p1', orchard_id: 'o1', quality_grade: 'A' as const, timestamp: new Date().toISOString(), synced: false };
    useHarvestStore.setState({ buckets: [scanned] });
    store().recalculateIntelligence();
    expect(store().stats.totalBuckets).toBe(1);
    store().markAsFailed('b1', 'DAY_CLOSED');
    store().recalculateIntelligence();
    expect(store().stats.totalBuckets).toBe(0);
    expect(store().payroll.totalPiece).toBe(0);
  });

  it('clock-ins change the person at once and share the same recalculation', () => {
    const shift = { id: 's1', picker_id: 'p1', orchard_id: 'o1', date: todayNZST(), check_in: '2026-04-14T20:00:00.000Z', check_out: null };
    live('daily_attendance', { eventType: 'UPDATE', new: shift });
    live('bucket_records', bucket(1));
    expect(store().crew[0].check_in).toBe('2026-04-14T20:00:00.000Z');
    vi.advanceTimersByTime(LIVE_RECALC_MS);
    expect(runs).toBe(1);
    expect(store().crew[0]).toMatchObject({ hours: 6, total_buckets_today: 1 });
  });

  it('does not touch the store after changing orchard or closing the session', () => {
    live('bucket_records', bucket(1));
    useHarvestStore.setState({ orchard: { id: 'o2' } });
    vi.advanceTimersByTime(LIVE_RECALC_MS * 2);
    expect(runs).toBe(0);

    useHarvestStore.setState({ orchard: { id: 'o1' } });
    live('bucket_records', bucket(2));
    channel.state = 'leaving'; // cerrar sesión corta los canales y después borra lo guardado
    vi.advanceTimersByTime(LIVE_RECALC_MS * 2);
    expect(runs).toBe(0);
  });
});

describe('locking the phone', () => {
  it('counts the last live bucket before the channel is cut', async () => {
    vi.useRealTimers(); // IndexedDB simulado necesita temporizadores de verdad
    await store().fetchGlobalData(); // registra el aviso de pantalla oculta
    useHarvestStore.setState({ orchard: { id: 'o1' } });
    runs = 0;
    live('bucket_records', bucket(1));
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    expect(runs).toBe(1);
    expect(store().stats.totalBuckets).toBe(1);
  });
});
