/**
 * En la app de Android el lector nativo no está en el proyecto: el escáner se quedaba en
 * «NATIVO», sin cámara y sin error. Ahora abre la cámara web, y un permiso denegado se dice.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const cam = vi.hoisted(() => ({ started: 0 }));
vi.mock('qr-scanner', () => ({
  default: class {
    start() { cam.started++; return Promise.resolve(); }
    stop() {}
    destroy() {}
  },
}));
vi.mock('@/utils/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } }));

import ScannerModal from './ScannerModal';
import { nativeScannerService } from '@/services/native-scanner.service';

const native = window as unknown as { Capacitor?: unknown };
const show = (onScan = vi.fn(() => ({ state: 'done' as const }))) => {
  render(<ScannerModal onClose={vi.fn()} onScan={onScan} scanType="BUCKET" />);
  return onScan;
};

beforeEach(() => { cam.started = 0; });
afterEach(() => { delete native.Capacitor; vi.restoreAllMocks(); });

describe('ScannerModal in the Android app', () => {
  it.each([
    ['the app says the plugin is missing', { isNativePlatform: () => true, isPluginAvailable: () => false }],
    ['it is only known when loading it', { isNativePlatform: () => true }],
  ])('without the native reader it opens the web camera (%s)', async (_how, capacitor) => {
    native.Capacitor = capacitor;
    show();
    await waitFor(() => expect(cam.started).toBe(1));
    expect(document.querySelector('video')).not.toBeNull();
    expect(screen.queryByText(/hardware-accelerated/)).toBeNull();
  });

  it('permission denied is said once, and it does not ask again by itself', async () => {
    native.Capacitor = { isNativePlatform: () => true };
    const scan = vi.spyOn(nativeScannerService, 'scanNative').mockResolvedValue({ status: 'denied' });
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent('Camera not allowed');
    await act(async () => { await new Promise(r => setTimeout(r, 50)); });
    expect(scan).toHaveBeenCalledTimes(1);
    expect(cam.started).toBe(0);

    scan.mockResolvedValue({ status: 'cancelled' });
    fireEvent.click(screen.getByRole('button', { name: /Scan Again/ }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Cancelled'));
    expect(scan).toHaveBeenCalledTimes(2);
  });

  it('with the native reader working, it keeps reading the stickers of the batch', async () => {
    native.Capacitor = { isNativePlatform: () => true };
    vi.spyOn(nativeScannerService, 'scanNative')
      .mockResolvedValueOnce({ status: 'scanned', code: 'P1' })
      .mockResolvedValue({ status: 'cancelled' });
    const onScan = show();
    await waitFor(() => expect(onScan).toHaveBeenCalledWith('P1', false));
    expect(await screen.findByRole('alert')).toHaveTextContent('Cancelled');
  });
});
