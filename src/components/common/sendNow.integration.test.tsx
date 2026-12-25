/**
 * Las cubetas que esperan tras un rato de señal floja salen al pulsar «Sync Now», al
 * desbloquear el móvil y al escanear. Antes solo al acabar la espera, de hasta 5 minutos.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const invoke = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({ isAuthenticated: true, isLoading: false }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/repositories/edge-functions.repository', () => ({ edgeFunctionsRepository: { invoke } }));
vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { HarvestSyncBridge } from './HarvestSyncBridge';
import SyncStatusMonitor from './SyncStatusMonitor';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { hydrateFromDexie } from '@/stores/storeSync';
import { offlineService } from '@/services/offline.service';
import { sendEverything } from '@/services/sendNow';
import { db } from '@/services/db';

type Body = { scans: { id: string; picker_id: string }[] };
const noSignal = () => Promise.reject(new Error('Failed to fetch'));
const saved = (_fn: string, { scans }: Body) =>
  Promise.resolve({ data: { results: scans.map(s => ({ id: s.id, status: 'saved' })) }, error: null });
/** Pegatinas de cada envío */
const sent = () => invoke.mock.calls.map(([, body]) => (body as Body).scans.map(s => s.picker_id));
const scan = (picker_id: string) => ({ picker_id, quality_grade: 'A' as const, timestamp: `2026-12-15T10:00:0${picker_id.slice(1)}+13:00`, orchard_id: 'o1' });
const pause = () => act(() => new Promise(r => setTimeout(r, 50)));

const unlock = () => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  document.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(async () => {
  invoke.mockReset();
  auth.isAuthenticated = true;
  localStorage.clear();
  await db.bucket_queue.clear();
  useHarvestStore.setState({
    buckets: [], clockSkew: 0, crew: [], currentUser: { id: 'r1', name: 'R', role: 'runner' }, recalculateIntelligence: () => undefined,
  });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('buckets waiting after a spell of weak signal', () => {
  /** Una cubeta sin subir y el siguiente intento, lejos */
  const waiting = async () => {
    invoke.mockImplementation(noSignal);
    await useHarvestStore.getState().addBuckets([scan('P1')]);
    render(<><HarvestSyncBridge /><SyncStatusMonitor /></>);
    await waitFor(() => expect(invoke).toHaveBeenCalled());
    await pause();
    invoke.mockReset().mockImplementation(saved);
  };

  it('«Sync Now» sends them', async () => {
    await waiting();
    fireEvent.click(await screen.findByRole('button', { name: /sync now/i }));
    await waitFor(() => expect(sent()).toEqual([['P1']]));
    await waitFor(() => expect(useHarvestStore.getState().buckets[0].synced).toBe(true));
  });

  it('unlocking the phone sends them', async () => {
    await waiting();
    act(unlock);
    await waitFor(() => expect(sent()).toEqual([['P1']]));
  });

  it('a new scan sends them with it, even in the middle of a long wait', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
    vi.spyOn(offlineService, '_writeBuckets').mockResolvedValue([null]);
    invoke.mockImplementation(noSignal);
    await useHarvestStore.getState().addBuckets([scan('P1')]);
    render(<HarvestSyncBridge />);
    await act(() => vi.advanceTimersByTimeAsync(200_000)); // ya espera minutos entre intentos
    invoke.mockReset().mockImplementation(saved);
    await act(async () => { await useHarvestStore.getState().addBuckets([scan('P2')]); await vi.advanceTimersByTimeAsync(100); });
    expect(sent()).toEqual([['P1', 'P2']]);
  });
});

it('scans left on the phone go as soon as they are read back', async () => {
  invoke.mockImplementation(saved);
  await offlineService.queueBuckets([{ id: 'left', ...scan('P1'), scanned_by: 'r1' }]);
  render(<HarvestSyncBridge />);
  await pause();
  expect(invoke).not.toHaveBeenCalled(); // aún no se han leído
  await act(() => hydrateFromDexie(useHarvestStore.setState));
  await waitFor(() => expect(sent()).toEqual([['P1']]));
});

it('a scan that does not fit on the phone («not saved») is not uploaded: it will be scanned again', async () => {
  invoke.mockImplementation(saved);
  render(<HarvestSyncBridge />);
  await pause();
  let full = () => undefined as void;
  vi.spyOn(offlineService, '_writeBuckets').mockReturnValue(new Promise(r => { full = () => r([new Error('QuotaExceededError')]); }));
  const saving = useHarvestStore.getState().addBuckets([scan('P1')]);
  await pause();
  act(unlock);
  await pause();
  full();
  expect(await saving).toEqual([false]);
  await pause();
  expect(invoke).not.toHaveBeenCalled();
});

it('nobody signed in: the entry screen has no «Sync Now», and nothing is uploaded', async () => {
  auth.isAuthenticated = false;
  invoke.mockImplementation(saved);
  await useHarvestStore.getState().addBuckets([scan('P1')]);
  render(<SyncStatusMonitor />);
  expect(await screen.findByText(/Not sent yet: 1/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /sync now/i })).toBeNull();
  await act(() => sendEverything());
  expect(invoke).not.toHaveBeenCalled();
});
