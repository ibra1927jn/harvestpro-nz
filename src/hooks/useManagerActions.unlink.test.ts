/**
 * Desvincular a una persona del huerto: si falla, quien lo pidió lo sabe.
 * Antes el error se quedaba aquí y la ventana de personal decía «desvinculado».
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const { fetchGlobalData } = vi.hoisted(() => ({ fetchGlobalData: vi.fn().mockResolvedValue(undefined) }));

vi.mock('@/stores/useHarvestStore', () => ({
  useHarvestStore: Object.assign(() => ({ crew: [], inventory: [], fetchGlobalData }), { setState: vi.fn() }),
}));
vi.mock('@/context/MessagingContext', () => ({ useMessaging: () => ({}) }));
vi.mock('@/services/user.service', () => ({ userService: { unassignUserFromOrchard: vi.fn() } }));
vi.mock('@/services/db', () => ({ db: { sync_queue: { put: vi.fn() } } }));

import { useManagerActions } from './useManagerActions';
import { userService } from '@/services/user.service';

describe('useManagerActions — handleRemoveUser', () => {
  beforeEach(() => vi.clearAllMocks());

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
