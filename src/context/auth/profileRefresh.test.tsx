/**
 * Un admin cambia de huerto o de rol a alguien con la app abierta: la app se entera
 * al desbloquear, al volver la señal y al renovar el token, sin cerrar la sesión si
 * la lectura falla, y lo apuntado en el huerto anterior no se pierde ni cambia de huerto.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act, cleanup, fireEvent } from '@testing-library/react';
import {
  closeApp, installBackend, json, setSignal, sleep, storeSession, unlockPhone, type FakeBackend, type FakeUser,
} from '@/test/authBackend';
import type { AuthContextType } from '../auth.types';

const O1 = 'cccccccc-0000-4000-8000-000000000001';
const O2 = 'cccccccc-0000-4000-8000-000000000002';
const PICKER = 'dddddddd-0000-4000-8000-000000000001';
const RLS = 'new row violates row-level security policy for table "bucket_records"';

let backend: FakeBackend;
let auth: AuthContextType;
let ana: FakeUser;

/** `uploads`: con la subida automática de cubetas al volver la señal (HarvestSyncBridge) */
async function openApp({ uploads = false } = {}) {
  closeApp();
  storeSession(ana, 'aal1', 3000);
  const { AuthProvider, useAuth } = await import('@/context/AuthContext');
  const { OrchardDataBootstrap } = await import('@/components/common/OrchardDataBootstrap');
  const { HarvestSyncBridge } = await import('@/components/common/HarvestSyncBridge');
  const { useHarvestStore } = await import('@/stores/useHarvestStore');
  const { uploadPendingBuckets } = await import('@/services/bucket-upload.service');
  const { syncService } = await import('@/services/sync.service');
  const { supabase } = await import('@/services/supabase');
  const { db } = await import('@/services/db');
  await db.open();
  await Promise.all(db.tables.map(t => t.clear()));
  const Capture = () => { auth = useAuth(); return null; };
  render(<AuthProvider><Capture /><OrchardDataBootstrap />{uploads && <HarvestSyncBridge />}</AuthProvider>);
  await waitFor(() => expect(auth.isAuthenticated).toBe(true), { timeout: 5000 });
  await waitFor(() => expect(useHarvestStore.getState().orchard?.id).toBe(O1), { timeout: 5000 });
  return { store: useHarvestStore, uploadPendingBuckets, syncService, supabase, db };
}

const profileReads = () => backend.log.filter(l => l.startsWith('GET /rest/v1/users')).length;

beforeEach(() => {
  ana = {
    id: 'aaaaaaaa-0000-4000-8000-000000000001', email: 'ana@test.nz', password: 'pw', role: 'runner',
    full_name: 'TEST Ana', orchard_id: O1, privacy_consent_at: '2026-01-01',
  };
  backend = installBackend([ana]);
  backend.handler = ({ url, body }) => {
    if (url.pathname === '/rest/v1/orchards') {
      const all = [{ id: O1, name: 'Orchard 1', total_rows: 5 }, { id: O2, name: 'Orchard 2', total_rows: 5 }];
      const id = url.searchParams.get('id')?.replace('eq.', '');
      return json(id ? all.filter(o => o.id === id) : all.slice(0, Number(url.searchParams.get('limit') ?? 2)));
    }
    // La misma decisión que la política de la BD: el huerto de la cubeta es el que tiene ahora la persona
    if (url.pathname === '/functions/v1/record-bucket') {
      const { scans } = body as { scans: { id: string; orchard_id: string }[] };
      return json({ results: scans.map(s => (s.orchard_id === ana.orchard_id ? { id: s.id, status: 'saved' } : { id: s.id, status: 'rejected', reason: RLS })) });
    }
    if (url.pathname === '/functions/v1/manage-attendance' && ana.orchard_id !== O1) {
      return json({ error: 'You can only manage attendance in your own orchard' }, 403);
    }
    if (url.pathname === '/rest/v1/bins') {
      return ana.orchard_id === O1 ? null : json({ code: '42501', message: RLS.replace('bucket_records', 'bins') }, 403);
    }
    return null;
  };
});
afterEach(() => { cleanup(); setSignal(backend, true); vi.restoreAllMocks(); });

const moveToTeamLeaderOfO2 = () => { ana.orchard_id = O2; ana.role = 'team_leader'; };

