/**
 * Lo que se pudo leer y lo que no: con todo caído, cuadrilla, filas, bins y
 * bloques se quedaban vacíos y las pantallas decían «no hay nadie».
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const server = vi.hoisted(() => ({ down: false, orchardDown: false, bucketsDown: false, asked: [] as string[] }));
vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('@/services/dbCrypto', () => ({ initCrypto: vi.fn() }));
vi.mock('@/services/offline.service', () => ({ offlineService: { getPendingBuckets: vi.fn().mockResolvedValue([]) } }));
vi.mock('@/repositories/day-closure.repository', () => ({ dayClosureRepository: { getForDate: vi.fn().mockResolvedValue(null) } }));
const bad = { data: null, error: { code: '500', message: 'down' } };
vi.mock('@/services/bin.service', () => ({
    binService: { getBins: vi.fn(async () => { if (server.down) throw new Error('down'); return []; }) },
}));
vi.mock('@/repositories/orchard-map.repository', () => ({
    orchardMapRepository: {
        getActiveSeason: vi.fn(async () => (server.down ? bad : { data: [{ id: 's1', name: 'S' }], error: null })),
        getBlocks: vi.fn(async () => ({ data: [], error: null })),
        getBlockRows: vi.fn(async () => ({ data: [], error: null })),
    },
}));
vi.mock('@/services/supabase', () => {
    const channel = { topic: 'realtime:harvest-live-o1', state: 'joined', subscribe: () => channel, on: () => channel };
    const query = {
        select: () => query,
        eq: (col: string, v: string) => { if (col === 'id') server.asked.push(v); return query; },
        is: async () => (server.down ? bad : { data: [], error: null }),
        single: async () => (server.orchardDown ? bad : { data: { id: 'o1', name: 'T' }, error: null }),
    };
    return { supabase: { from: () => query, channel: () => channel, getChannels: () => [], removeChannel: vi.fn() } };
});
vi.mock('@/repositories/store-sync.repository', () => {
    const query = (rows: unknown[], down: () => boolean) => {
        const q: Record<string, unknown> = {
            then: (ok: (r: unknown) => unknown) => Promise.resolve(down() ? bad : { data: rows, error: null }).then(ok),
        };
        for (const m of ['is', 'gte', 'order', 'range']) q[m] = () => q;
        return q;
    };
    return {
        storeSyncRepository: {
            getFirstOrchard: vi.fn(async () => null),
            getSettings: vi.fn(async () => null),
            getPickersQuery: () => query([{ id: 'p1', picker_id: 'P1', name: 'Ana', role: 'picker', status: 'active' }], () => server.down),
            getBucketRecordsQuery: () => query([], () => server.down || server.bucketsDown),
            getAttendanceChanges: vi.fn(async () => []),
            getOpenShiftsElsewhere: vi.fn(async () => []),
            getPresenceToday: vi.fn(async () => []),
        },
    };
});

import { useHarvestStore } from './useHarvestStore';

const store = useHarvestStore.getState;
const load = () => store().fetchGlobalData('o1');

beforeEach(() => {
    Object.assign(server, { down: false, orchardDown: false, bucketsDown: false, asked: [] });
    useHarvestStore.setState({
        currentUser: { id: 'tl1', name: 'T', role: 'team_leader', orchard_id: 'o1' },
        orchard: null, crew: [], bucketRecords: [], rowAssignments: [], inventory: [], lastSyncAt: null, loadState: {},
    });
});
afterEach(() => vi.restoreAllMocks());

describe('what could be read of the orchard', () => {
    it('everything read: an empty list is really empty', async () => {
        await load();
        expect(store().loadState).toEqual({ team: 'ok', rows: 'ok', bins: 'ok', blocks: 'ok' });
    });

    it('nothing read yet: each part says it failed', async () => {
        server.down = true;
        await load();
        expect(store().crew).toEqual([]);
        expect(store().loadState).toEqual({ team: 'failed', rows: 'failed', bins: 'failed', blocks: 'failed' });
    });

    it('not even the orchard could be read: same', async () => {
        server.orchardDown = true;
        await load();
        expect(store().loadState).toEqual({ team: 'failed', rows: 'failed', bins: 'failed', blocks: 'failed' });
    });

    it('failing after a good read keeps the data, marked as the last one read', async () => {
        await load();
        server.down = true;
        await load();
        expect(store().crew).toHaveLength(1);
        expect(store().loadState).toEqual({ team: 'stale', rows: 'stale', bins: 'stale', blocks: 'stale' });
        server.down = false;
        await load();
        expect(store().loadState.team).toBe('ok');
    });

    it('people read but not the buckets of today: the team figures are not known', async () => {
        server.bucketsDown = true;
        await load();
        expect(store().crew).toHaveLength(1);
        expect(store().loadState.team).toBe('failed');
    });

    it('another orchard starts from zero, and nothing of this is kept in the browser', async () => {
        await load();
        useHarvestStore.setState({ orchard: { id: 'other' } });
        server.down = true;
        await load();
        expect(store().loadState.team).toBe('failed');
        expect(useHarvestStore.persist.getOptions().partialize?.(store())).not.toHaveProperty('loadState');
    });

    it('someone without an orchard has nothing to read', async () => {
        useHarvestStore.setState({ currentUser: { id: 'r1', name: 'R', role: 'runner', orchard_id: null } });
        await store().fetchGlobalData();
        expect(store().loadState.team).toBe('ok');
    });
});
