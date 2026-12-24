import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fetchWithTimeout } from './fetchTimeout';
import { categorizeError } from './sync-queue/categorizeError';

/** Red que no contesta nunca; como el navegador, falla con el motivo al cancelar */
const hanging = vi.fn((_url: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_, reject) => {
  init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
}));
const REST = 'https://x.supabase.co/rest/v1/pickers?select=id';

beforeEach(() => { vi.useFakeTimers(); hanging.mockClear(); });
afterEach(() => vi.useRealTimers());

describe('fetchWithTimeout', () => {
  it('cuts a data request that never answers, as a network error (retried later)', async () => {
    const result = fetchWithTimeout(hanging, 30_000)(REST).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(29_999);
    await expect(Promise.race([result, 'still waiting'])).resolves.toBe('still waiting');
    await vi.advanceTimersByTimeAsync(1);
    const error = await result;
    expect(error).toMatchObject({ name: 'TimeoutError' });
    // supabase-js lo devuelve como objeto suelto con el nombre delante
    expect(categorizeError({ message: `TimeoutError: ${(error as Error).message}`, code: '' }, true)).toBe('network');
  });

  it('leaves no timer behind when the server answers', async () => {
    const answer = new Response('[]');
    await expect(fetchWithTimeout(async () => answer)(REST)).resolves.toBe(answer);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not put a limit on file uploads or Edge Functions', () => {
    for (const path of ['storage/v1/object/photos/a.jpg', 'functions/v1/manage-attendance']) {
      void fetchWithTimeout(hanging)(`https://x.supabase.co/${path}`);
    }
    expect(vi.getTimerCount()).toBe(0);
  });

  it('still obeys the caller\'s own cancellation', async () => {
    const caller = new AbortController();
    const result = fetchWithTimeout(hanging)(REST, { signal: caller.signal }).catch((e: unknown) => e);
    caller.abort(new Error('cancelled by the screen'));
    await expect(result).resolves.toMatchObject({ message: 'cancelled by the screen' });
  });
});