describe('somebody is moved while their app is open', () => {
  it.each([
    ['unlocking the phone', async () => unlockPhone()],
    ['the signal coming back', async () => { window.dispatchEvent(new Event('online')); }],
    ['a token renewal', async ({ supabase }: Awaited<ReturnType<typeof openApp>>) => { await supabase.auth.refreshSession(); }],
  ])('%s: new role and orchard, and the next scan goes to the new one', async (_name, event) => {
    const app = await openApp();
    moveToTeamLeaderOfO2();
    await act(async () => { await event(app); await sleep(300); });
    await waitFor(() => expect(auth.currentRole).toBe('team_leader'), { timeout: 3000 });
    expect(auth).toMatchObject({ orchardId: O2, orchardName: 'Orchard 2', isAuthenticated: true });
    await waitFor(() => expect(app.store.getState().orchard?.id).toBe(O2), { timeout: 3000 });
    expect(app.store.getState().currentUser).toMatchObject({ role: 'team_leader', orchard_id: O2 });
    expect(screen.getByRole('status')).toHaveTextContent('Orchard 2');
  });

  it('nothing changed: the screens do not reload, and unlocking many times asks once a minute', async () => {
    const app = await openApp();
    await act(() => sleep(500));
    const before = auth.appUser;
    const reads = profileReads();
    await act(async () => { unlockPhone(); await sleep(200); unlockPhone(); await sleep(200); unlockPhone(); await sleep(200); });
    expect(profileReads() - reads).toBe(1);
    expect(auth.appUser).toBe(before);
    expect(app.store.getState().orchard?.id).toBe(O1);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('a read that fails changes nothing: nobody is thrown out with bad signal', async () => {
    const app = await openApp();
    moveToTeamLeaderOfO2();
    const normal = backend.handler;
    backend.handler = req => (req.url.pathname === '/rest/v1/users' ? json({ message: 'upstream timeout' }, 504) : normal!(req));
    await act(async () => { unlockPhone(); window.dispatchEvent(new Event('online')); await sleep(500); });
    expect(auth).toMatchObject({ isAuthenticated: true, currentRole: 'runner', orchardId: O1 });
    expect(app.store.getState().orchard?.id).toBe(O1);
  });

  it('taken out of the orchard: says so and does not load another one', async () => {
    const app = await openApp();
    ana.orchard_id = null;
    await act(async () => { unlockPhone(); await sleep(500); });
    await waitFor(() => expect(auth.orchardId).toBeNull(), { timeout: 3000 });
    expect(await screen.findByRole('alert')).toHaveTextContent(/not assigned to an orchard/i);
    await act(async () => { unlockPhone(); window.dispatchEvent(new Event('online')); await sleep(800); });
    expect(app.store.getState().orchard).toBeNull();
    expect(app.store.getState().crew).toEqual([]);
  });

  it('work of the previous orchard: kept on the phone with its orchard and a clear reason', async () => {
    const app = await openApp();
    // Se escanea y se cambia un bin sin subirlo, y mientras tanto la mueven
    await act(async () => {
      await app.store.getState().addBucket({ picker_id: PICKER, orchard_id: O1, quality_grade: 'A', timestamp: new Date().toISOString() });
    });
    await app.db.sync_queue.put({
      id: 'q1', type: 'BIN', timestamp: Date.now(), retryCount: 4, owner_id: ana.id,
      payload: { action: 'register', bin_id: PICKER, bin_code: 'B1', orchard_id: O1, status: 'empty' },
    });
    await app.db.sync_queue.put({
      id: 'q2', type: 'ATTENDANCE', timestamp: Date.now() + 1, retryCount: 0, owner_id: ana.id,
      payload: { action: 'check_in', picker_id: PICKER, orchard_id: O1, attendance_id: 'eeeeeeee-0000-4000-8000-000000000001', at: new Date().toISOString() },
    });
    moveToTeamLeaderOfO2();
    await act(async () => { unlockPhone(); await sleep(500); });
    await waitFor(() => expect(app.store.getState().currentUser).toMatchObject({ orchard_id: O2 }), { timeout: 3000 });
    await act(async () => {
      await app.uploadPendingBuckets();
      await app.syncService.processQueue();
      await sleep(300);
    });
    const [bucket] = await app.db.bucket_queue.toArray();
    expect(bucket).toMatchObject({ orchard_id: O1, synced: -1, failure_reason: 'OTHER_ORCHARD' });
    expect(await app.syncService.getDeadLetters()).toHaveLength(2);
    expect((await app.syncService.getDeadLetters()).map(d => d.failureReason)).toEqual(['OTHER_ORCHARD', 'OTHER_ORCHARD']);
    const { syncFailureReason } = await import('@/components/common/syncTypeLabel');
    const { translate } = await import('@/i18n');
    expect(syncFailureReason(translate, bucket.failure_reason)).toMatch(/previous orchard/i);
  });

  it('scanned without signal and moved meanwhile: the upload that races with the profile read gives the clear reason', async () => {
    const app = await openApp({ uploads: true });
    setSignal(backend, false);
    window.dispatchEvent(new Event('offline'));
    await act(async () => {
      await app.store.getState().addBucket({ picker_id: PICKER, orchard_id: O1, quality_grade: 'A', timestamp: new Date().toISOString() });
    });
    ana.orchard_id = O2;
    await act(async () => { setSignal(backend, true); window.dispatchEvent(new Event('online')); });
    await waitFor(async () => {
      expect((await app.db.bucket_queue.toArray())[0]).toMatchObject({ orchard_id: O1, synced: -1, failure_reason: 'OTHER_ORCHARD' });
    }, { timeout: 5000 });
  });

  it('moved while the session was lost: signing in again reads it', async () => {
    const app = await openApp();
    await app.db.sync_queue.put({ id: 'q1', type: 'BIN', timestamp: Date.now(), retryCount: 0, owner_id: ana.id, payload: { action: 'status', bin_id: PICKER, status: 'full' } });
    backend.refreshStatus = 400;
    await act(async () => { await app.supabase.auth.refreshSession(); await sleep(300); });
    const password = await screen.findByLabelText(/password/i);
    backend.refreshStatus = null;
    ana.orchard_id = O2;
    fireEvent.change(password, { target: { value: 'pw' } });
    await act(async () => { fireEvent.submit(password.closest('form')!); await sleep(300); });
    await waitFor(() => expect(auth.orchardId).toBe(O2), { timeout: 5000 });
    expect(auth.needsReAuth).toBe(false);
  });

  it('a slow load of the previous orchard does not land on top of the new one', async () => {
    let slow = false;
    const normal = backend.handler;
    backend.handler = req => {
      if (req.url.pathname !== '/rest/v1/pickers') return normal!(req);
      const [orchard, name] = req.url.search.includes(O2) ? [O2, 'TEST Two'] : [O1, 'TEST One'];
      return json([{ id: `p-${name}`, picker_id: name, name, orchard_id: orchard, status: 'active', daily_attendance: [] }]);
    };
    const quick = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (slow && String(input).includes('/pickers') && String(input).includes(O1)) await sleep(1500);
      return quick(input, init);
    }) as typeof fetch;
    const app = await openApp();
    const crew = () => app.store.getState().crew.map(p => p.name);
    await waitFor(() => expect(crew()).toEqual(['TEST One']), { timeout: 5000 });
    ana.orchard_id = O2;
    slow = true;
    await act(async () => { window.dispatchEvent(new Event('online')); await sleep(300); });
    await waitFor(() => expect(crew()).toEqual(['TEST Two']), { timeout: 1000 });
    // Ahora contesta la carga lenta del anterior
    await act(() => sleep(2000));
    expect(app.store.getState().orchard?.id).toBe(O2);
    expect(crew()).toEqual(['TEST Two']);
  });
});

