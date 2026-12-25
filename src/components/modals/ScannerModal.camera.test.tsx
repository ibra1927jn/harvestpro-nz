/**
 * La cámara sigue encendida durante todo el lote. Antes el callback del
 * escáner era dependencia del efecto: tras cada código leído la cámara se
 * apagaba y volvía a arrancar, y en lote dejaba de leer el siguiente código.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';

const cam = vi.hoisted(() => ({
  created: 0,
  destroyed: 0,
  onResult: null as null | ((r: { data: string }) => void),
  /** Lo que la librería deja moviéndose sobre el vídeo: el marco amarillo, sin fin */
  frame: { state: 'running', cancel() { this.state = 'idle'; } },
  frameWhenDestroyed: '',
}));

vi.mock('qr-scanner', () => {
  class FakeScanner {
    static WORKER_PATH = '';
    $overlay = Object.assign(document.createElement('div'), {
      // Como el navegador: se mueve el <svg> de dentro, y fuera de la página ya no lo dice
      getAnimations(this: Element, o?: GetAnimationsOptions) { return o?.subtree && this.isConnected ? [cam.frame] : []; },
    });
    constructor(video: HTMLVideoElement, onResult: (r: { data: string }) => void) {
      video.after(this.$overlay);
      cam.created++;
      cam.onResult = onResult;
      cam.frame.state = 'running';
    }
    start() {
      return Promise.resolve();
    }
    stop() {}
    destroy() {
      cam.destroyed++;
      cam.frameWhenDestroyed = cam.frame.state;
    }
  }
  return { default: FakeScanner };
});
vi.mock('@/services/native-scanner.service', () => ({
  nativeScannerService: {
    isNativePlatform: () => false,
    scanNative: vi.fn(),
    stopNativeScan: vi.fn(),
    cameraProblem: () => Promise.resolve('none'),
  },
}));
vi.mock('@/utils/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } }));

import ScannerModal from './ScannerModal';
import type { BatchRow } from '@/services/scanLookup';

/** Como el runner: cada código leído es una fila más del lote */
const Batch = () => {
  const [batch, setBatch] = React.useState<BatchRow[]>([]);
  return (
    <ScannerModal
      onClose={vi.fn()}
      onScan={code => {
        setBatch(b => [{ code, name: code, count: 1, failed: 0, repeat: false }, ...b]);
        return { state: 'added', code, known: true, n: batch.length + 1 };
      }}
      scanType="BUCKET"
      batch={batch}
    />
  );
};

describe('ScannerModal camera in batch mode', () => {
  beforeEach(() => {
    cam.created = 0;
    cam.destroyed = 0;
    cam.onResult = null;
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout'] });
  });

  it('keeps one camera session while several stickers are scanned', async () => {
    render(<Batch />);
    await act(async () => {});
    expect(cam.created).toBe(1);

    for (const code of ['LOC-001', 'LOC-002', 'LOC-003']) {
      act(() => cam.onResult?.({ data: code }));
      act(() => {
        vi.advanceTimersByTime(800); // más que el antirrebote de 500 ms
      });
    }

    expect(screen.getByText('3 scanned in batch', { exact: false })).toBeInTheDocument();
    expect(cam.created).toBe(1);
    expect(cam.destroyed).toBe(0);
    vi.useRealTimers();
  });

  // Quitar el marco de la página no lo para: seguía pintando 60 veces por segundo todo el día
  it('nothing keeps moving once the scanner is closed', async () => {
    const { unmount } = render(<Batch />);
    await act(async () => {});
    expect(cam.frame.state).toBe('running');
    unmount();
    expect(cam.destroyed).toBe(1);
    expect(cam.frameWhenDestroyed).toBe('idle');
    vi.useRealTimers();
  });
});
