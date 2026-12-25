/**
 * Cubetas que el manager corrige (correct_buckets): los demás móviles se enteran.
 *  · movida a otra persona o devuelta: por el canal en vivo;
 *  · quitada de la paga: runner, calidad y logística no pueden leer las borradas (RLS), ni
 *    por el canal ni en el delta; se les dice solo qué ids sobran, con la presencia.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

type Handler = (payload: unknown) => void;
const handlers: Array<{ filter: Record<string, string>; fn: Handler }> = [];
const getBucketsTakenOut = vi.fn();

vi.mock('@/services/supabase', () => {
    const channel = {
        on: vi.fn((_type: string, filter: Record<string, string>, fn: Handler) => { handlers.push({ filter, fn }); return channel; }),
        subscribe: vi.fn(),
    };
    return { supabase: { channel: vi.fn(() => channel), getChannels: vi.fn(() => []), removeChannel: vi.fn() } };
});
vi.mock('@/repositories/store-sync.repository', () => ({
    storeSyncRepository: {
        getPresenceToday: vi.fn(async () => []),
        getBucketsTakenOut: (...a: unknown[]) => getBucketsTakenOut(...a),
    },
}));
vi.mock('@/utils/nzst', async importOriginal => ({
    ...(await importOriginal<typeof import('@/utils/nzst')>()),
    todayNZST: () => '2026-10-23',
}));

import { PRESENCE_REFRESH_MS, dropTakenOut, setupRealtimeSubscriptions, type StoreGetter, type StoreSetter } from './storeSync';
import type { HarvestStoreState } from './storeTypes';

function makeStore(initial: Partial<HarvestStoreState>) {
    let state = { recalculateIntelligence: vi.fn(), loadState: {}, crew: [], buckets: [], orchard: { id: 'o1' }, ...initial } as unknown as HarvestStoreState;
    const get: StoreGetter = () => state;
    const set: StoreSetter = partial => { state = { ...state, ...(typeof partial === 'function' ? partial(state) : partial) }; };
    return { get, set, state: () => state };
}
const record = (id: string, over: Record<string, unknown> = {}) =>
    ({ id, picker_id: 'ana', orchard_id: 'o1', scanned_at: '2026-10-22T20:00:00Z', deleted_at: null, ...over }) as unknown as HarvestStoreState['bucketRecords'][number];
const scan = (id: string, synced: boolean) => ({ id, picker_id: 'ANA', synced }) as unknown as HarvestStoreState['buckets'][number];
const as = (role: string) => ({ currentUser: { id: 'u1', name: 'U', role } }) as unknown as Partial<HarvestStoreState>;

beforeEach(() => { handlers.length = 0; getBucketsTakenOut.mockReset().mockResolvedValue([]); });

describe('a bucket corrected by the manager reaches the other phones', () => {
    const live = (store: ReturnType<typeof makeStore>) => {
        setupRealtimeSubscriptions('o1', store.get, store.set);
        return handlers.find(h => h.filter.table === 'bucket_records')!;
    };

    it('moved to another person: it changes owner, it is not added twice', () => {
        const store = makeStore({ bucketRecords: [record('b1'), record('b2')] });
        const sub = live(store);
        expect(sub.filter.event).toBe('*');
        sub.fn({ eventType: 'UPDATE', new: record('b1', { picker_id: 'ben' }) });
        expect(store.state().bucketRecords.map(b => [b.id, b.picker_id])).toEqual([['b1', 'ben'], ['b2', 'ana']]);
    });

    it('taken out of the pay, for whoever may read it: it leaves; put back: it returns', () => {
        const store = makeStore({ bucketRecords: [record('b1')] });
        const sub = live(store);
        sub.fn({ eventType: 'UPDATE', new: record('b1', { deleted_at: '2026-10-22T21:00:00Z' }) });
        expect(store.state().bucketRecords).toEqual([]);
        sub.fn({ eventType: 'UPDATE', new: record('b1') });
        expect(store.state().bucketRecords.map(b => b.id)).toEqual(['b1']);
    });

    it('a correction of another day does not enter today, and a deletion without data is ignored', () => {
        const store = makeStore({ bucketRecords: [record('b1')] });
        const sub = live(store);
        sub.fn({ eventType: 'UPDATE', new: record('old', { scanned_at: '2026-10-20T20:00:00Z' }) });
        sub.fn({ eventType: 'DELETE', new: {}, old: { id: 'b1' } });
        expect(store.state().bucketRecords.map(b => b.id)).toEqual(['b1']);
    });
});

describe('a bucket taken out of the pay, for who cannot read it', () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    it('leaves the counts and the bin of the runner within a minute; what has not been sent yet stays', async () => {
        getBucketsTakenOut.mockResolvedValue(['b1', 'b3']);
        const store = makeStore({ ...as('runner'), bucketRecords: [record('b1'), record('b2')], buckets: [scan('b1', true), scan('b2', true), scan('b3', false)] });
        setupRealtimeSubscriptions('o1', store.get, store.set);
        await vi.advanceTimersByTimeAsync(PRESENCE_REFRESH_MS + 10);
        expect(getBucketsTakenOut).toHaveBeenCalledWith('o1');
        expect(store.state().bucketRecords.map(b => b.id)).toEqual(['b2']);
        expect(store.state().buckets.map(b => b.id)).toEqual(['b2', 'b3']);
        expect(store.state().recalculateIntelligence).toHaveBeenCalled();
    });

    it('nothing taken out here: the same lists, no work', async () => {
        getBucketsTakenOut.mockResolvedValue(['other']);
        const bucketRecords = [record('b1')];
        const store = makeStore({ ...as('logistics'), bucketRecords });
        await dropTakenOut(store.get, store.set, 'o1');
        expect(store.state().bucketRecords).toBe(bucketRecords);
        expect(store.state().recalculateIntelligence).not.toHaveBeenCalled();
    });

    it('no signal, or a server without the function yet: everything stays', async () => {
        getBucketsTakenOut.mockRejectedValue({ code: 'PGRST202', message: 'Could not find the function' });
        const bucketRecords = [record('b1')];
        const store = makeStore({ ...as('runner'), bucketRecords });
        await dropTakenOut(store.get, store.set, 'o1');
        expect(store.state().bucketRecords).toBe(bucketRecords);
    });

    it('the office reads them itself: it does not ask', async () => {
        for (const role of ['manager', 'admin', 'hr_admin', 'payroll_admin']) await dropTakenOut(...(({ get, set }) => [get, set, 'o1'] as const)(makeStore(as(role))));
        expect(getBucketsTakenOut).not.toHaveBeenCalled();
    });
});
