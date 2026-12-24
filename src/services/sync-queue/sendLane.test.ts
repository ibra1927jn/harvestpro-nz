/** El carril de envío que comparten las cubetas, la cola de cambios y los mensajes. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSendLane, NEW_WORK_MS, RETRY_BASE_MS, RETRY_MAX_MS, type PassResult } from './sendLane';

vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const done: PassResult = { sent: 1, remaining: 0 };
const stuck: PassResult = { sent: 0, remaining: 1, failed: true };
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('createSendLane', () => {
  it('one pass at a time; whatever is asked meanwhile goes in a single pass right after it', async () => {
    const answers: ((r: PassResult) => void)[] = [];
    const pass = vi.fn(() => new Promise<PassResult>(r => { answers.push(r); }));
    const lane = createSendLane(pass);
    const asked = Promise.all([lane.send(), lane.send(), lane.send()]);
    expect(pass).toHaveBeenCalledTimes(1);
    answers[0](done);
    await wait(0);
    expect(pass).toHaveBeenCalledTimes(2);
    answers[1](done);
    expect(await asked).toEqual([2, 2, 2]);
    await wait(RETRY_MAX_MS);
    expect(pass).toHaveBeenCalledTimes(2);
  });

  it('something left behind is tried again by itself, waiting twice as long each time, up to 5 minutes', async () => {
    const at: number[] = [];
    const t0 = Date.now();
    const pass = vi.fn(async () => { at.push(Date.now() - t0); return stuck; });
    void createSendLane(pass).send();
    await wait(20 * 60_000);
    const waits = at.slice(1).map((t, i) => t - at[i]);
    expect(waits.slice(0, 6)).toEqual([15_000, 30_000, 60_000, 120_000, 240_000, RETRY_MAX_MS]);
    expect(Math.max(...waits)).toBe(RETRY_MAX_MS);
  });

  it.each(['send', 'soon'] as const)('after a failed attempt there is always a pause, whatever was asked meanwhile (%s)', async ask => {
    const answers: ((r: PassResult) => void)[] = [];
    const pass = vi.fn(() => new Promise<PassResult>(r => { answers.push(r); }));
    const lane = createSendLane(pass);
    void lane.send();
    void lane[ask]();
    answers[0](stuck); // medio minuto sin respuesta
    await wait(RETRY_BASE_MS - 1);
    expect(pass).toHaveBeenCalledTimes(1);
    await wait(1);
    expect(pass).toHaveBeenCalledTimes(2);
  });

  it('a pass that breaks (phone database closed, no signal) is tried again too', async () => {
    const pass = vi.fn<() => Promise<PassResult>>().mockRejectedValueOnce(new Error('Database has been closed')).mockResolvedValue(done);
    await expect(createSendLane(pass).send()).resolves.toBe(0);
    await wait(RETRY_BASE_MS);
    expect(pass).toHaveBeenCalledTimes(2);
  });

  it('asking for it sends now, and the wait starts again from the bottom', async () => {
    const pass = vi.fn(async () => stuck);
    const lane = createSendLane(pass, 5_000);
    void lane.send();
    await wait(10 * 60_000);
    pass.mockClear();
    await lane.send();
    expect(pass).toHaveBeenCalledTimes(1);
    await wait(5_000);
    expect(pass).toHaveBeenCalledTimes(2);
  });

  describe('soon: something new to send', () => {
    it('ends a long wait, with no more than one attempt every 30 s while nothing gets through', async () => {
      const pass = vi.fn(async () => stuck);
      const lane = createSendLane(pass, 5_000);
      void lane.send();
      await wait(155_000); // 5 + 10 + 20 + 40 + 80: el siguiente intento, dentro de 160 s
      pass.mockClear();
      await wait(NEW_WORK_MS);
      lane.soon();
      await wait(0);
      expect(pass).toHaveBeenCalledTimes(1);
      for (let i = 0; i < 10; i++) { lane.soon(); await wait(6_000); }
      expect(pass).toHaveBeenCalledTimes(3);
    });

    it('never puts off an attempt that was already coming', async () => {
      const pass = vi.fn(async () => stuck);
      const lane = createSendLane(pass, 5_000);
      await lane.send();
      lane.soon();
      await wait(5_000);
      expect(pass).toHaveBeenCalledTimes(2);
    });

    it('goes at once if nothing has been sent lately', async () => {
      const pass = vi.fn(async () => ({ sent: 0, remaining: 0 }));
      const lane = createSendLane(pass, 5_000);
      await lane.send(); // al entrar no había nada
      lane.soon();
      await wait(0);
      expect(pass).toHaveBeenCalledTimes(2);
    });

    it('with signal, what comes in the next seconds goes together', async () => {
      const pass = vi.fn(async () => done);
      const lane = createSendLane(pass, 5_000);
      lane.soon();
      await wait(0);
      expect(pass).toHaveBeenCalledTimes(1);
      for (let i = 0; i < 4; i++) { lane.soon(); await wait(1_000); }
      expect(pass).toHaveBeenCalledTimes(1);
      await wait(1_000);
      expect(pass).toHaveBeenCalledTimes(2);
    });

    it('the phone correcting its clock changes nothing', async () => {
      const pass = vi.fn(async () => done);
      const lane = createSendLane(pass, 5_000);
      await lane.send();
      vi.setSystemTime(Date.now() - 10 * 60_000);
      lane.soon();
      await wait(5_000);
      expect(pass).toHaveBeenCalledTimes(2);
    });
  });

  it('stopped: not one more attempt, not even after the pass that was running, until it starts again', async () => {
    let fail = (): void => undefined;
    const pass = vi.fn(() => new Promise<PassResult>((_, reject) => { fail = () => reject(new Error('Failed to fetch')); }));
    const lane = createSendLane(pass);
    void lane.send();
    lane.stop();
    fail();
    lane.soon();
    expect(await lane.send()).toBe(0);
    await wait(RETRY_MAX_MS);
    expect(pass).toHaveBeenCalledTimes(1);
    lane.start();
    expect(pass).toHaveBeenCalledTimes(2);
  });
});
