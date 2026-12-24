/**
 * El runner en las filas, sin cobertura: store, pantalla del runner y base local
 * reales; solo se simula la red (fetch). Cada caso reproduce un fallo encontrado
 * en la revisión continua de diciembre de 2026.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor, cleanup } from '@testing-library/react';

vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('@/context/MessagingContext', () => ({ useMessaging: () => ({ sendBroadcast: vi.fn() }) }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser: { id: 'r1', full_name: 'TEST Runner', role: 'runner' } }) }));

const A = { id: '11111111-1111-4111-8111-111111111111', name: 'TEST Orchard A', total_rows: 50 };
const B = { id: '22222222-2222-4222-8222-222222222222', name: 'TEST Orchard B', total_rows: 50 };
const PICKER = '33333333-3333-4333-8333-333333333331';

const net = {
  up: true,
  /** Trozos de URL que fallan aunque haya red (cobertura mala) */
  failing: [] as string[],
  attendance: [] as Record<string, unknown>[],
};
const people = () => [1, 2, 3].map(i => ({
  id: `33333333-3333-4333-8333-33333333333${i}`, picker_id: `TEST-00${i}`, name: `TEST ${i}`,
  status: 'active', orchard_id: A.id, current_row: 0, role: 'picker', daily_attendance: [],
}));

vi.stubGlobal('fetch', async (input: unknown, init?: { headers?: HeadersInit }) => {
  const url = decodeURIComponent(typeof input === 'string' ? input : (input as { url?: string; href?: string }).url ?? String(input));
  if (!net.up || net.failing.some(f => url.includes(f))) throw new TypeError('Failed to fetch');
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  const single = new Headers(init?.headers).get('accept')?.includes('object');
  if (url.includes('/rest/v1/orchards')) {
    const found = [A, B].filter(o => !url.includes('id=eq.') || url.includes(`id=eq.${o.id}`));
    return json(single ? found[0] : found.slice(0, 1));
  }
  // Delta: nadie cambió de ficha (fichar no toca pickers.updated_at)
  if (url.includes('/rest/v1/pickers')) return json(url.includes('updated_at=gte.') ? [] : people());
  if (url.includes('/rest/v1/daily_attendance') && url.includes('updated_at=gte.')) return json(net.attendance);
  return json(single ? null : []);
});

import { useHarvestStore } from '@/stores/useHarvestStore';
import { useRunnerData } from '@/hooks/useRunnerData';
import { db } from '@/services/db';
import { supabase } from '@/services/supabase';
import { setClock } from '@/test/fixedClock';
import { todayNZST } from '@/utils/nzst';

