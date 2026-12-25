/**
 * Varias pestañas (o ventanas) en el mismo dispositivo: cerrar sesión en una la cierra
 * en las demás de esa persona, con o sin señal, y nunca toca lo de otra persona.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, waitFor, act, cleanup, screen } from '@testing-library/react';
import {
  closeApp, fakeSession, installBackend, nowSeconds, setSignal, sleep, SESSION_KEY, TAB,
  type FakeBackend, type FakeUser,
} from '@/test/authBackend';
import type { AuthContextType } from '../auth.types';

const runner: FakeUser = {
  id: '11111111-1111-4111-8111-111111111111', email: 'runner@test.nz', password: 'secret-1', role: 'runner',
  full_name: 'TEST Runner', orchard_id: 'o1', privacy_consent_at: '2026-01-01',
};
const lead: FakeUser = {
  id: '22222222-2222-4222-8222-222222222222', email: 'lead@test.nz', password: 'secret-2', role: 'team_leader',
  full_name: 'TEST Lead', orchard_id: 'o1', privacy_consent_at: '2026-01-01',
};
const TAB_ID = 'harvestpro_tab_id';
const LEAVING = 'harvestpro_signing_out';
const otherTab = (n: number) => `sb-harvestpro-auth-tab_${n}_zzz`;

let backend: FakeBackend;
let auth: AuthContextType;
const reload = () => vi.mocked(window.location.reload);

const putSession = (key: string, user: FakeUser, sessionId: string, expiresIn = 3000) =>
  localStorage.setItem(key, JSON.stringify(fakeSession(user, 'aal1', nowSeconds() + expiresIn, sessionId)));

/** Lo que el navegador avisa a una pestaña cuando otra cambia localStorage */
const fromOtherTab = (key: string, newValue: string | null) => {
  if (newValue === null) localStorage.removeItem(key);
  else localStorage.setItem(key, newValue);
  window.dispatchEvent(new StorageEvent('storage', { key, newValue }));
};

async function openApp({ signedIn = true } = {}) {
  sessionStorage.setItem(TAB_ID, TAB);
  const { AuthProvider, useAuth } = await import('@/context/AuthContext');
  const { db } = await import('@/services/db');
  await db.open();
  const wipe = vi.spyOn(db, 'delete').mockResolvedValue(undefined);
  const Capture = () => { auth = useAuth(); return <p>{auth.isAuthenticated ? 'inside' : 'outside'}</p>; };
  render(<AuthProvider><Capture /></AuthProvider>);
  if (signedIn) await waitFor(() => expect(auth.isAuthenticated).toBe(true), { timeout: 5000 });
  return { db, wipe };
}

type AppDb = Awaited<ReturnType<typeof openApp>>['db'];
const queueBin = (db: AppDb, id: string, owner: FakeUser) => db.sync_queue.put({
  id, type: 'BIN', timestamp: Date.now(), retryCount: 0, owner_id: owner.id, owner_name: owner.full_name, payload: { bin_id: 'b' },
});

beforeEach(async () => {
  closeApp();
  localStorage.clear();
  backend = installBackend([runner, lead]);
  // Nada de lo que está en cola se envía solo: aquí se mira qué queda
  backend.handler = ({ url }) => (url.pathname.startsWith('/rest/v1/bins') ? new Response('{}', { status: 503 }) : null);
  putSession(SESSION_KEY, runner, 'mine');
  reload().mockClear();
  const { db } = await import('@/services/db');
  await db.open();
  await Promise.all(db.tables.map(t => t.clear()));
});
afterEach(() => { cleanup(); setSignal(backend, true); vi.restoreAllMocks(); });

