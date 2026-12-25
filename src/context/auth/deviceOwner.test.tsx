/**
 * Móvil o PC compartido: si la sesión termina con la app cerrada, o entra otra
 * persona, las copias de la anterior (perfil, cuadrilla, respuestas de la API) no se
 * quedan. Lo que no se subió sí, con su dueño. Y reabrir sin señal no borra nada.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, waitFor, act, cleanup } from '@testing-library/react';
import {
  closeApp, fakeSession, installBackend, nowSeconds, setSignal, storeSession, SESSION_KEY, type FakeBackend, type FakeUser,
} from '@/test/authBackend';
import type { AuthContextType } from '../auth.types';

// El setup global no deja persistir el store; aquí es justo lo que se prueba
vi.unmock('@/stores/safeStorage');

const hr: FakeUser = {
  id: '11111111-1111-4111-8111-111111111111', email: 'hr@test.nz', password: 'secret-1', role: 'hr_admin',
  full_name: 'TEST HR', orchard_id: 'o1', privacy_consent_at: '2026-01-01',
};
const runner: FakeUser = {
  id: '22222222-2222-4222-8222-222222222222', email: 'runner@test.nz', password: 'secret-2', role: 'runner',
  full_name: 'TEST Runner', orchard_id: 'o1', privacy_consent_at: '2026-01-01',
};
const STORE_KEY = 'harvest-pro-storage';

let backend: FakeBackend;
let auth: AuthContextType;
let cacheNames: Set<string>;

/** Lo que HR dejó en el dispositivo: copias suyas y trabajo sin subir */
async function leftByHr({ ownerKey = false } = {}) {
  closeApp();
  const { db } = await import('@/services/db');
  await Promise.all(db.tables.map(t => t.clear()));
  await db.auth_cache.put({ id: hr.id, profile: { ...hr, is_active: true }, orchard_id: 'o1', cached_at: Date.now() });
  await db.sync_meta.put({ id: 'crypto-salt', value: 'salt', updated_at: 1 } as never);
  await db.sync_queue.put({ id: 'q1', type: 'BIN', timestamp: Date.now(), retryCount: 0, owner_id: hr.id, owner_name: hr.full_name, payload: { bin_id: 'b' } });
  await db.sync_conflicts.put({ id: 'c1', table: 'pickers', record_id: 'p1', local_values: { name: 'TEST Picker' } } as never);
  await db.message_queue.put({ id: 'm1', sender_id: hr.id, synced: 0, timestamp: 1 } as never);
  localStorage.setItem(STORE_KEY, JSON.stringify({
    state: { currentUser: { id: hr.id, name: hr.full_name, role: 'hr_admin' }, crew: [{ id: 'p1', name: 'TEST Picker' }], orchard: { id: 'o1' } },
    version: 0,
  }));
  localStorage.setItem('harvestpro_on_leave', JSON.stringify({ userId: hr.id, orchardId: 'o1', leaves: [{ pickerId: 'p1' }] }));
  localStorage.setItem('harvestpro_notification_prefs', JSON.stringify({ enabled: true, types: {} }));
  if (ownerKey) localStorage.setItem('harvestpro_data_owner', hr.id);
  cacheNames = new Set(['supabase-api-cache', 'harvestpro-photos', 'images', 'workbox-precache-v2']);
}

async function openApp({ tab }: { tab?: string } = {}) {
  closeApp();
  if (tab) sessionStorage.setItem('harvestpro_tab_id', tab);
  const { AuthProvider, useAuth } = await import('@/context/AuthContext');
  const { db } = await import('@/services/db');
  const { useHarvestStore } = await import('@/stores/useHarvestStore');
  await db.open();
  const Capture = () => { auth = useAuth(); return null; };
  render(<AuthProvider><Capture /></AuthProvider>);
  return { db, store: useHarvestStore };
}
type App = Awaited<ReturnType<typeof openApp>>;

