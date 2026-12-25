/**
 * Lo que se perdería al borrar la base local. Con la base real (fake-indexeddb).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { db } from '@/services/db';
import { countUnsentWork, waitingChanges } from '@/services/pendingWork.service';

const bucket = (id: string, synced: number) => ({
  id, synced, picker_id: 'p1', orchard_id: 'o1', quality_grade: 'A' as const,
  timestamp: '2026-04-15T09:00:00+12:00', scanned_by: 'r1',
});
const message = (id: string, synced: number) => ({
  id, synced, channel_type: 'direct' as const, recipient_id: 'c1', sender_id: 'r1', content: 'hi', timestamp: 't',
});

beforeEach(async () => {
  await Promise.all([
    db.bucket_queue.clear(), db.message_queue.clear(), db.sync_queue.clear(), db.dead_letter_queue.clear(),
  ]);
});

describe('countUnsentWork', () => {

  it('is 0 on a clean phone', async () => {
    expect(await countUnsentWork()).toBe(0);
  });

  it('counts buckets waiting to upload even when sync_queue is empty', async () => {
    await db.bucket_queue.bulkPut([bucket('b1', 0), bucket('b2', 0)]);
    expect(await countUnsentWork()).toBe(2);
  });

  it('adds up buckets, messages, queued actions and failed ones', async () => {
    await db.bucket_queue.put(bucket('b1', 0));
    await db.message_queue.put(message('m1', 0));
    await db.sync_queue.put({ id: 'q1', type: 'ATTENDANCE', payload: {}, timestamp: 1, retryCount: 0 });
    await db.dead_letter_queue.put({
      id: 'd1', type: 'ATTENDANCE', payload: {}, timestamp: 1, retryCount: 1, failureReason: 'x', movedAt: 1,
    });
    expect(await countUnsentWork()).toBe(4);
  });

  it('ignores what the server already has (uploaded or rejected with a record there)', async () => {
    await db.bucket_queue.bulkPut([bucket('b1', 1), bucket('b2', -1)]);
    await db.message_queue.put(message('m1', 1));
    expect(await countUnsentWork()).toBe(0);
  });

  it('a message that could not be sent is only on this phone', async () => {
    await db.message_queue.put(message('m1', -1));
    expect(await countUnsentWork()).toBe(1);
  });

  it('buckets refused for being of the previous orchard count, and can be listed', async () => {
    await db.bucket_queue.bulkPut([
      { ...bucket('b1', -1), failure_reason: 'OTHER_ORCHARD' },
      { ...bucket('b2', -1), failure_reason: 'Picker not checked in' },
    ]);
    expect(await countUnsentWork()).toBe(1);
    const { offlineService } = await import('@/services/offline.service');
    expect((await offlineService.getScansOfOtherOrchard()).map(b => b.id)).toEqual(['b1']);
  });

  it('on a shared phone: only what this person did, and what nobody is written down for', async () => {
    const [ana, ben] = [crypto.randomUUID(), crypto.randomUUID()];
    await db.bucket_queue.bulkPut([
      { ...bucket('b1', 0), scanned_by: ana }, { ...bucket('b2', 0), scanned_by: ben }, { ...bucket('b3', 0), scanned_by: 'unknown' },
    ]);
    expect(await countUnsentWork(ben)).toBe(2);
    expect(await countUnsentWork()).toBe(3);
  });

  it('one unreadable table does not hide the rest', async () => {
    await db.bucket_queue.put(bucket('b1', 0));
    vi.spyOn(db.dead_letter_queue, 'count').mockRejectedValueOnce(new Error('corrupt'));
    expect(await countUnsentWork()).toBe(1);
  });
});

describe('waitingChanges (what the notice at the top counts, besides the buckets)', () => {
  const change = (id: string, owner: string, extra = {}) => ({
    id, type: 'ATTENDANCE' as const, payload: {}, timestamp: Date.now() - 60_000, retryCount: 0,
    owner_id: owner, owner_name: `TEST ${owner}`, ...extra,
  });

  it('counts the changes and messages of this person, and says whose the others are', async () => {
    await db.sync_queue.bulkPut([change('q1', 'ana', { retryCount: 12 }), change('q2', 'ben', { retryCount: 4 })]);
    await db.message_queue.bulkPut([{ ...message('m1', 0), sender_id: 'ben' }, { ...message('m2', -1), sender_id: 'ben' }]);
    // El reintento 12 es de Ana: a Ben no se le dice que lo suyo falla
    expect(await waitingChanges('ben', true)).toEqual({ sending: 2, fresh: 0, retries: 4, held: ['TEST ana'] });
  });

  it('with signal, what was just saved is not counted until it fails or takes a while', async () => {
    await db.sync_queue.put(change('q1', 'ben', { timestamp: Date.now() }));
    await db.message_queue.put({ ...message('m1', 0), sender_id: 'ben', timestamp: new Date().toISOString() });
    expect(await waitingChanges('ben', true)).toMatchObject({ sending: 0, fresh: 2 });
    expect((await waitingChanges('ben', false)).sending).toBe(2);
    await db.sync_queue.update('q1', { retryCount: 1 });
    expect((await waitingChanges('ben', true)).sending).toBe(1);
  });

  it('with nobody signed in it is all waiting, whoever did it', async () => {
    await db.sync_queue.bulkPut([change('q1', 'ana'), change('q2', 'ben')]);
    expect(await waitingChanges(undefined, true)).toEqual({ sending: 2, fresh: 0, retries: 0, held: [] });
  });
});
