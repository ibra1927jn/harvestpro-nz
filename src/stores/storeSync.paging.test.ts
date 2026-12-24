/**
 * La plantilla de la empresa se lee entera: PostgREST da como mucho 1000 filas
 * por petición, y con más gente los que quedaban fuera no salían en el equipo ni
 * se podían fichar o escanear, sin ningún aviso. Y mientras se leen las páginas
 * siguen llegando escaneos: ninguno puede salir dos veces.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const server = vi.hoisted(() => ({ people: [] as { id: string; updated_at: string }[], buckets: [] as { id: string; picker_id: string; orchard_id: string; quality_grade: string; scanned_at: string }[], afterPage: null as (() => void) | null, brokenDelta: false }));

vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('@/services/bin.service', () => ({ binService: { getBins: vi.fn().mockResolvedValue([]) } }));
vi.mock('@/services/supabase', () => {
  const channel = { on: () => channel, subscribe: () => channel };
  const query = { select: () => query, eq: () => query, order: () => query, is: () => Promise.resolve({ data: [], error: null }), single: () => Promise.resolve({ data: { id: 'o1', name: 'T' }, error: null }) };
  return { supabase: { from: () => query, channel: () => channel, getChannels: () => [], removeChannel: vi.fn() } };
});
vi.mock('@/repositories/store-sync.repository', () => {
  /** Consulta de PostgREST: 1000 filas como máximo, con o sin .range() */
  const query = (rows: () => { updated_at?: string }[], afterPage?: () => void) => {
    let from = 0, to = 999, since = '';
    const page = async () => {
      const data = rows().filter(r => (r.updated_at ?? '') >= since).slice(from, Math.min(to + 1, from + 1000));
      afterPage?.();
      return { data, error: null };
    };
    const q = { then: (ok: (r: unknown) => unknown, fail?: (e: unknown) => unknown) => page().then(ok, fail) } as Record<string, unknown>;
    q.range = (a: number, b: number) => { from = a; to = b; return q; };
    q.gte = (_col: string, v: string) => { since = v; return q; };
    for (const m of ['is', 'order']) q[m] = () => q;
    return q;
  };
  return {
    storeSyncRepository: {
      getSettings: vi.fn().mockResolvedValue({ piece_rate: 6.5, min_wage_rate: 23.95 }),
      getPickersQuery: () => query(() => server.people.map(p => ({ ...p, picker_id: p.id, name: p.id, role: 'picker', status: 'active', orchard_id: 'o1', daily_attendance: [] }))),
      getBucketRecordsQuery: () => query(() => { if (server.brokenDelta) { server.brokenDelta = false; throw new Error('timeout'); } return [...server.buckets].sort((a, b) => (a.scanned_at < b.scanned_at ? 1 : -1)); }, () => server.afterPage?.()),
      getAttendanceChanges: vi.fn().mockResolvedValue([]),
      getOpenShiftsElsewhere: vi.fn().mockResolvedValue([]),
      getPresenceToday: vi.fn().mockResolvedValue([]),
    },
  };
});

import { useHarvestStore } from './useHarvestStore';

const crowd = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${String(i).padStart(5, '0')}`, updated_at: '2020-01-01T00:00:00Z' }));
const crewSize = () => new Set(useHarvestStore.getState().crew.map(p => p.id)).size;

beforeEach(() => {
  Object.assign(server, { people: crowd(1250), buckets: [], afterPage: null, brokenDelta: false });
  useHarvestStore.setState({ orchard: null, crew: [], bucketRecords: [], lastSyncAt: null });
});

describe('a company with more than 1000 people', () => {
  it('the whole crew is loaded', async () => {
    await useHarvestStore.getState().fetchGlobalData('o1');
    expect(crewSize()).toBe(1250);
  });

  it('also with the simple load that is used when the normal one fails', async () => {
    server.brokenDelta = true;
    await useHarvestStore.getState().fetchGlobalData('o1');
    expect(crewSize()).toBe(1250);
  });

  it('and more than 1000 people changed at once (an import) reach a phone that was already open', async () => {
    server.people = crowd(5);
    await useHarvestStore.getState().fetchGlobalData('o1');
    expect(crewSize()).toBe(5);
    server.people = crowd(1250).map(p => ({ ...p, updated_at: new Date().toISOString() }));
    await useHarvestStore.getState().fetchGlobalData();
    expect(crewSize()).toBe(1250);
  });
});

describe('scans that arrive while the day is being read', () => {
  it('no bucket is counted twice', async () => {
    const now = Date.now();
    const scan = (n: number, agoMs: number) => ({ id: `b${n}`, picker_id: 'p00001', orchard_id: 'o1', quality_grade: 'A', scanned_at: new Date(now - agoMs).toISOString() });
    server.buckets = Array.from({ length: 1800 }, (_, i) => scan(i, 60_000 + i));
    server.afterPage = () => { server.afterPage = null; server.buckets.push(scan(5000, 10), scan(5001, 5)); };
    await useHarvestStore.getState().fetchGlobalData('o1');
    const ids = useHarvestStore.getState().bucketRecords.map(b => b.id);
    expect(ids).toHaveLength(new Set(ids).size);
  });
});
