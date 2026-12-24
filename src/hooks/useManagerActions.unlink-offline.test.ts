/**
 * Desvincular a alguien sin señal: queda en la cola con el nombre de quien lo pidió, como todo
 * lo demás. Antes se guardaba sin dueño y, en un móvil compartido, lo enviaba la siguiente persona
 * que entrase: a su nombre, o rechazado por no tener permiso y perdido.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { db } from '@/services/db';
import { isHeldForOwner } from '@/services/sync-queue/queueOwner';
import type { Picker } from '@/types';

import { useManagerActions } from './useManagerActions';

describe('unlinking without signal', () => {
  beforeEach(async () => {
    await db.sync_queue.clear();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    useHarvestStore.setState({
      orchard: { id: 'o1', name: 'Test' },
      currentUser: { id: 'boss-1', name: 'TEST Manager', role: 'manager' },
      crew: [{ id: 'run-1', name: 'TEST Runner', role: 'runner' }, { id: 'run-2', name: 'TEST Other', role: 'runner' }] as unknown as Picker[],
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('is queued as asked by this person, after what was already waiting, and leaves the list at once', async () => {
    const later = Date.now() + 60_000; // el reloj del móvil se atrasó después de encolar esto
    await db.sync_queue.put({ id: 'before', type: 'BIN', payload: {}, timestamp: later, retryCount: 0 });
    const { result } = renderHook(() => useManagerActions());
    await act(async () => { await result.current.handleRemoveUser('run-1'); });

    const [, item] = await db.sync_queue.orderBy('timestamp').toArray();
    expect(item).toMatchObject({ type: 'UNLINK', payload: { userId: 'run-1', orchardId: 'o1' }, owner_id: 'boss-1', owner_name: 'TEST Manager' });
    expect(isHeldForOwner(item, 'someone-else')).toBe(true);
    expect(useHarvestStore.getState().crew.map(p => p.id)).toEqual(['run-2']);
  });
});
