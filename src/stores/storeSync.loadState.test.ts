/**
 * Lo que se pudo leer y lo que no: con todo caído, cuadrilla, filas, bins y
 * bloques se quedaban vacíos y las pantallas decían «no hay nadie».
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const server = vi.hoisted(() => ({ down: false, orchardDown: false, bucketsDown: false, presenceDown: false, buckets: [] as unknown[], asked: [] as string[], order: [] as string[] }));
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
        order: (col: string) => { server.order.push(col); return query; },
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
            getBucketRecordsQuery: () => query(server.buckets, () => server.down || server.bucketsDown),
            getAttendanceChanges: vi.fn(async () => []),
            getOpenShiftsElsewhere: vi.fn(async () => []),
            getPresenceToday: vi.fn(async () => { if (server.down || server.presenceDown) throw new Error('down'); return []; }),
        },
    };
});

import { noteSavedCopies } from '@/services/savedCopy';
import * as storedSession from '@/services/storedSession';
import { useHarvestStore } from './useHarvestStore';

/** El service worker contestó esta tabla con su copia, sin llegar al servidor */
const servedFromCopy = (table: string, at = Date.now() - 3_600_000) =>
    noteSavedCopies(async () => new Response('[]', { headers: { 'x-hp-stored-at': String(at) } }))(`https://x.supabase.co/rest/v1/${table}`);
const servedByServer = (table: string) => noteSavedCopies(async () => new Response('[]'))(`https://x.supabase.co/rest/v1/${table}`);

const store = useHarvestStore.getState;
const load = () => store().fetchGlobalData('o1');

beforeEach(() => {
    Object.assign(server, { down: false, orchardDown: false, bucketsDown: false, presenceDown: false, buckets: [], asked: [], order: [] });
    useHarvestStore.setState({
        currentUser: { id: 'tl1', name: 'T', role: 'team_leader', orchard_id: 'o1' },
        orchard: null, crew: [], bucketRecords: [], rowAssignments: [], inventory: [], lastSyncAt: null, loadState: {},
    });
});
afterEach(() => vi.restoreAllMocks());

describe('what could be read of the orchard', () => {
    it('everything read: an empty list is really empty', async () => {
        await load();
        expect(store().loadState).toEqual({ team: 'ok', rows: 'ok', bins: 'ok', blocks: 'ok', presence: 'ok' });
    });

    it('the rows come in the same order on every phone: who has several takes the first one', async () => {
        await load();
        expect(server.order).toEqual(['assigned_at', 'row_number']);
    });

    it('nothing read yet: each part says it failed', async () => {
        server.down = true;
        await load();
        expect(store().crew).toEqual([]);
        expect(store().loadState).toEqual({ team: 'failed', rows: 'failed', bins: 'failed', blocks: 'failed', presence: 'failed' });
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
        expect(store().loadState).toEqual({ team: 'stale', rows: 'stale', bins: 'stale', blocks: 'stale', presence: 'failed' });
        server.down = false;
        await load();
        expect(store().loadState.team).toBe('ok');
    });

    it('answered with the copy of the service worker: it is the last one read, and what came after it is asked for', async () => {
        const at = Date.now() - 60_000;
        await servedFromCopy('pickers', at);
        await servedFromCopy('row_assignments', at);
        await load();
        expect(store().loadState).toMatchObject({ team: 'stale', rows: 'stale', bins: 'ok' });
        // Con la hora de ahora, al volver la señal se perdía lo de ese rato
        expect(store().lastSyncAt).toBe(new Date(at).toISOString());
        await servedByServer('pickers');
        await servedByServer('row_assignments');
        await load();
        expect(store().loadState).toMatchObject({ team: 'ok', rows: 'ok' });
    });

    it('the copy is dated with the clock of the phone: if it runs ahead, that is taken off', async () => {
        vi.spyOn(storedSession, 'phoneAheadBy').mockReturnValue(3_600_000);
        const at = Date.now() - 60_000;
        await servedFromCopy('pickers', at);
        await load();
        await servedByServer('pickers');
        expect(store().lastSyncAt).toBe(new Date(at - 3_600_000).toISOString());
    });

    it('slow network: when the team counts as read, the buckets of each one are already there', async () => {
        server.buckets = [{ id: 'b1', picker_id: 'p1', orchard_id: 'o1', scanned_at: new Date().toISOString() }];
        const seen: unknown[] = [];
        const stop = useHarvestStore.subscribe(s => { if (s.loadState.team === 'ok') seen.push(s.crew[0]?.total_buckets_today); });
        await load();
        stop();
        expect(seen[0]).toBe(1);
    });

    it('people read but not the buckets of today: the team figures are not known', async () => {
        server.bucketsDown = true;
        await load();
        expect(store().crew).toHaveLength(1);
        expect(store().loadState.team).toBe('failed');
    });

    it('people read but not who is checked in (runner, QC): that part is not known', async () => {
        server.presenceDown = true;
        await load();
        expect(store().loadState).toMatchObject({ team: 'ok', presence: 'failed' });
        server.presenceDown = false;
        await load();
        expect(store().loadState.presence).toBe('ok');
        // Leída antes, pero la plantilla se vuelve a bajar entera y viene sin fichajes: no queda copia que enseñar
        server.presenceDown = true;
        useHarvestStore.setState({ lastSyncAt: null });
        await load();
        expect(store().loadState).toMatchObject({ team: 'ok', presence: 'failed' });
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