async function expectNothingOfHr({ db, store }: App) {
  expect(await db.auth_cache.get(hr.id)).toBeUndefined();
  expect(cacheNames.has('supabase-api-cache')).toBe(false);
  expect(cacheNames.has('harvestpro-photos')).toBe(false);
  expect(await db.sync_conflicts.count()).toBe(0);
  expect(store.getState().crew).toEqual([]);
  expect(store.getState().currentUser).toBeNull();
  expect(localStorage.getItem(STORE_KEY) ?? '').not.toContain('TEST');
  expect(localStorage.getItem('harvestpro_on_leave')).toBeNull(); // quién está de permiso
}
async function expectUnsentWorkKept({ db }: App) {
  expect(await db.sync_queue.get('q1')).toMatchObject({ owner_id: hr.id });
  expect(await db.message_queue.get('m1')).toMatchObject({ sender_id: hr.id });
  expect(await db.sync_meta.get('crypto-salt')).toBeDefined();
  // Imágenes y app sin señal: no son de nadie
  expect([...cacheNames]).toEqual(['images', 'workbox-precache-v2']);
}

beforeEach(() => {
  backend = installBackend([hr, runner]);
  vi.stubGlobal('caches', {
    keys: async () => [...cacheNames],
    delete: async (name: string) => cacheNames.delete(name),
  });
});
afterEach(() => { cleanup(); setSignal(backend, true); vi.unstubAllGlobals(); localStorage.clear(); });

