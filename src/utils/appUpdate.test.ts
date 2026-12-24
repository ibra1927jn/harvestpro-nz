/**
 * Una app instalada que se deja abierta y se retoma cada mañana no vuelve a cargar
 * la página nunca: sin esto seguía días con la versión vieja y sus fallos.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AWAY_MS, CHECK_EVERY_MS, watchForNewVersion } from './appUpdate';

const MIN = 60_000;

class FakeServiceWorkers extends EventTarget {
    controller: object | null = {};
    update = vi.fn().mockResolvedValue(undefined);
    getRegistration = vi.fn(async () => ({ update: this.update }));
}

let sw: FakeServiceWorkers;
let reload: ReturnType<typeof vi.fn<() => void>>;
let stop: () => void;
let hidden = false;
let online = true;

/** La app pasa a segundo plano, pasa el tiempo, y vuelve */
async function leaveFor(ms: number) {
    hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    vi.setSystemTime(Date.now() + ms);
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
}
const newVersionTakesOver = () => sw.dispatchEvent(new Event('controllerchange'));

beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2027-01-05T18:00:00Z') });
    hidden = false;
    online = true;
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
    vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
    sw = new FakeServiceWorkers();
    reload = vi.fn<() => void>();
    stop = watchForNewVersion(sw as unknown as ServiceWorkerContainer, reload);
});
afterEach(() => {
    stop();
    document.body.innerHTML = '';
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe('asking whether there is a new version', () => {
    it('asks when the app comes back after a while, not every time the screen is unlocked', async () => {
        await leaveFor(2 * MIN);
        expect(sw.update).not.toHaveBeenCalled();
        await leaveFor(CHECK_EVERY_MS);
        expect(sw.update).toHaveBeenCalledTimes(1);
        await leaveFor(2 * MIN);
        expect(sw.update).toHaveBeenCalledTimes(1);
    });

    it('a screen that is never hidden (office computer) also asks', async () => {
        await vi.advanceTimersByTimeAsync(CHECK_EVERY_MS + MIN);
        expect(sw.update).toHaveBeenCalled();
    });

    it('without signal it does not ask, and asks at the first chance with signal', async () => {
        online = false;
        await leaveFor(CHECK_EVERY_MS);
        expect(sw.update).not.toHaveBeenCalled();
        online = true;
        await leaveFor(MIN);
        expect(sw.update).toHaveBeenCalledTimes(1);
    });

    it('a failed check does not break anything', async () => {
        sw.update.mockRejectedValue(new Error('no network'));
        await leaveFor(CHECK_EVERY_MS);
        expect(reload).not.toHaveBeenCalled();
    });
});

describe('changing to the new version', () => {
    it('reloads when the person comes back after being away, never while they are using it', async () => {
        newVersionTakesOver();
        await vi.advanceTimersByTimeAsync(AWAY_MS * 3);
        expect(reload).not.toHaveBeenCalled();
        await leaveFor(MIN);
        expect(reload).not.toHaveBeenCalled();
        await leaveFor(AWAY_MS);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('without a new version it never reloads', async () => {
        await leaveFor(8 * 60 * MIN);
        expect(reload).not.toHaveBeenCalled();
    });

    it('the first install is not a new version', async () => {
        stop();
        sw.controller = null;
        stop = watchForNewVersion(sw as unknown as ServiceWorkerContainer, reload);
        newVersionTakesOver();
        await leaveFor(AWAY_MS);
        expect(reload).not.toHaveBeenCalled();
        newVersionTakesOver();
        await leaveFor(AWAY_MS);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it.each([
        ['an open dialog', '<div role="dialog">Scanner</div>'],
        ['a message being written', '<textarea></textarea>'],
        ['a form being filled in', '<input type="text">'],
    ])('waits with %s', async (_name, html) => {
        newVersionTakesOver();
        document.body.innerHTML = html;
        const field = document.querySelector<HTMLInputElement | HTMLTextAreaElement>('textarea, input');
        if (field) field.value = 'half written';
        await leaveFor(AWAY_MS);
        expect(reload).not.toHaveBeenCalled();
        document.body.innerHTML = '';
        await leaveFor(AWAY_MS);
        expect(reload).toHaveBeenCalledTimes(1);
    });
});