describe('changing orchard from the header', () => {
  it('without signal nothing is erased and the person is told: it used to reload with an empty app', async () => {
    ana.role = 'manager';
    const { store } = await openApp();
    await waitFor(() => expect(auth.availableOrchards).toHaveLength(2), { timeout: 5000 });
    localStorage.setItem('harvest-pro-storage', '{"state":{"crew":[1]}}');
    vi.mocked(window.location.reload).mockClear();
    setSignal(backend, false);
    await expect(auth.switchOrchard(O2)).rejects.toThrow();
    expect(localStorage.getItem('harvest-pro-storage')).not.toBeNull();
    expect(window.location.reload).not.toHaveBeenCalled();
    expect(auth.orchardId).toBe(O1);
    expect(store.getState().orchard?.id).toBe(O1);

    setSignal(backend, true);
    await auth.switchOrchard(O2);
    expect(window.location.reload).toHaveBeenCalledTimes(1);
  });

  it('the signal goes just after changing: the app opens in the new orchard, not back in the old one', async () => {
    ana.role = 'manager';
    await openApp();
    await waitFor(() => expect(auth.availableOrchards).toHaveLength(2), { timeout: 5000 });
    await auth.switchOrchard(O2);
    cleanup();
    closeApp();
    setSignal(backend, false);
    const { AuthProvider, useAuth } = await import('@/context/AuthContext');
    const Again = () => { auth = useAuth(); return null; };
    render(<AuthProvider><Again /></AuthProvider>);
    await waitFor(() => expect(auth.isAuthenticated).toBe(true), { timeout: 9000 });
    expect(auth.orchardId).toBe(O2);
  }, 15000);
});
