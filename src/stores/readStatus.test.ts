/**
 * ¿Se ha podido leer? Sin esto las pantallas del manager decían «0 cubetas»,
 * «no hay equipo» o «este huerto no tiene bloques» cuando el servidor no contestaba.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { server, blocks } = vi.hoisted(() => {
  const ok = { id: 'c', topic: 'x', state: 'joined', on: () => ok, subscribe: () => ok };
  return {
    server: { offline: false, bucketsDown: false, settingsDown: false, failOnce: false, settings: undefined as unknown, channel: ok },
    blocks: { getActiveSeason: vi.fn(), getBlocks: vi.fn(), getBlockRows: vi.fn() },
  };
});
vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('@/services/dbCrypto', () => ({ initCrypto: vi.fn() }));
vi.mock('@/services/offline.service', () => ({ offlineService: { getPendingBuckets: vi.fn().mockResolvedValue([]) } }));
vi.mock('@/repositories/day-closure.repository', () => ({ dayClosureRepository: { getForDate: vi.fn().mockResolvedValue(null) } }));
vi.mock('@/services/bin.service', () => ({ binService: { getBins: vi.fn().mockResolvedValue([]) } }));
vi.mock('@/repositories/orchard-map.repository', () => ({ orchardMapRepository: blocks }));
vi.mock('@/services/supabase', () => {
  const answer = () => (server.offline ? { data: null, error: { code: '', message: 'Failed to fetch' } } : { data: { id: 'o1', name: 'T' }, error: null });
  const query = { select: () => query, eq: () => query, order: () => query, is: () => Promise.resolve({ data: [], error: null }), single: () => Promise.resolve(answer()) };
  return { supabase: { from: () => query, channel: () => server.channel, getChannels: () => [], removeChannel: vi.fn() } };
});
vi.mock('@/repositories/store-sync.repository', () => {
  const query = (rows: { deleted_at?: string }[], down: () => boolean) => {
    let data = rows;
    const q = Object.assign({}, { then: (ok: (r: unknown) => unknown) => Promise.resolve(server.offline || down() ? { data: null, error: { message: 'x' } } : { data, error: null }).then(ok) }) as Record<string, unknown>;
    for (const m of ['gte', 'order', 'range']) q[m] = () => q;
    q.is = () => { data = data.filter(r => !r.deleted_at); return q; };
    return q;
  };
  return {
    storeSyncRepository: {
      getFirstOrchard: vi.fn().mockResolvedValue({ id: 'o1' }),
      getSettings: vi.fn(async () => { if (server.settingsDown) throw new Error('x'); return server.settings === undefined ? { piece_rate: 7, min_wage_rate: 23.95 } : server.settings; }),
      // Sin huerto el id va vacío y Postgres lo rechaza (no es un uuid)
      getPickersQuery: (orchardId: string) => query([{ id: 'p1', picker_id: 'P1', name: 'Ana', role: 'picker', status: 'active', daily_attendance: [] } as never], () => !orchardId),
      getBucketRecordsQuery: (orchardId: string) => query([{ id: 'b1', picker_id: 'p1' }, { id: 'b2', picker_id: 'p1', deleted_at: 'x' }] as never[], () => {
        const once = server.failOnce;
        server.failOnce = false;
        return server.bucketsDown || once || !orchardId;
      }),
      getAttendanceChanges: vi.fn().mockResolvedValue([]),
      getOpenShiftsElsewhere: vi.fn().mockResolvedValue([]),
      getPresenceToday: vi.fn().mockResolvedValue([]),
    },
  };
});

import { useHarvestStore } from './useHarvestStore';
import { storeSyncRepository } from '@/repositories/store-sync.repository';
import { defaultSettings } from './slices/settingsSlice';

const store = useHarvestStore.getState;
const block = { id: 'k1', name: 'A', total_rows: 2, start_row: 1, color_code: null, status: 'active' };

beforeEach(() => {
  Object.assign(server, { offline: false, bucketsDown: false, settingsDown: false, failOnce: false, settings: undefined });
  blocks.getActiveSeason.mockResolvedValue({ data: [{ id: 's1', name: 'S' }], error: null });
  blocks.getBlocks.mockResolvedValue({ data: [block], error: null });
  blocks.getBlockRows.mockResolvedValue({ data: [{ block_id: 'k1', row_number: 1, variety: 'Lapins', target_buckets: 80 }], error: null });
  useHarvestStore.setState({ orchard: null, crew: [], bucketRecords: [], buckets: [], lastSyncAt: null, orchardBlocks: [], rowTargets: {}, dataStatus: 'loading', blocksStatus: 'loading', settings: defaultSettings });
});

describe('dataStatus: people, buckets and pay settings of the orchard', () => {
  it('starts as not read yet and is ok once everything came', async () => {
    expect(store().dataStatus).toBe('loading');
    await store().fetchGlobalData('o1');
    expect(store().dataStatus).toBe('ok');
    expect(store().bucketRecords).toHaveLength(1);
  });

  it('nothing answered: failed, and ok again when it works', async () => {
    server.offline = true;
    await store().fetchGlobalData('o1');
    expect(store().dataStatus).toBe('failed');
    server.offline = false;
    await store().fetchGlobalData('o1');
    expect(store().dataStatus).toBe('ok');
  });

  it('people came but not the buckets: failed (0 buckets would be false)', async () => {
    server.bucketsDown = true;
    await store().fetchGlobalData('o1');
    expect(store().crew).toHaveLength(1);
    expect(store().dataStatus).toBe('failed');
  });

  it('the simple load used after a failure does not bring back deleted buckets', async () => {
    server.failOnce = true;
    await store().fetchGlobalData('o1');
    expect(store().bucketRecords.map(b => b.id)).toEqual(['b1']);
    expect(store().dataStatus).toBe('ok');
  });

  it('pay settings not read: failed, and the last known prices stay', async () => {
    useHarvestStore.setState(s => ({ settings: { ...s.settings, piece_rate: 8.25 } }));
    server.settingsDown = true;
    await store().fetchGlobalData('o1');
    expect(store().settings.piece_rate).toBe(8.25);
    expect(store().crew).toHaveLength(1);
    expect(store().dataStatus).toBe('failed');
  });

  it('only today\'s prices not read: the last known ones of this orchard stay (not "no variety prices"), and it is failed', async () => {
    const rates = [
      { orchardId: 'o1', variety: null, effectiveDate: '2026-01-01', pieceRate: 8.25 },
      { orchardId: 'o1', variety: 'Lapins', effectiveDate: '2026-01-01', pieceRate: 9.5 },
    ];
    server.settings = { piece_rate: 6.5, min_wage_rate: 25, piece_rates: null };
    useHarvestStore.setState(s => ({ orchard: { id: 'o1' }, settings: { ...s.settings, piece_rate: 8.25, piece_rates: rates } }));
    await store().fetchGlobalData('o1');
    expect(store().settings).toMatchObject({ piece_rate: 8.25, piece_rates: rates, min_wage_rate: 25 });
    expect(store().dataStatus).toBe('failed');
  });

  it('prices never read: the stored general price, without pretending there are no variety prices', async () => {
    server.settings = { piece_rate: 6.8, min_wage_rate: 23.95, piece_rates: null };
    await store().fetchGlobalData('o1');
    expect(store().settings.piece_rate).toBe(6.8);
    expect(store().settings.piece_rates).toBeUndefined();
    expect(store().dataStatus).toBe('failed');
  });

  it.each([['not read', true, 'failed'], ['not set up yet', false, 'ok']] as const)(
    'another orchard whose settings are %s: not the prices and targets of the previous one',
    async (_, down, status) => {
      const rates = [{ orchardId: 'o0', variety: null, effectiveDate: '2026-01-01', pieceRate: 12 }];
      useHarvestStore.setState({ orchard: { id: 'o0' }, settings: { ...defaultSettings, piece_rate: 12, target_tons: 7, piece_rates: rates } });
      server.settingsDown = down;
      server.settings = null;
      await store().fetchGlobalData('o1');
      expect(store().settings).toEqual(defaultSettings);
      expect(store().dataStatus).toBe(status);
    });

  it('a company without any orchard yet: there is nothing to read, so nothing failed', async () => {
    vi.mocked(storeSyncRepository.getFirstOrchard).mockResolvedValueOnce(null);
    await store().fetchGlobalData();
    expect(store().orchard).toBeNull();
    expect(store().dataStatus).toBe('ok');
    expect(store().blocksStatus).toBe('ok');
  });
});

describe('blocksStatus: blocks and rows of the map', () => {
  it('ok with blocks, ok without a season (the orchard really has none)', async () => {
    await store().fetchBlocks('o1');
    expect(store().blocksStatus).toBe('ok');
    expect(store().rowTargets).toEqual({ 1: 80 });
    blocks.getActiveSeason.mockResolvedValue({ data: [], error: null });
    await store().fetchBlocks('o1');
    expect(store().blocksStatus).toBe('ok');
    expect(store().orchardBlocks).toEqual([]);
  });

  it.each(['getActiveSeason', 'getBlocks', 'getBlockRows'] as const)('%s fails: failed, and what was loaded stays', async which => {
    await store().fetchBlocks('o1');
    blocks[which].mockResolvedValue({ data: null, error: { message: 'x' } });
    await store().fetchBlocks('o1');
    expect(store().blocksStatus).toBe('failed');
    expect(store().orchardBlocks).toHaveLength(1);
    expect(store().orchardBlocks[0].rowVarieties).toEqual({ 1: 'Lapins' });
    expect(store().rowTargets).toEqual({ 1: 80 });
  });

  it('another orchard is loaded: the blocks of the previous one do not stay', async () => {
    useHarvestStore.setState({ orchard: { id: 'o0' }, orchardBlocks: [{ id: 'old' } as never], rowTargets: { 9: 1 } });
    blocks.getActiveSeason.mockResolvedValue({ data: null, error: { message: 'x' } });
    await store().fetchGlobalData('o1');
    expect(store().orchardBlocks).toEqual([]);
    expect(store().rowTargets).toEqual({});
    expect(store().blocksStatus).toBe('failed');
  });
});
