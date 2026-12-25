/**
 * Lo que el servidor no aceptó se puede volver a enviar desde el móvil donde se hizo
 * (p. ej. el día estaba cerrado y el manager lo reabrió), con IndexedDB real.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';

// El reintento automático (15 s) no puede dispararse en mitad de un test
vi.hoisted(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });

const { session, dispatch } = vi.hoisted(() => ({ session: { id: 'u-lead' }, dispatch: vi.fn() }));
vi.mock('./dispatchItem', () => ({ dispatchSyncItem: dispatch }));
vi.mock('../supabase', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { user: { id: session.id } } } }) } },
}));
vi.mock('@/stores/useHarvestStore', () => ({ useHarvestStore: { getState: () => ({ currentUser: { id: session.id, name: 'Lena Lead', role: 'team_leader' } }) } }));
vi.mock('@/config/analytics', () => ({ analytics: { trackSync: vi.fn(), trackDLQError: vi.fn(), trackConflictResolved: vi.fn() } }));
vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { db, type QueuedSyncItem } from '../db';
import { syncService } from '../sync.service';
import { SyncRejectedError } from './rejectedError';

const T0 = Date.parse('2026-12-17T18:30:00Z');
const item = (id: string, minute: number, extra: Partial<QueuedSyncItem> = {}): QueuedSyncItem => ({
  id, type: 'ATTENDANCE', payload: { picker_id: 'ana', action: 'check_in' }, timestamp: T0 + minute * 60_000, retryCount: 0,
  owner_id: 'u-lead', owner_name: 'Lena Lead', ...extra,
});
const refuse = (reason: string) => dispatch.mockRejectedValue(new SyncRejectedError(reason));
const sent = () => dispatch.mock.calls.map(([i]) => (i as QueuedSyncItem).id);

beforeEach(async () => {
  session.id = 'u-lead';
  dispatch.mockReset().mockResolvedValue(true);
  await Promise.all([db.sync_queue.clear(), db.dead_letter_queue.clear(), db.sync_conflicts.clear()]);
});
afterEach(() => { vi.restoreAllMocks(); });

describe('try again what the server did not accept', () => {
  it('is sent again as it was: same person, same moment, same version of the record', async () => {
    const original = item('a1', 0, { updated_at: '2026-12-17T18:00:00+00:00' });
    await db.sync_queue.put(original);
    refuse('DAY_CLOSED: this day is closed');
    await syncService.processQueue();
    expect(await syncService.getDeadLetters()).toMatchObject([{ id: 'a1', madeAt: T0, personId: 'ana' }]);

    dispatch.mockReset().mockResolvedValue(true); // el manager reabrió el día
    expect(await syncService.retryDeadLetters('u-lead', ['a1'])).toBe(1);

    expect(dispatch.mock.calls[0][0]).toEqual(original);
    expect(await syncService.getDeadLetters()).toEqual([]);
    expect(await db.sync_queue.count()).toBe(0);
  });

  it('goes back to the list with the new reason when it is refused again', async () => {
    await db.sync_queue.put(item('a1', 0));
    refuse('DAY_CLOSED: this day is closed');
    await syncService.processQueue();
    refuse('PAY_WEEK_CLOSED: this pay week is closed');
    await syncService.retryDeadLetters('u-lead', ['a1']);
    expect(await syncService.getDeadLetters()).toMatchObject([{ id: 'a1', failureReason: 'PAY_WEEK_CLOSED: this pay week is closed' }]);
  });

  it('only the person who made it can send it: another account sees whose it is', async () => {
    await db.sync_queue.put(item('a1', 0));
    refuse('DAY_CLOSED: this day is closed');
    await syncService.processQueue();
    session.id = 'u-other';
    dispatch.mockClear();

    expect(await syncService.getDeadLetters(50, 'u-other')).toMatchObject([{ id: 'a1', heldFor: 'Lena Lead' }]);
    expect(await syncService.retryDeadLetters('u-other')).toBe(0);
    expect(dispatch).not.toHaveBeenCalled();
    expect(await db.dead_letter_queue.count()).toBe(1);
    expect((await syncService.getDeadLetters(50, 'u-lead'))[0].heldFor).toBeUndefined();
  });

  it('the person goes before their clock-ins, also when only one of them is chosen', async () => {
    await db.sync_queue.bulkPut([
      item('add', 0, { type: 'PICKER', payload: { id: 'ana', picker_id: 'T-1', name: 'Ana' } }), item('in', 1), item('out', 2),
      item('someone-else', 3, { payload: { picker_id: 'ben', action: 'check_in' } }),
    ]);
    refuse('BADGE_TAKEN');
    await syncService.processQueue();
    dispatch.mockReset().mockResolvedValue(true);

    await syncService.retryDeadLetters('u-lead', ['out']);
    expect(sent()).toEqual(['add', 'in', 'out']);
    expect((await syncService.getDeadLetters()).map(d => d.id)).toEqual(['someone-else']);
  });

  it('a clash saved by the previous version of the app cannot overwrite the newer change', async () => {
    // Aquella versión no guardaba updated_at en los fallidos: sin él, el envío va sin bloqueo
    const saved = { type: 'TRANSPORT', payload: { action: 'cancel', requestId: 'r1' }, timestamp: T0, retryCount: 5, movedAt: T0 + 1 };
    await db.dead_letter_queue.bulkPut([
      { ...saved, id: 'clash', failureReason: 'validation: max retries exceeded', errorCode: 'Optimistic lock conflict on transport r1' },
      { ...saved, id: 'other', failureReason: 'unknown: max retries exceeded', errorCode: 'permission denied' },
    ]);
    await syncService.retryDeadLetters('u-lead');
    const versions = Object.fromEntries(dispatch.mock.calls.map(([i]) => [(i as QueuedSyncItem).id, (i as QueuedSyncItem).updated_at]));
    expect(versions).toEqual({ clash: new Date(T0).toISOString(), other: undefined });
  });

  it('is not lost when it is tried again while the rest of the queue is still being sent: it goes right after', async () => {
    await db.sync_queue.bulkPut([item('a1', 0), item('b1', 1, { payload: { picker_id: 'ben', action: 'check_in' } })]);
    let finishB: (v: boolean) => void = () => {};
    let dayClosed = true;
    dispatch.mockImplementation((i: QueuedSyncItem) => {
      if (i.id === 'b1') return new Promise<boolean>(resolve => { finishB = resolve; });
      return dayClosed ? Promise.reject(new SyncRejectedError('DAY_CLOSED')) : Promise.resolve(true);
    });
    const pass = syncService.processQueue();
    await vi.waitFor(async () => { expect(await db.dead_letter_queue.count()).toBe(1); expect(dispatch).toHaveBeenCalledTimes(2); });

    dayClosed = false; // el manager reabrió el día
    const retry = syncService.retryDeadLetters('u-lead', ['a1']); // la señal es lenta: 'b1' aún se está enviando
    await vi.waitFor(async () => expect(await db.sync_queue.get('a1')).toMatchObject({ retryCount: 0 }));
    finishB(true);
    await Promise.all([pass, retry]);
    expect(sent()).toEqual(['a1', 'b1', 'a1']);
    expect([await db.sync_queue.count(), await db.dead_letter_queue.count()]).toEqual([0, 0]);
  });
});