const store = () => useHarvestStore.getState();
function setSignal(up: boolean) {
  net.up = up;
  Object.defineProperty(navigator, 'onLine', { value: up, configurable: true });
}
function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
  Object.defineProperty(document, 'visibilityState', { value: hidden ? 'hidden' : 'visible', configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
}
/** Bloquear y desbloquear el móvil, y esperar a que la app termine de ponerse al día */
async function lockAndUnlock() {
  await act(async () => { setHidden(true); setHidden(false); await new Promise(r => setTimeout(r, 300)); });
}
async function signalBack() {
  setSignal(true);
  await act(async () => { window.dispatchEvent(new Event('online')); await new Promise(r => setTimeout(r, 300)); });
}

beforeEach(async () => {
  net.failing = [];
  net.attendance = [];
  setSignal(true);
  await db.bucket_queue.clear();
  useHarvestStore.setState({
    currentUser: { id: 'r1', name: 'TEST Runner', role: 'runner' },
    orchard: null, crew: [], bucketRecords: [], buckets: [], lastSyncAt: null, dayClosed: false, dayClosedOn: null,
  });
});
afterEach(() => { vi.useRealTimers(); cleanup(); });

describe('runner without signal', () => {
  it('can still record buckets after locking and unlocking the phone', async () => {
    await store().fetchGlobalData(A.id);
    expect(store().crew).toHaveLength(3);
    setSignal(false);
    await lockAndUnlock();
    expect(store().crew).toHaveLength(3);
    expect(store().orchard?.id).toBe(A.id);

    const { result } = renderHook(() => useRunnerData());
    act(() => { result.current.handleScan('TEST-001'); });
    act(() => { result.current.closeScanner(); }); // dice qué se ha guardado
    await waitFor(() => expect(result.current.toast?.type).toBe('success'));
    expect(await db.bucket_queue.count()).toBe(1);
  });

  it('keeps crew and orchard when the app is reopened without signal, and recovers alone', async () => {
    await store().fetchGlobalData(A.id);
    // Reabrir: de lo guardado en el navegador vuelven huerto y cuadrilla, no las cubetas
    useHarvestStore.setState({ bucketRecords: [] });
    setSignal(false);
    await store().fetchGlobalData(A.id);
    expect(store().crew).toHaveLength(3);
    expect(store().orchard?.id).toBe(A.id);

    useHarvestStore.setState({ crew: [] });
    await signalBack();
    expect(store().crew).toHaveLength(3);
  });

  it('first opening without signal: loads by itself when the signal comes back', async () => {
    // App recién abierta: store nuevo, sin los avisos que registraron los otros casos
    localStorage.clear();
    vi.resetModules();
    const { useHarvestStore: fresh } = await import('@/stores/useHarvestStore');
    setSignal(false);
    await fresh.getState().fetchGlobalData(A.id);
    expect(fresh.getState().orchard).toBeNull();
    await signalBack();
    expect(fresh.getState().orchard?.id).toBe(A.id);
    expect(fresh.getState().crew).toHaveLength(3);
  });
});

describe('orchard with a flaky connection', () => {
  it('never switches to another orchard because one request failed', async () => {
    net.failing = [`id=eq.${B.id}`];
    await store().fetchGlobalData(B.id);
    expect(store().orchard?.id ?? null).not.toBe(A.id);
    net.failing = [];
    await signalBack();
    expect(store().orchard?.id).toBe(B.id);
  });

  it('asks again for the person\'s orchard when the phone had another one saved', async () => {
    useHarvestStore.setState({ orchard: A });
    net.failing = [`id=eq.${B.id}`];
    await store().fetchGlobalData(B.id);
    net.failing = [];
    await lockAndUnlock();
    expect(store().orchard?.id).toBe(B.id);
  });
});

describe('moving to another orchard', () => {
  it('does not keep the previous crew when the new one cannot be loaded', async () => {
    await store().fetchGlobalData(A.id);
    expect(store().crew).toHaveLength(3);
    net.failing = ['/rest/v1/pickers', '/rest/v1/bucket_records'];
    await store().fetchGlobalData(B.id);
    expect(store().orchard?.id).toBe(B.id);
    expect(store().crew).toEqual([]);
  });
});

describe('what happened while the phone was locked', () => {
  it('shows people who were clocked in meanwhile', async () => {
    useHarvestStore.setState({ currentUser: { id: 'm1', name: 'TEST Manager', role: 'manager' } });
    await store().fetchGlobalData(A.id);
    expect(store().crew.find(p => p.id === PICKER)?.checked_in_today).toBe(false);
    net.attendance = [{
      id: 'att-1', picker_id: PICKER, orchard_id: A.id, date: todayNZST(),
      check_in: new Date().toISOString(), check_out: null, break_start: null, break_minutes: null, corrected_at: null, deleted_at: null,
    }];
    await lockAndUnlock();
    expect(store().crew.find(p => p.id === PICKER)?.checked_in_today).toBe(true);
    // Borrado desde otro móvil: también se ve
    net.attendance = [{ ...net.attendance[0], deleted_at: new Date().toISOString() }];
    await lockAndUnlock();
    expect(store().crew.find(p => p.id === PICKER)?.checked_in_today).toBe(false);
  });
});

describe('weak signal: the live channel drops and the phone does not notice', () => {
  it('catches up when the channel comes back, without a lock or an online event', async () => {
    const statuses: Array<(status: string) => void> = [];
    const channel = { on: () => channel, subscribe: (cb: (status: string) => void) => { statuses.push(cb); return channel; } };
    const open = vi.spyOn(supabase, 'channel').mockReturnValue(channel as never);
    const spread = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      useHarvestStore.setState({ currentUser: { id: 'm1', name: 'TEST Manager', role: 'manager' } });
      await store().fetchGlobalData(A.id);
      const status = statuses.at(-1)!;
      status('SUBSCRIBED');
      status('CHANNEL_ERROR');
      net.attendance = [{
        id: 'att-2', picker_id: PICKER, orchard_id: A.id, date: todayNZST(),
        check_in: new Date().toISOString(), check_out: null, break_start: null, break_minutes: null, corrected_at: null, deleted_at: null,
      }];
      await act(async () => { status('SUBSCRIBED'); await new Promise(r => setTimeout(r, 300)); });
      expect(store().crew.find(p => p.id === PICKER)?.checked_in_today).toBe(true);
    } finally {
      open.mockRestore();
      spread.mockRestore();
    }
  });
});

describe('day closed', () => {
  it('yesterday\'s closure does not block the first scans of today without signal', async () => {
    setClock('2026-04-15T05:30:00.000Z'); // 17:30 NZ
    await store().fetchGlobalData(A.id);
    store().setDayClosed(true);
    setSignal(false);
    await lockAndUnlock();
    expect(store().dayClosed).toBe(true); // el mismo día sigue cerrado
    setClock('2026-04-15T19:00:00.000Z'); // 07:00 NZ del día siguiente
    await lockAndUnlock();
    expect(store().dayClosed).toBe(false);
  });

  it('nor with the app left open overnight, without a single unlock', async () => {
    setClock('2026-04-15T05:30:00.000Z');
    await store().fetchGlobalData(A.id);
    store().setDayClosed(true);
    const { result } = renderHook(() => useRunnerData());
    // Lo dice el propio escáner, que sigue abierto
    act(() => { expect(result.current.handleScan('TEST-001')).toMatchObject({ state: 'refused', message: expect.stringMatching(/day is closed/) }); });
    expect(await db.bucket_queue.count()).toBe(0);
    setClock('2026-04-15T19:00:00.000Z');
    act(() => { result.current.handleScan('TEST-001'); });
    act(() => { result.current.closeScanner(); }); // dice qué se ha guardado
    await waitFor(() => expect(result.current.toast?.type).toBe('success'));
    expect(await db.bucket_queue.count()).toBe(1);
  });
});
