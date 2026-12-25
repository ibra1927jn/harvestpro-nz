/**
 * El pitido de cada pegatina. Antes cada una creaba su propio motor de sonido y ninguno
 * se cerraba: tras un turno el móvil tenía cientos encendidos (batería y memoria).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';

const sound = vi.hoisted(() => ({
  engines: [] as { state: string }[],
  beeps: [] as { hz: number; volume: number; seconds: number; type: string; whileRunning: boolean }[],
}));

vi.mock('qr-scanner', () => ({
  default: class {
    start() { return Promise.reject(new Error('no camera in tests')); }
    stop() {}
    destroy() {}
  },
}));
vi.mock('@/services/native-scanner.service', () => ({
  nativeScannerService: {
    isNativePlatform: () => false,
    scanNative: vi.fn(),
    stopNativeScan: vi.fn(),
    cameraProblem: () => Promise.resolve('none'),
  },
}));
vi.mock('@/utils/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } }));

/** Un motor de sonido como el del navegador: lo que importa es cuántos hay y si están en marcha */
class FakeAudioContext {
  state = 'running';
  currentTime = 0;
  destination = {};
  constructor() { sound.engines.push(this); }
  resume() { this.state = 'running'; return Promise.resolve(); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  close() { this.state = 'closed'; return Promise.resolve(); }
  createGain() {
    const gain = {
      value: 1,
      setValueAtTime(v: number) { this.value = v; },
      exponentialRampToValueAtTime() {},
      linearRampToValueAtTime() {},
    };
    return { gain, connect() {} };
  }
  createOscillator() {
    const beep = { hz: 0, volume: 0, seconds: 0, type: '', whileRunning: false };
    let out: ReturnType<FakeAudioContext['createGain']> | null = null;
    const setHz = (v: number) => { beep.hz ||= v; };
    const oscillator = {
      onended: null as null | (() => void),
      set type(v: string) { beep.type = v; },
      frequency: { set value(v: number) { setHz(v); }, setValueAtTime: setHz, exponentialRampToValueAtTime() {} },
      connect(node: ReturnType<FakeAudioContext['createGain']>) { out = node; },
      start: () => { beep.volume = out?.gain.value ?? 0; beep.whileRunning = this.state === 'running'; sound.beeps.push(beep); },
      stop: (at: number) => {
        beep.seconds = at - this.currentTime;
        setTimeout(() => oscillator.onended?.(), beep.seconds * 1000);
      },
    };
    return oscillator;
  }
}

const open = async () => {
  vi.resetModules(); // el motor de sonido es uno para toda la app: cada prueba empieza sin él
  const { default: ScannerModal } = await import('./ScannerModal');
  const onScan = vi.fn((code: string) => ({ state: 'added' as const, code, known: true, n: 1 }));
  const view = render(<ScannerModal onClose={vi.fn()} onScan={onScan} scanType="BUCKET" />);
  const input = await screen.findByRole('textbox');
  const type = async (code: string, thenWait = 520) => {
    fireEvent.change(input, { target: { value: code } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Code' }));
    await act(async () => { vi.advanceTimersByTime(thenWait); });
  };
  return { ...view, type, onScan };
};

describe('ScannerModal beep', () => {
  beforeEach(() => {
    sound.engines.length = 0;
    sound.beeps.length = 0;
    vi.stubGlobal('AudioContext', FakeAudioContext);
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('uses one sound engine for the whole shift, with the same beep for every sticker', async () => {
    const { type, onScan } = await open();
    for (const n of [1, 2, 3, 4, 5]) await type(`P10100${n}`);
    expect(onScan).toHaveBeenCalledTimes(5);
    expect(sound.beeps).toEqual(Array(5).fill({ hz: 800, volume: 0.1, seconds: 0.1, type: 'sine', whileRunning: true }));
    expect(sound.engines).toHaveLength(1);
  });

  it('stops the engine between stickers and once the scanner is closed', async () => {
    const { type, unmount } = await open();
    const running = () => sound.engines.filter(e => e.state === 'running').length;
    await type('P101001', 5000);
    expect(running()).toBe(0);
    await type('P101002', 100);
    expect(sound.beeps.at(-1)?.whileRunning).toBe(true);
    unmount();
    await act(async () => { vi.advanceTimersByTime(5000); });
    expect(running()).toBe(0);
  });
});