describe('copies of a person on a shared device', () => {
  it('the server refused the session with the app closed: they are gone at the login page', async () => {
    await leftByHr();
    storeSession(hr, 'aal1', -600);
    backend.refreshStatus = 400;
    const app = await openApp();
    await waitFor(() => expect(auth.isLoading).toBe(false), { timeout: 5000 });
    expect(auth.isAuthenticated).toBe(false);
    await waitFor(() => expectNothingOfHr(app));
    await expectUnsentWorkKept(app);
  });

  // Sin el apunte: la app anterior lo borraba al salir aunque la suscripción siguiera en el navegador
  it.each([true, false])('the server refused the session with the app closed: the phone stops getting the notices of that account (remembered: %s)', async remembered => {
    await leftByHr();
    const unsubscribe = vi.fn().mockResolvedValue(true);
    const subscription = { endpoint: 'https://push.test/hr', unsubscribe };
    vi.stubGlobal('PushManager', class {});
    vi.stubGlobal('Notification', { permission: 'granted' });
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { ready: Promise.resolve({ pushManager: { getSubscription: async () => subscription } }), addEventListener: vi.fn() },
    });
    if (remembered) localStorage.setItem('harvestpro_push_endpoint', subscription.endpoint);
    storeSession(hr, 'aal1', -600);
    backend.refreshStatus = 400;
    await openApp();
    await waitFor(() => expect(unsubscribe).toHaveBeenCalled(), { timeout: 5000 });
    expect(localStorage.getItem('harvestpro_push_endpoint')).toBeNull();
    Reflect.deleteProperty(navigator, 'serviceWorker');
  });

  it.each([{ ownerKey: false }, { ownerKey: true }])('a different person signs in: they are gone (%o)', async options => {
    await leftByHr(options);
    // Otra pestaña abierta todavía tiene sesión: al arrancar no se borra nada
    localStorage.setItem('sb-harvestpro-auth-tab_9_zzz', JSON.stringify(fakeSession(hr, 'aal1', nowSeconds() + 3000)));
    const app = await openApp({ tab: 'tab_1_abc' });
    await waitFor(() => expect(auth.isLoading).toBe(false), { timeout: 5000 });
    expect(app.store.getState().crew).toHaveLength(1);
    expect(cacheNames.has('supabase-api-cache')).toBe(true);

    await act(async () => { await auth.signIn(runner.email, runner.password); });
    expect(auth.currentRole).toBe('runner');
    await expectNothingOfHr(app);
    await expectUnsentWorkKept(app);
    await waitFor(async () => expect(await app.db.auth_cache.get(runner.id)).toBeDefined());
    expect(localStorage.getItem('harvestpro_data_owner')).toBe(runner.id);
    // Los avisos los activó la otra persona
    expect(localStorage.getItem('harvestpro_notification_prefs')).toBeNull();
  });

  it('the alert settings belong to who chose them: not to the next person, and back for the same one', async () => {
    const PREFS = 'harvestpro_notification_prefs';
    const on = JSON.stringify({ enabled: true, types: { visa_expiry: true, qc_reject: true, transport: true, attendance: true } });
    /** La sesión de RRHH termina con la app cerrada y entra `next` */
    const sessionEndsAndSignsIn = async (next: FakeUser) => {
      await leftByHr();
      localStorage.clear();
      storeSession(hr, 'aal1', 3000);
      await openApp();
      await waitFor(() => expect(auth.isAuthenticated).toBe(true), { timeout: 5000 });
      localStorage.setItem(PREFS, on);
      cleanup();
      storeSession(hr, 'aal1', -600);
      backend.refreshStatus = 400;
      await openApp();
      await waitFor(() => expect(auth.isLoading).toBe(false), { timeout: 5000 });
      await waitFor(() => expect(localStorage.getItem('harvestpro_data_owner')).toBeNull());
      backend.refreshStatus = null;
      await act(async () => { await auth.signIn(next.email, next.password); });
      expect(auth.isAuthenticated).toBe(true);
    };
    await sessionEndsAndSignsIn(hr);
    expect(localStorage.getItem(PREFS)).toBe(on);
    cleanup();
    await sessionEndsAndSignsIn(runner);
    expect(localStorage.getItem(PREFS)).toBeNull();
    // Que termine de entrar: si no, apunta el dueño a mitad de la prueba siguiente
    const { db } = await import('@/services/db');
    await waitFor(async () => expect(await db.auth_cache.get(runner.id)).toBeDefined());
    await waitFor(() => expect(localStorage.getItem('harvestpro_data_owner')).toBe(runner.id));
  });

  it('the same person reopens without signal: everything stays', async () => {
    await leftByHr();
    storeSession(hr, 'aal1', -600);
    setSignal(backend, false);
    const app = await openApp();
    await waitFor(() => expect(auth.isAuthenticated).toBe(true), { timeout: 3000 });
    expect(app.store.getState().crew).toHaveLength(1);
    expect(await app.db.auth_cache.get(hr.id)).toBeDefined();
    expect(cacheNames.has('supabase-api-cache')).toBe(true);
    expect(localStorage.getItem(SESSION_KEY)).not.toBeNull();
  });

  it('nobody signed in and a copy too old to open without signal: kept until the server decides', async () => {
    await leftByHr();
    const { db } = await import('@/services/db');
    await db.auth_cache.update(hr.id, { cached_at: 1 });
    storeSession(hr, 'aal1', -600);
    setSignal(backend, false);
    const app = await openApp();
    await waitFor(() => expect(auth.isLoading).toBe(false), { timeout: 3000 });
    expect(app.store.getState().crew).toHaveLength(1);
    backend.refreshStatus = 400;
    await act(async () => { setSignal(backend, true); window.dispatchEvent(new Event('online')); });
    await waitFor(() => expectNothingOfHr(app), { timeout: 5000 });
    await expectUnsentWorkKept(app);
  });

  it('the copies are of another person but mine is here too: I can open without signal', async () => {
    await leftByHr({ ownerKey: true });
    const { db } = await import('@/services/db');
    await db.auth_cache.put({ id: runner.id, profile: { ...runner, is_active: true }, orchard_id: 'o1', cached_at: Date.now() });
    storeSession(runner, 'aal1', -600);
    setSignal(backend, false);
    const app = await openApp();
    await waitFor(() => expect(auth.isAuthenticated).toBe(true), { timeout: 3000 });
    expect(auth.appUser?.id).toBe(runner.id);
    await expectNothingOfHr(app);
    await expectUnsentWorkKept(app);
  });
});
