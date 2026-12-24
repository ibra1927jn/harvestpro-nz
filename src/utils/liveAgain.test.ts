import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { reloadWhenLiveAgain, RELOAD_SPREAD_MS } from './liveAgain';

describe('reloadWhenLiveAgain', () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    const run = (...states: string[]) => {
        const reload = vi.fn();
        const onStatus = reloadWhenLiveAgain(reload);
        states.forEach(onStatus);
        vi.advanceTimersByTime(RELOAD_SPREAD_MS);
        return reload;
    };

    it('does nothing the first time the channel opens', () => {
        expect(run('SUBSCRIBED')).not.toHaveBeenCalled();
    });

    it('the first opening only asks for what happened since the load, once', () => {
        const reload = vi.fn();
        const afterOpening = vi.fn();
        const onStatus = reloadWhenLiveAgain(reload, afterOpening);
        onStatus('SUBSCRIBED');
        vi.advanceTimersByTime(RELOAD_SPREAD_MS);
        onStatus('SUBSCRIBED');
        vi.advanceTimersByTime(RELOAD_SPREAD_MS);
        expect([reload.mock.calls.length, afterOpening.mock.calls.length]).toEqual([0, 1]);
        // Tras un corte manda la recarga entera
        onStatus('CHANNEL_ERROR'); onStatus('SUBSCRIBED');
        vi.advanceTimersByTime(RELOAD_SPREAD_MS);
        expect([reload.mock.calls.length, afterOpening.mock.calls.length]).toEqual([1, 1]);
    });

    it('reloads once when the channel comes back after a cut', () => {
        expect(run('SUBSCRIBED', 'CHANNEL_ERROR', 'CHANNEL_ERROR', 'SUBSCRIBED')).toHaveBeenCalledTimes(1);
        expect(run('SUBSCRIBED', 'TIMED_OUT', 'SUBSCRIBED')).toHaveBeenCalledTimes(1);
    });

    it('also when it took several attempts to open the first time', () => {
        expect(run('CHANNEL_ERROR', 'SUBSCRIBED')).toHaveBeenCalledTimes(1);
    });

    it('a channel closed on purpose no longer reloads', () => {
        expect(run('SUBSCRIBED', 'CHANNEL_ERROR', 'SUBSCRIBED', 'CLOSED')).not.toHaveBeenCalled();
    });

    it('spreads the reloads so that every phone does not ask at once after a server restart', () => {
        const at = (random: number) => {
            vi.spyOn(Math, 'random').mockReturnValue(random);
            const reload = vi.fn();
            const onStatus = reloadWhenLiveAgain(reload);
            onStatus('CHANNEL_ERROR'); onStatus('SUBSCRIBED');
            vi.advanceTimersByTime(RELOAD_SPREAD_MS / 2);
            return reload.mock.calls.length;
        };
        expect([at(0.1), at(0.9)]).toEqual([1, 0]);
    });
});
