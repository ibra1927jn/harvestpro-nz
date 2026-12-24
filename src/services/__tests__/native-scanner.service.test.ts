/**
 * Cámara del escáner: antes «falta el lector nativo», «permiso denegado» y «cancelado»
 * eran el mismo null, y en la app de Android no salía ni la cámara ni un error.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cameraProblem, isNativePlatform, scanNative } from '../native-scanner.service';

vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const native = window as unknown as { Capacitor?: unknown };
const media = (devices: string[], getUserMedia: () => Promise<unknown> = () => Promise.reject(new Error('busy'))) =>
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia, enumerateDevices: async () => devices.map(kind => ({ kind })) }, configurable: true });
const permission = (state?: PermissionState) =>
  Object.defineProperty(navigator, 'permissions', { value: state && { query: async () => ({ state }) }, configurable: true });

afterEach(() => {
  delete native.Capacitor;
  Reflect.deleteProperty(navigator, 'mediaDevices');
  Reflect.deleteProperty(navigator, 'permissions');
});

describe('native scanner', () => {
  it('a normal web page is not native', () => {
    expect(isNativePlatform()).toBe(false);
  });

  it('the Android app without the plugin in the project uses the web camera', () => {
    native.Capacitor = { isNativePlatform: () => true, isPluginAvailable: () => false };
    expect(isNativePlatform()).toBe(false);
    native.Capacitor = { isNativePlatform: () => true, isPluginAvailable: () => true };
    expect(isNativePlatform()).toBe(true);
  });

  it('if the plugin does not load it says so, not «cancelled»', async () => {
    expect(await scanNative()).toEqual({ status: 'unavailable' });
  });
});

describe('why the web camera did not open', () => {
  it('no camera, permission denied, question dismissed, or in use', async () => {
    expect(await cameraProblem()).toBe('none');
    media(['audioinput']);
    expect(await cameraProblem()).toBe('none');
    media(['videoinput']);
    permission('denied');
    expect(await cameraProblem()).toBe('denied');
    permission('prompt');
    expect(await cameraProblem()).toBe('cancelled');
    permission('granted');
    expect(await cameraProblem()).toBe('other');
  });

  it('where the browser cannot be asked (Android WebView) the error itself says it', async () => {
    permission(undefined);
    media(['videoinput'], () => Promise.reject(Object.assign(new Error(), { name: 'NotAllowedError' })));
    expect(await cameraProblem()).toBe('denied');
    media(['videoinput'], () => Promise.reject(Object.assign(new Error(), { name: 'NotReadableError' })));
    expect(await cameraProblem()).toBe('other');
  });
});
