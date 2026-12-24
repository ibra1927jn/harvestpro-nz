/**
 * Desvincular a una persona del huerto: si falla, quien lo pidió lo sabe.
 * Antes el error se quedaba aquí y la ventana de personal decía «desvinculado».
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const { fetchGlobalData, setState } = vi.hoisted(() => ({ fetchGlobalData: vi.fn().mockResolvedValue(undefined), setState: vi.fn() }));

vi.mock('@/stores/useHarvestStore', () => ({
  useHarvestStore: Object.assign(() => ({ crew: [], inventory: [], fetchGlobalData, orchard: { id: 'o1' } }), { setState }),
}));
vi.mock('@/services/rollCall.service', () => ({ rollCallService: { isCheckedIn: vi.fn() } }));
vi.mock('@/context/MessagingContext', () => ({ useMessaging: () => ({}) }));
vi.mock('@/services/user.service', () => ({ userService: { unassignUserFromOrchard: vi.fn() } }));
vi.mock('@/services/db', () => ({ db: { sync_queue: { put: vi.fn() } } }));

import { useManagerActions } from './useManagerActions';
import { userService } from '@/services/user.service';
import { rollCallService } from '@/services/rollCall.service';
import { db } from '@/services/db';
import { StillCheckedInError, unlinkErrorKey } from '@/utils/unlinkError';

describe('useManagerActions — handleRemoveUser', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(rollCallService.isCheckedIn).mockResolvedValue(false);
  });

  // Se quedaba archivada con el turno abierto, y ya no salía en ninguna lista donde cerrarlo
  it.each([true, false])('asks for the check-out first when the person is still checked in (signal: %s)', async signal => {
    vi.stubGlobal('navigator', { onLine: signal });
    vi.mocked(rollCallService.isCheckedIn).mockResolvedValue(true);
    const { result } = renderHook(() => useManagerActions());
    const error = await act(async () => result.current.handleRemoveUser('u1').catch((e: unknown) => e));
    expect(error).toBeInstanceOf(StillCheckedInError);
    expect(unlinkErrorKey(error)).toBe('staff.still_checked_in');
    expect(rollCallService.isCheckedIn).toHaveBeenCalledWith('u1', 'o1');
    expect(userService.unassignUserFromOrchard).not.toHaveBeenCalled();
    expect(db.sync_queue.put).not.toHaveBeenCalled();
    expect(setState).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('reloads the crew and passes the error on when the unlink fails', async () => {
    vi.mocked(userService.unassignUserFromOrchard).mockRejectedValueOnce(new Error('Could not unlink'));
    const { result } = renderHook(() => useManagerActions());
    await act(async () => {
      await expect(result.current.handleRemoveUser('u1')).rejects.toThrow('Could not unlink');
    });
    expect(fetchGlobalData).toHaveBeenCalledTimes(1);
  });

  it('finishes without error when the unlink works', async () => {
    vi.mocked(userService.unassignUserFromOrchard).mockResolvedValueOnce(undefined);
    const { result } = renderHook(() => useManagerActions());
    await act(async () => {
      await expect(result.current.handleRemoveUser('u1')).resolves.toBeUndefined();
    });
    expect(fetchGlobalData).toHaveBeenCalledTimes(1);
  });
});
