/**
 * Lo que se perdería al borrar la base local. Con la base real (fake-indexeddb).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { db } from '@/services/db';
import { countUnsentWork } from '@/services/pendingWork.service';

const bucket = (id: string, synced: number) => ({
  id, synced, picker_id: 'p1', orchard_id: 'o1', quality_grade: 'A' as const,
  timestamp: '2026-04-15T09:00:00+12:00', scanned_by: 'r1',
});
const message = (id: string, synced: number) => ({
  id, synced, channel_type: 'direct' as const, recipient_id: 'c1', sender_id: 'r1', content: 'hi', timestamp: 't',
});

describe('countUnsentWork', () => {
  beforeEach(async () => {
    await Promise.all([
      db.bucket_queue.clear(), db.message_queue.clear(), db.sync_queue.clear(), db.dead_letter_queue.clear(),
    ]);
  });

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

  it('one unreadable table does not hide the rest', async () => {
    await db.bucket_queue.put(bucket('b1', 0));
    vi.spyOn(db.dead_letter_queue, 'count').mockRejectedValueOnce(new Error('corrupt'));
    expect(await countUnsentWork()).toBe(1);
  });
});
