/**
 * Reabrir la app sin señal cuando el token (1 h) ya caducó: se entra con la sesión
 * y el perfil guardados en el móvil, nada se envía hasta tener un token válido, y
 * al volver la señal se renueva y sale lo pendiente.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, renderHook, screen, waitFor, act, cleanup } from '@testing-library/react';
import {
  closeApp, installBackend, json, setSignal, sleep, storeSession, SESSION_KEY, type FakeBackend, type FakeUser,
} from '@/test/authBackend';
import type { AuthContextType } from '../auth.types';

const runner: FakeUser = {
  id: '11111111-1111-4111-8111-111111111111', email: 'runner@test.nz', password: 'secret-1', role: 'runner',
  full_name: 'Runner One', orchard_id: 'o1', privacy_consent_at: '2026-01-01',
};
const manager: FakeUser = {
  id: '22222222-2222-4222-8222-222222222222', email: 'boss@test.nz', password: 'secret-2', role: 'manager',
  full_name: 'Boss', orchard_id: 'o1', privacy_consent_at: '2026-01-01',
  factors: [{ id: 'factor-1', status: 'verified', factor_type: 'totp' }],
};
const DAY = 24 * 60 * 60 * 1000;

let backend: FakeBackend;
let auth: AuthContextType;

async function openApp() {
  closeApp();
  const { AuthProvider, useAuth } = await import('@/context/AuthContext');
  const { MFAGuard } = await import('@/components/MFAGuard');
  const { supabase } = await import('@/services/supabase');
  const { db } = await import('@/services/db');
  await db.open();
  const Capture = () => { auth = useAuth(); return null; };
  const App = () => <div data-testid="app">app</div>;
  render(<AuthProvider><Capture /><MFAGuard><App /></MFAGuard></AuthProvider>);
  return { supabase, db };
}
/** El perfil se guardó en el móvil la última vez que hubo señal */
async function profileOnPhone(user: FakeUser, savedAt = Date.now()) {
  closeApp();
  const { db } = await import('@/services/db');
  const { password: _password, factors: _factors, ...profile } = user;
  await db.auth_cache.put({ id: user.id, profile: { is_active: true, ...profile }, orchard_id: user.orchard_id, cached_at: savedAt });
}
const goOnline = async () => {
  setSignal(backend, true);
  window.dispatchEvent(new Event('online'));
  await sleep(400);
};

beforeEach(async () => {
  backend = installBackend([runner, manager]);
  const { db } = await import('@/services/db');
  await Promise.all(db.tables.map(t => t.clear()));
});
afterEach(() => { cleanup(); setSignal(backend, true); vi.restoreAllMocks(); });