describe('signing out with other tabs open', () => {
  it('closes the other sessions of this person on this device, here and on the server', async () => {
    putSession(otherTab(2), runner, 'second');
    putSession(otherTab(3), lead, 'of-lead');
    await openApp();
    await act(async () => { await auth.signOut(); });
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
    expect(localStorage.getItem(otherTab(2))).toBeNull();
    // Solo las de esta persona: la de otra sigue abierta en su pestaña
    expect(localStorage.getItem(otherTab(3))).toContain(lead.id);
    const closed = backend.log.filter(l => l.includes('/logout'));
    expect(closed).toHaveLength(2);
    expect(closed.every(l => l.includes('scope=local') && l.includes(runner.id))).toBe(true);
  });

  it('without signal they are gone from the device too', async () => {
    putSession(otherTab(2), runner, 'second');
    await openApp();
    setSignal(backend, false);
    await act(async () => { await auth.signOut(); });
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
    expect(localStorage.getItem(otherTab(2))).toBeNull();
    expect(reload()).toHaveBeenCalledTimes(1);
  }, 15000);

  it('the photos I saw do not stay on the phone, even if somebody else is signed in in another tab', async () => {
    putSession(otherTab(3), lead, 'of-lead');
    const names = new Set(['supabase-api-cache', 'harvestpro-photos']);
    vi.stubGlobal('caches', { keys: async () => [...names], delete: async (name: string) => names.delete(name) });
    try {
      await openApp();
      // El dispositivo lo reclamó después la otra pestaña: las copias de la API son suyas
      localStorage.setItem('harvestpro_data_owner', lead.id);
      await act(async () => { await auth.signOut(); });
      expect([...names]).toEqual(['supabase-api-cache']);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('this tab goes to the sign-in page, not into the account open in another tab', async () => {
    putSession(otherTab(3), lead, 'of-lead');
    await openApp();
    await act(async () => { await auth.signOut(); });
    const { resolveAuthTabId } = await import('@/services/authStorageKey');
    expect(localStorage.getItem(`sb-harvestpro-auth-${resolveAuthTabId(sessionStorage, localStorage)}`)).toBeNull();
  });

  it('the work another person left unsent on the phone stays, and only mine is announced as lost', async () => {
    const { db, wipe } = await openApp();
    await queueBin(db, 'mine', runner);
    await queueBin(db, 'of-lead', lead);
    const { offlineService } = await import('@/services/offline.service');
    const bucket = { picker_id: 'p1', orchard_id: 'o1', quality_grade: 'A' as const, timestamp: '2026-04-15T09:00:00+12:00' };
    await offlineService.queueBucket({ ...bucket, id: 'b-mine', scanned_by: runner.id });
    await offlineService.queueBucket({ ...bucket, id: 'b-lead', scanned_by: lead.id });
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await act(async () => { await auth.signOut(); });
    expect(ask.mock.calls[0][0]).toContain('2');
    expect(wipe).not.toHaveBeenCalled();
    expect((await db.sync_queue.toArray()).map(i => i.id)).toEqual(['of-lead']);
    const left = await offlineService.getPendingBuckets();
    expect(left.map(b => [b.id, b.scanned_by])).toEqual([['b-lead', lead.id]]);
    expect(await db.auth_cache.count()).toBe(0);
    expect(localStorage.getItem('harvestpro_data_owner')).toBeNull();
  });
});

describe('the other tab', () => {
  it('goes to the sign-in page when the sign-out ends, without wiping or asking for the password', async () => {
    const { db, wipe } = await openApp();
    await queueBin(db, 'mine', runner);
    await act(async () => {
      fromOtherTab(LEAVING, runner.id);
      // La misma clave en las dos pestañas: supabase-js pasa el aviso de una a otra
      new BroadcastChannel(SESSION_KEY).postMessage({ event: 'SIGNED_OUT', session: null });
      await sleep(400);
    });
    expect(screen.queryByLabelText(/password/i)).toBeNull();
    expect(reload()).not.toHaveBeenCalled();
    await act(async () => { fromOtherTab(LEAVING, null); await sleep(50); });
    expect(reload()).toHaveBeenCalledTimes(1);
    expect(wipe).not.toHaveBeenCalled();
  });

  it('still renewing the session when the person leaves in another tab: does not end up inside', async () => {
    // Otra persona dejó trabajo aquí: el cierre no borra la base, que es lo que avisaba a esta pestaña
    putSession(SESSION_KEY, runner, 'mine', -600);
    let answer: () => void = () => undefined;
    const slow = new Promise<void>(resolve => { answer = resolve; });
    const quick = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await quick(input, init);
      if (String(input).includes('/token')) await slow;
      return response;
    }) as typeof fetch;
    try {
      await openApp({ signedIn: false });
      await act(async () => {
        await sleep(100);
        fromOtherTab(LEAVING, runner.id);
        fromOtherTab(SESSION_KEY, null);
        // La renovación contesta a mitad del cierre, y supabase-js vuelve a guardar la sesión
        answer();
        await sleep(600);
        expect(screen.queryByText('inside')).toBeNull();
        fromOtherTab(LEAVING, null);
        await sleep(50);
      });
      expect(reload()).toHaveBeenCalledTimes(1);
      expect(localStorage.getItem(SESSION_KEY)).toBeNull();
    } finally {
      globalThis.fetch = quick;
    }
  });

  it('does nothing when the one who leaves is another person', async () => {
    await openApp();
    await act(async () => { fromOtherTab(LEAVING, lead.id); fromOtherTab(LEAVING, null); await sleep(100); });
    expect(reload()).not.toHaveBeenCalled();
    expect(auth.isAuthenticated).toBe(true);
  });

  it('two tabs with one session key: another person signs in, and this one stops showing the previous one', async () => {
    await openApp();
    const session = fakeSession(lead, 'aal1', nowSeconds() + 3000, 'of-lead');
    await act(async () => {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      new BroadcastChannel(SESSION_KEY).postMessage({ event: 'SIGNED_IN', session });
      await sleep(300);
    });
    expect(reload()).toHaveBeenCalledTimes(1);
  });

  it('another tab updates or deletes the local database: reloads, instead of losing what is scanned here', async () => {
    const { db } = await openApp();
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('HarvestProDB', db.verno * 10 + 10);
      req.onsuccess = () => { req.result.close(); resolve(); };
      req.onerror = () => reject(req.error);
    });
    expect(reload()).toHaveBeenCalled();
    await new Promise<void>(resolve => { indexedDB.deleteDatabase('HarvestProDB').onsuccess = () => resolve(); });
  });

  it('waiting at the sign-in page: reloads when the local database was deleted, or the next person could not save anything', async () => {
    localStorage.clear();
    const { db } = await openApp({ signedIn: false });
    await waitFor(() => expect(auth.isLoading).toBe(false));
    await act(async () => {
      fromOtherTab(LEAVING, lead.id);
      await new Promise<void>(resolve => { indexedDB.deleteDatabase('HarvestProDB').onsuccess = () => resolve(); });
    });
    await expect(db.sync_queue.count()).rejects.toThrow();
    expect(reload()).not.toHaveBeenCalled();
    await act(async () => { fromOtherTab(LEAVING, null); await sleep(50); });
    expect(reload()).toHaveBeenCalledTimes(1);
  });

  it('its session was refused but another tab of the same person has a good one: carries on with it', async () => {
    const { db, wipe } = await openApp();
    await queueBin(db, 'mine', runner);
    putSession(otherTab(2), runner, 'second');
    putSession(otherTab(3), lead, 'of-lead', 9000);
    backend.refreshStatus = 400;
    const { supabase } = await import('@/services/supabase');
    await act(async () => { void supabase.auth.refreshSession(); await sleep(800); });
    expect(reload()).toHaveBeenCalledTimes(1);
    expect(wipe).not.toHaveBeenCalled();
    expect(screen.queryByLabelText(/password/i)).toBeNull();
    expect(sessionStorage.getItem(TAB_ID)).toBe('tab_2_zzz');
    expect(localStorage.getItem(otherTab(2))).toContain(runner.id);
  });
});

