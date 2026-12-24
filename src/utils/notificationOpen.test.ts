/**
 * Tocar un aviso del sistema con la app abierta: antes recargaba la app entera y se
 * perdía lo que estuviera a medio escribir (public/sw-push.js).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { listenForNotificationTouch } from './notificationOpen';

type Handler = (event: unknown) => void;
const ORIGIN = 'https://app.test';

/** Carga el service worker de verdad con un navegador de mentira */
function loadWorker(windows: unknown[]) {
    const handlers: Record<string, Handler> = {};
    const openWindow = vi.fn().mockResolvedValue(null);
    const self = {
        addEventListener: (type: string, fn: Handler) => { handlers[type] = fn; },
        location: { origin: ORIGIN },
        clients: { matchAll: vi.fn().mockResolvedValue(windows), openWindow },
        registration: {},
    };
    new Function('self', readFileSync(resolve(process.cwd(), 'public/sw-push.js'), 'utf8'))(self);
    const touch = async (url: string) => {
        let done: Promise<unknown> = Promise.resolve();
        handlers.notificationclick({ notification: { close: vi.fn(), data: { url } }, waitUntil: (p: Promise<unknown>) => { done = p; } });
        return done;
    };
    return { touch, openWindow };
}
/** Ventana de la app; `answers` = la versión nueva, que contesta al aviso */
const appWindow = (answers: boolean) => ({
    url: `${ORIGIN}/`,
    focus: vi.fn().mockResolvedValue(undefined),
    navigate: vi.fn().mockResolvedValue(undefined),
    postMessage: vi.fn((_data: unknown, ports?: MessagePort[]) => { if (answers) ports?.[0]?.postMessage('ok'); }),
});

describe('sw-push.js: touching a notification', () => {
    afterEach(() => vi.useRealTimers());

    it('with the app open: focuses it and tells it where to go, without reloading', async () => {
        const app = appWindow(true);
        const { touch, openWindow } = loadWorker([app]);
        await touch('/qc');
        expect(app.focus).toHaveBeenCalled();
        expect(app.postMessage).toHaveBeenCalledWith({ type: 'open', url: `${ORIGIN}/qc` }, expect.any(Array));
        expect(app.navigate).not.toHaveBeenCalled();
        expect(openWindow).not.toHaveBeenCalled();
    });

    it('an old version of the app does not answer: it navigates as before', async () => {
        vi.useFakeTimers();
        const app = appWindow(false);
        const { touch } = loadWorker([app]);
        const done = touch('/qc');
        await vi.advanceTimersByTimeAsync(5000);
        await done;
        expect(app.navigate).toHaveBeenCalledWith(`${ORIGIN}/qc`);
    });

    it('with the app closed: opens it', async () => {
        const { touch, openWindow } = loadWorker([]);
        await touch('/qc');
        expect(openWindow).toHaveBeenCalledWith(`${ORIGIN}/qc`);
    });
});

describe('listenForNotificationTouch', () => {
    const navigate = vi.fn();
    const here = { pathname: '/qc' };
    let send: (data: unknown) => MessagePort;

    beforeEach(() => {
        navigate.mockReset();
        const container = new EventTarget() as unknown as ServiceWorkerContainer;
        listenForNotificationTouch({ state: { location: here }, navigate }, container);
        send = data => {
            const port = { postMessage: vi.fn() } as unknown as MessagePort;
            container.dispatchEvent(Object.assign(new Event('message'), { data, ports: [port] }));
            return port;
        };
    });

    it('goes to another screen with the router and answers', () => {
        const port = send({ type: 'open', url: `${location.origin}/payroll?week=1` });
        expect(port.postMessage).toHaveBeenCalled();
        expect(navigate).toHaveBeenCalledWith('/payroll?week=1');
    });

    it.each(['/qc', '/'])('target %s: stays where the person is, with what is half written', url => {
        const port = send({ type: 'open', url: location.origin + url });
        expect(port.postMessage).toHaveBeenCalled();
        expect(navigate).not.toHaveBeenCalled();
    });

    it('ignores other messages and other sites', () => {
        send({ type: 'push-subscription-changed' });
        send(null);
        send({ type: 'open', url: 'https://other.test/x' });
        expect(navigate).not.toHaveBeenCalled();
    });
});