describe('reopening the app with an expired token', () => {
  it('no signal: opens with what is on the phone, without waiting', async () => {
    await profileOnPhone(runner);
    storeSession(runner, 'aal1', -600);
    setSignal(backend, false);
    const { supabase } = await openApp();
    await waitFor(() => expect(auth.isAuthenticated).toBe(true), { timeout: 2500 });
    expect(auth).toMatchObject({ currentRole: 'runner', userName: 'Runner One', orchardId: 'o1' });
    expect(auth.user?.id).toBe(runner.id);
    // Nadie se queda esperando a un servidor que no está
    const started = Date.now();
    await act(async () => { await supabase.from('pickers').select('id'); });
    expect(Date.now() - started).toBeLessThan(1000);
    expect(localStorage.getItem(SESSION_KEY)).not.toBeNull();
  });

  it('opened without signal: the rest of the profile and the privacy notice arrive with the signal', async () => {
    await profileOnPhone({ ...runner, privacy_consent_at: null });
    runner.privacy_consent_at = null;
    storeSession(runner, 'aal1', -600);
    setSignal(backend, false);
    await openApp();
    await waitFor(() => expect(auth.isAuthenticated).toBe(true), { timeout: 2500 });
    expect(auth.needsPrivacyConsent).toBe(false);
    await act(goOnline);
    await waitFor(() => expect(auth.needsPrivacyConsent).toBe(true), { timeout: 3000 });
    expect(auth.orchardName).toBe('Orchard 1');
    runner.privacy_consent_at = '2026-01-01';
  });

  it('no signal, a manager with the 2FA already done: opens too', async () => {
    await profileOnPhone(manager);
    storeSession(manager, 'aal2', -600);
    setSignal(backend, false);
    await openApp();
    await waitFor(() => expect(auth.isAuthenticated).toBe(true), { timeout: 2500 });
    expect(await screen.findByTestId('app', {}, { timeout: 1500 })).toBeInTheDocument();
  });

  it('no signal, a manager who had not typed the 2FA code: stays out until there is signal', async () => {
    await profileOnPhone(manager);
    storeSession(manager, 'aal1', -600);
    setSignal(backend, false);
    await openApp();
    expect(await screen.findByRole('alert', {}, { timeout: 2500 })).toBeInTheDocument();
    expect(screen.queryByTestId('app')).toBeNull();
    await act(goOnline);
    // La pantalla del código se descarga aparte: con la máquina cargada tarda más de 3 s
    expect(await screen.findByLabelText('OTP digit 1', {}, { timeout: 10_000 })).toBeInTheDocument();
  }, 20_000);

  it('a signal that never answers: opens in a few seconds', async () => {
    await profileOnPhone(runner);
    storeSession(runner, 'aal1', -600);
    backend.hang = true;
    await openApp();
    await waitFor(() => expect(auth.isAuthenticated).toBe(true), { timeout: 5000 });
    expect(auth.currentRole).toBe('runner');
  });

  it('the same with a token that is still good: the list of orchards does not hold the app back', async () => {
    await profileOnPhone(runner);
    storeSession(runner, 'aal1', 3000);
    backend.hang = true;
    await openApp();
    await waitFor(() => expect(auth.isAuthenticated).toBe(true), { timeout: 9000 });
    expect(auth.currentRole).toBe('runner');
  }, 12000);

  it('a list of orchards that arrives late is shown when it arrives', async () => {
    storeSession(runner, 'aal1', 3000);
    const quick = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/rest/v1/orchards')) await sleep(4000);
      return quick(input, init);
    }) as typeof fetch;
    await openApp();
    await waitFor(() => expect(auth.isAuthenticated).toBe(true), { timeout: 3500 });
    expect(auth.orchardName).toBe('');
    await waitFor(() => expect(auth.orchardName).toBe('Orchard 1'), { timeout: 4000 });
    globalThis.fetch = quick;
  }, 10000);

  it('a copy older than 7 days does not open the app, and the signal lets the person in', async () => {
    await profileOnPhone(runner, Date.now() - 8 * DAY);
    storeSession(runner, 'aal1', -600);
    setSignal(backend, false);
    await openApp();
    await waitFor(() => expect(auth.isLoading).toBe(false), { timeout: 2500 });
    expect(auth.isAuthenticated).toBe(false);
    // La pantalla de entrar dice que es la señal, no que avise a RRHH
    const { useProfileProblem } = await import('@/services/registration.service');
    expect(renderHook(() => useProfileProblem()).result.current).toBe('offline');
    await act(goOnline);
    await waitFor(() => expect(auth.isAuthenticated).toBe(true), { timeout: 3000 });
  });

  it('nothing is sent until the token is renewed; then the queue goes out as that person', async () => {
    await profileOnPhone(runner);
    storeSession(runner, 'aal1', -600);
    setSignal(backend, false);
    const { db } = await openApp();
    await waitFor(() => expect(auth.isAuthenticated).toBe(true), { timeout: 2500 });
    const { syncService } = await import('@/services/sync.service');
    await db.sync_queue.put({
      id: 'q1', type: 'BIN', timestamp: Date.now(), retryCount: 0,
      payload: { action: 'status', bin_id: '33333333-3333-4333-8333-333333333333', status: 'full' },
    });
    // Hay antena pero el servidor de sesiones aún no contesta: todo espera, nada va como anónimo
    setSignal(backend, true);
    backend.handler = ({ url }) => (url.pathname === '/auth/v1/token' ? json({ message: 'down' }, 503) : null);
    void syncService.processQueue();
    const { useHarvestStore } = await import('@/stores/useHarvestStore');
    const { uploadPendingBuckets } = await import('@/services/bucket-upload.service');
    useHarvestStore.setState({
      buckets: [{ id: 'b1', picker_id: 'p1', orchard_id: 'o1', quality_grade: 'A', timestamp: new Date().toISOString(), synced: false }],
    });
    const upload = uploadPendingBuckets();
    await act(() => sleep(1500));
    expect(backend.log.filter(l => /\/(rest|functions)\/v1\//.test(l))).toEqual([]);
    expect(await db.sync_queue.get('q1')).toMatchObject({ retryCount: 0 });

    backend.handler = ({ url, method, claims }) =>
      url.pathname === '/rest/v1/bins' && method === 'PATCH' && claims?.sub === runner.id
        ? json([{ id: '33333333-3333-4333-8333-333333333333' }])
        : null;
    await act(goOnline);
    await upload;
    await waitFor(async () => expect(await db.sync_queue.count()).toBe(0), { timeout: 20_000 });
    expect(await db.dead_letter_queue.count()).toBe(0);
    expect(backend.log.filter(l => l.includes('/rest/v1/') && l.endsWith('anon'))).toEqual([]);
  }, 40_000);

  it('the server refuses the session when the signal returns: it ends there', async () => {
    await profileOnPhone(runner);
    storeSession(runner, 'aal1', -600);
    setSignal(backend, false);
    const { db } = await openApp();
    const wipe = vi.spyOn(db, 'delete').mockResolvedValue(undefined);
    await waitFor(() => expect(auth.isAuthenticated).toBe(true), { timeout: 2500 });
    backend.refreshStatus = 400;
    await act(goOnline);
    await waitFor(() => expect(wipe).toHaveBeenCalled(), { timeout: 5000 });
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  });

  it('the server refuses the session just while the app opens with what is on the phone: it does not stay half open', async () => {
    await profileOnPhone(runner);
    storeSession(runner, 'aal1', -600);
    // La respuesta llega pasados los 3 s de espera, con el perfil del móvil leyéndose
    const quick = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (!String(input).includes('grant_type=refresh_token')) return quick(input, init);
      await sleep(3150);
      return json({ code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' }, 400);
    }) as typeof fetch;
    closeApp();
    const { db } = await import('@/services/db');
    const read = db.auth_cache.get.bind(db.auth_cache) as (id: string) => Promise<unknown>;
    vi.spyOn(db.auth_cache, 'get').mockImplementation((async (id: string) => { const row = await read(id); await sleep(400); return row; }) as never);
    const wipe = vi.spyOn(db, 'delete').mockResolvedValue(undefined);
    const { AuthProvider, useAuth } = await import('@/context/AuthContext');
    const Capture = () => { auth = useAuth(); return null; };
    render(<AuthProvider><Capture /></AuthProvider>);
    await waitFor(() => expect(wipe).toHaveBeenCalled(), { timeout: 8000 });
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  }, 15_000);
});
