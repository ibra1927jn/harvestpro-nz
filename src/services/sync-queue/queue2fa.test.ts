/**
 * La cola se lanza a los 5 s de abrir la app, antes de que un manager ponga su
 * código 2FA. El servidor contesta 403 y la cola daba por perdido el fichaje.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { runQueuePass } from './runQueuePass';
import { SyncRejectedError } from './rejectedError';
import * as dispatch from './dispatchItem';
import { supabase } from '../supabase';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { db } from '../db';
import type { QueuedSyncItem } from '../db';

const item: QueuedSyncItem = { id: 'att-1', type: 'ATTENDANCE', payload: {}, retryCount: 0, timestamp: 1 };
const deps = {
  getQueue: vi.fn().mockResolvedValue([item]),
  categorizeError: vi.fn().mockReturnValue('unknown'),
  moveToDeadLetter: vi.fn().mockResolvedValue(true),
  setLastSyncTime: vi.fn().mockResolvedValue(undefined),
};
const level = (currentLevel: 'aal1' | 'aal2') =>
  vi.spyOn(supabase.auth.mfa, 'getAuthenticatorAssuranceLevel').mockResolvedValue({
    data: { currentLevel, nextLevel: 'aal2', currentAuthenticationMethods: [] },
    error: null,
  } as never);
const signedInAs = (role: string | null) =>
  useHarvestStore.setState({ currentUser: { id: 'u1', name: 'TEST', role } });

describe('queue while the 2FA code is missing', () => {
  const send = vi.spyOn(dispatch, 'dispatchSyncItem');

  beforeEach(async () => {
    vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({ data: { session: { user: { id: 'u1' } } }, error: null } as never);
    deps.moveToDeadLetter.mockClear();
    send.mockReset().mockResolvedValue(true);
    await db.sync_queue.clear();
    await db.sync_queue.put(item);
  });
  afterEach(() => useHarvestStore.setState({ currentUser: null }));

  it('a manager without the code sends nothing and loses nothing', async () => {
    signedInAs('manager');
    level('aal1');
    await runQueuePass(deps);
    expect(send).not.toHaveBeenCalled();
    expect(await db.sync_queue.get('att-1')).toMatchObject({ retryCount: 0 });
  });

  it('with the code it is sent; a team leader never waits for one', async () => {
    for (const [role, aal] of [['manager', 'aal2'], ['team_leader', 'aal1']] as const) {
      await db.sync_queue.put(item);
      signedInAs(role);
      level(aal);
      await runQueuePass(deps);
      expect(await db.sync_queue.count(), role).toBe(0);
    }
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('role not known yet: the 403 of the server also waits, without using up a retry', async () => {
    signedInAs(null);
    send.mockRejectedValue(
      new SyncRejectedError('Two-factor authentication required: verify your 2FA code and try again')
    );
    await runQueuePass(deps);
    expect(deps.moveToDeadLetter).not.toHaveBeenCalled();
    expect(await db.sync_queue.get('att-1')).toMatchObject({ retryCount: 0 });
  });

  it('any other rejection still goes to the failed list with its reason', async () => {
    signedInAs('team_leader');
    send.mockRejectedValue(new SyncRejectedError('Day closed'));
    await runQueuePass(deps);
    expect(deps.moveToDeadLetter).toHaveBeenCalledWith(item, 'Day closed', 'REJECTED', 1);
  });
});
