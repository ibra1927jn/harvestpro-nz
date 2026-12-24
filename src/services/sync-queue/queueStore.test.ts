/**
 * Orden de la cola y nombre en la lista de rechazados, contra IndexedDB. Que el orden
 * dependiera del reloj o que el nombre saliera donde no toca no lo notaba ningún test.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../db';
import { enqueueItem, putDeadLetter, readDeadLetters, readQueue } from './queueStore';

vi.mock('../dbCrypto');

const NOW = Date.parse('2026-02-10T00:00:00Z');
beforeEach(async () => {
  await Promise.all([db.sync_queue.clear(), db.dead_letter_queue.clear()]);
});
afterEach(() => { vi.restoreAllMocks(); });

describe('order of the queue', () => {
  it('what is done later is sent later, even if the clock of the phone stops or goes back', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(NOW);
    const first = await enqueueItem('ATTENDANCE', { step: 'approve' });
    const second = await enqueueItem('ATTENDANCE', { step: 'reject' });
    clock.mockReturnValue(NOW - 3_600_000);
    const third = await enqueueItem('ATTENDANCE', { step: 'approve again' });
    const queue = await readQueue();
    expect(queue.map(i => i.id)).toEqual([first, second, third]);
    expect(queue.map(i => i.timestamp)).toEqual([NOW, NOW + 1, NOW + 2]);
  });

  it('with time in between, each one keeps the hour it was done', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(NOW);
    await enqueueItem('ATTENDANCE', {});
    clock.mockReturnValue(NOW + 60_000);
    await enqueueItem('ATTENDANCE', {});
    expect((await readQueue()).map(i => i.timestamp)).toEqual([NOW, NOW + 60_000]);
  });
});

describe('refused changes', () => {
  const refuse = async (type: 'PICKER' | 'ATTENDANCE', payload: Record<string, unknown>) => {
    await enqueueItem(type, payload);
    const item = (await readQueue())[0];
    await putDeadLetter(item, 'BADGE_TAKEN', '23505', 1);
  };

  it('a new person that was refused is told by name; other changes only carry whose they are', async () => {
    await refuse('PICKER', { id: 'p1', name: 'TEST Ana', picker_id: 'P-7' });
    await refuse('ATTENDANCE', { picker_id: 'p2', name: 'not a person' });
    const rows = await readDeadLetters(10);
    expect(rows.find(r => r.type === 'PICKER')).toMatchObject({ personId: 'p1', personName: 'TEST Ana', failureReason: 'BADGE_TAKEN' });
    expect(rows.find(r => r.type === 'ATTENDANCE')).toMatchObject({ personId: 'p2' });
    expect(rows.find(r => r.type === 'ATTENDANCE')).not.toHaveProperty('personName');
    expect(await readQueue()).toEqual([]);
  });

  it('a new person without a name is not told as «undefined»', async () => {
    await refuse('PICKER', { id: 'p1' });
    expect((await readDeadLetters(10))[0]).not.toHaveProperty('personName');
  });

  it('if it cannot be put aside it stays in the queue', async () => {
    const id = await enqueueItem('ATTENDANCE', {});
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(db.dead_letter_queue, 'put').mockRejectedValue(new Error('disk full'));
    expect(await putDeadLetter((await readQueue())[0], 'x', 'y', 1)).toBe(false);
    expect((await readQueue()).map(i => i.id)).toEqual([id]);
  });
});
