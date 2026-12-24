/**
 * Lote de pegatinas: primero al móvil (una sola escritura con todas), después un
 * solo cálculo. Antes cada pegatina recalculaba a toda la plantilla antes de
 * guardarse: con 20 pasaban varios segundos sin nada guardado, y si el móvil
 * cerraba la app en ese momento se perdía el lote entero.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('@/services/dbCrypto', async importOriginal => ({
  ...(await importOriginal<typeof import('@/services/dbCrypto')>()),
  encryptRecord: vi.fn(async (_table: string, r: object) => ({ ...r })),
  decryptRecord: vi.fn(async (_table: string, r: object) => r),
}));

import { useHarvestStore } from './useHarvestStore';
import { offlineService } from '@/services/offline.service';
import { encryptRecord } from '@/services/dbCrypto';
import { db } from '@/services/db';

const store = useHarvestStore.getState;
const scan = (i: number) => ({ picker_id: `p${i}`, quality_grade: 'A' as const, timestamp: '2026-04-15T02:00:00.000Z', orchard_id: 'o1' });
const batch = (n: number) => Array.from({ length: n }, (_, i) => scan(i));
/** Cubetas ya guardadas en el móvil en el momento de cada recálculo */
let storedAtRecalc: Promise<number>[] = [];

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.mocked(encryptRecord).mockImplementation(async (_table, r) => ({ ...r }));
  await db.bucket_queue.clear();
  storedAtRecalc = [];
  useHarvestStore.setState({
    buckets: [], clockSkew: 0, currentUser: { id: 'r1', name: 'R', role: 'runner' },
    crew: Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, picker_id: `P${i}`, name: `T${i}`, role: 'picker', status: i === 29 ? 'archived' : 'active', checked_in_today: true })) as never,
    recalculateIntelligence: () => { storedAtRecalc.push(db.bucket_queue.count()); },
  });
});

describe('addBuckets', () => {
  it('saves the whole batch in one write, and only then recalculates, once', async () => {
    const bulkPut = vi.spyOn(db.bucket_queue, 'bulkPut');
    const saving = store().addBuckets(batch(20));
    expect(store().buckets.map(b => b.picker_id)).toEqual(batch(20).map(b => b.picker_id).reverse()); // en pantalla ya
    expect(storedAtRecalc).toHaveLength(0);
    expect(await saving).toEqual(Array(20).fill(true));
    expect(bulkPut).toHaveBeenCalledTimes(1);
    expect(await Promise.all(storedAtRecalc)).toEqual([20]);
    const rows = await offlineService.getPendingBuckets();
    expect(new Set(rows.map(r => r.id))).toEqual(new Set(store().buckets.map(b => b.id)));
    expect(rows.every(r => r.scanned_by === 'r1' && r.synced === 0)).toBe(true);
  });

  it('nothing could be stored: says so for every sticker and none stays on screen', async () => {
    vi.spyOn(db.bucket_queue, 'bulkPut').mockRejectedValue(new Error('QuotaExceededError'));
    vi.spyOn(db.bucket_queue, 'put').mockRejectedValue(new Error('QuotaExceededError'));
    expect(await store().addBuckets(batch(3))).toEqual([false, false, false]);
    expect(store().buckets).toHaveLength(0);
    expect(storedAtRecalc).toHaveLength(1);
  });

  it('one sticker that cannot be stored does not take the others with it', async () => {
    vi.spyOn(db.bucket_queue, 'bulkPut').mockRejectedValue(new Error('DataCloneError'));
    const put = db.bucket_queue.put.bind(db.bucket_queue);
    vi.spyOn(db.bucket_queue, 'put').mockImplementation(((r: { picker_id: string }) =>
      r.picker_id === 'p1' ? Promise.reject(new Error('DataCloneError')) : put(r as never)) as never);
    expect(await store().addBuckets(batch(3))).toEqual([true, false, true]);
    expect(store().buckets.map(b => b.picker_id)).toEqual(['p2', 'p0']);
  });

  it('a sticker that cannot be encrypted is stored anyway, like before', async () => {
    vi.mocked(encryptRecord).mockRejectedValueOnce(new Error('no key'));
    expect(await store().addBuckets(batch(2))).toEqual([true, true]);
    expect(await db.bucket_queue.count()).toBe(2);
  });

  it('refuses a person who left, and saves the rest', async () => {
    expect(await store().addBuckets([scan(0), scan(29), scan(1)])).toEqual([true, false, true]);
    expect(await db.bucket_queue.count()).toBe(2);
  });

  it('a bucket uploaded while its batch was being written ends as uploaded', async () => {
    const saving = store().addBuckets(batch(2));
    const [last] = store().buckets;
    store().markAsSynced(last.id); // el servidor contestó antes que IndexedDB
    await saving;
    await offlineService.whenWritten(last.id);
    await vi.waitFor(async () => expect((await db.bucket_queue.get(last.id))?.synced).toBe(1));
  });

  it('a failing recalculation never turns a saved bucket into "not saved"', async () => {
    useHarvestStore.setState({ recalculateIntelligence: () => { throw new Error('boom'); } });
    expect(await store().addBucket(scan(0))).toBe(true);
    expect(await db.bucket_queue.count()).toBe(1);
  });
});