describe('the app is killed in the middle of a sign-out', () => {
  it('opening it again finishes the sign-out instead of going back in', async () => {
    localStorage.setItem(LEAVING, runner.id);
    putSession(otherTab(2), runner, 'second');
    const { wipe } = await openApp({ signedIn: false });
    await act(async () => { await sleep(600); });
    expect(auth.isAuthenticated).toBe(false);
    expect(wipe).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
    expect(localStorage.getItem(otherTab(2))).toBeNull();
    expect(localStorage.getItem(LEAVING)).toBeNull();
    expect(reload()).toHaveBeenCalledTimes(1);
  });

  it('and the account does not open meanwhile, however long the server takes', async () => {
    localStorage.setItem(LEAVING, runner.id);
    localStorage.setItem('harvestpro_push_endpoint', 'https://push.example.com/a');
    const quick = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/push_subscriptions')) await sleep(1500);
      return quick(input, init);
    }) as typeof fetch;
    await openApp({ signedIn: false });
    for (let i = 0; i < 10; i++) {
      await act(async () => { await sleep(100); });
      expect(screen.queryByText('inside')).toBeNull();
    }
    await waitFor(() => expect(reload()).toHaveBeenCalledTimes(1), { timeout: 3000 });
    globalThis.fetch = quick;
  });

  it('the sign-out cannot be finished now: the app still opens, and the next opening tries again', async () => {
    localStorage.setItem(LEAVING, runner.id);
    const actions = await import('./authActions');
    vi.spyOn(actions, 'finishSignOut').mockRejectedValue(new TypeError('Failed to fetch dynamically imported module'));
    await openApp();
    expect(screen.getByText('inside')).toBeTruthy();
    expect(localStorage.getItem(LEAVING)).toBe(runner.id);
  });
});
