/**
 * La base del móvil no contesta nunca (bloqueada, fallo de iOS): cerrar sesión se quedaba
 * esperándola para siempre y en un móvil compartido la cuenta seguía abierta.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('@/services/supabase', () => ({ supabase: { auth: {} } }));
vi.mock('@/services/notification.service', () => ({ notificationService: {} }));
vi.mock('@/config/sentry', () => ({ clearSentryUser: vi.fn() }));
vi.mock('@/config/analytics', () => ({ analytics: {} }));
vi.mock('@/services/edgeFunctionWarmup.service', () => ({ edgeFunctionWarmupService: {} }));
vi.mock('@/stores/useHarvestStore', () => ({
  useHarvestStore: {
    getState: () => ({ buckets: [] }), getInitialState: () => ({}), setState: vi.fn(), persist: { clearStorage: vi.fn() },
  },
}));
vi.mock('@/services/db', () => {
  const never = new Promise(() => undefined);
  // Cualquier consulta se puede encadenar y ninguna contesta
  const silent: unknown = new Proxy({}, { get: (_t, step) => (step === 'then' ? never.then.bind(never) : () => silent) });
  return { db: new Proxy({}, { get: (_t, name) => (name === 'delete' ? () => never : silent) }) };
});

import { confirmSignOutWithPendingData, wipeLocalData } from './authActions';

const KEY = 'sb-harvestpro-auth-tab_1_a';
beforeEach(() => {
  vi.useFakeTimers();
  localStorage.setItem(KEY, JSON.stringify({ access_token: 'a.b.c', refresh_token: 'r', user: { id: 'u1' } }));
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); localStorage.clear(); sessionStorage.clear(); });

describe('signing out when the database of the phone does not answer', () => {
  it('asks first, because it is not known what would be lost, and then lets the person out', async () => {
    const ask = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    const answers: boolean[] = [];
    void confirmSignOutWithPendingData('u1').then(ok => answers.push(ok));
    await vi.advanceTimersByTimeAsync(10_000);
    void confirmSignOutWithPendingData('u1').then(ok => answers.push(ok));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(ask).toHaveBeenCalledTimes(2);
    expect(ask.mock.calls[0][0]).toContain('?');
    expect(answers).toEqual([false, true]);
  });

  it('the session goes and the app reaches the sign-in page', async () => {
    let done = false;
    void wipeLocalData('u1').then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(done).toBe(true);
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});
