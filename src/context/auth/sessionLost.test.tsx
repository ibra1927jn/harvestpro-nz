/**
 * Sesión perdida con el supabase-js de verdad: el cliente no se puede quedar
 * esperándose a sí mismo, y la caja de volver a entrar pide también el código 2FA.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act, cleanup, fireEvent } from '@testing-library/react';
import {
  answersWithin, closeApp, installBackend, json, sleep, storeSession, unlockPhone, SESSION_KEY, TOTP_CODE,
  type FakeBackend, type FakeUser,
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

let backend: FakeBackend;
let auth: AuthContextType;
const reload = () => vi.mocked(window.location.reload);

async function openApp(user: FakeUser, aal: 'aal1' | 'aal2', withGuard = false) {
  closeApp();
  backend = installBackend([runner, manager]);
  storeSession(user, aal, 3000);
  const { AuthProvider, useAuth } = await import('@/context/AuthContext');
  const { MFAGuard } = await import('@/components/MFAGuard');
  const { supabase } = await import('@/services/supabase');
  const { db } = await import('@/services/db');
  const { useHarvestStore } = await import('@/stores/useHarvestStore');
  await db.open();
  await Promise.all([db.bucket_queue.clear(), db.sync_queue.clear(), db.dead_letter_queue.clear()]);
  // Cerrar sesión borra la BD y recarga: aquí no hay recarga que vuelva a abrirla
  const wipe = vi.spyOn(db, 'delete').mockResolvedValue(undefined);
  useHarvestStore.setState({ currentUser: { id: user.id, name: user.full_name, role: user.role } });
  const App = () => <div data-testid="app">app</div>;
  const Capture = () => { auth = useAuth(); return null; };
  render(<AuthProvider><Capture />{withGuard ? <MFAGuard><App /></MFAGuard> : <App />}</AuthProvider>);
  await waitFor(() => expect(auth.isAuthenticated).toBe(true), { timeout: 5000 });
  if (withGuard) await waitFor(() => expect(screen.getByTestId('app')).toBeInTheDocument(), { timeout: 5000 });
  return { supabase, db, wipe };
}

type AppDb = Awaited<ReturnType<typeof openApp>>['db'];
const queueCheckIn = (db: AppDb, owner: FakeUser) => db.sync_queue.put({
  id: 'q1', type: 'ATTENDANCE', timestamp: Date.now(), retryCount: 0, owner_id: owner.id, owner_name: owner.full_name,
  payload: {
    action: 'check_in', picker_id: '33333333-3333-4333-8333-333333333333', orchard_id: 'o1',
    attendance_id: '44444444-4444-4444-8444-444444444444', at: new Date().toISOString(),
  },
});

beforeEach(() => reload().mockClear());
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('session lost (real supabase-js)', () => {
  it('server refuses the token, nothing unsent: signs out, wipes and keeps answering', async () => {
    const { supabase, wipe } = await openApp(runner, 'aal1');
    backend.refreshStatus = 400;
    await act(async () => { void supabase.auth.refreshSession(); await sleep(1500); });
    expect(reload()).toHaveBeenCalledTimes(1);
    expect(wipe).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
    expect(await answersWithin(supabase.from('pickers').select('id'), 3000)).toBe(true);
  });

  it('server refuses the token with unsent work: asks for the password and nothing is wiped', async () => {
    const { supabase, db, wipe } = await openApp(runner, 'aal1');
    await queueCheckIn(db, runner);
    backend.refreshStatus = 400;
    await act(async () => { void supabase.auth.refreshSession(); await sleep(1000); });
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
    expect(await answersWithin(supabase.from('pickers').select('id'), 3000)).toBe(true);
    expect(reload()).not.toHaveBeenCalled();
    expect(wipe).not.toHaveBeenCalled();
    expect(await db.sync_queue.count()).toBe(1);
  });

  it('person signs out with unsent work and says yes: signs out once', async () => {
    const { db } = await openApp(runner, 'aal1');
    await queueCheckIn(db, runner);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    let done = false;
    await act(async () => { void auth.signOut().then(() => { done = true; }); await sleep(4000); });
    expect(done).toBe(true);
    expect(reload()).toHaveBeenCalledTimes(1);
  });

  it('a manager who signs in again must type the 2FA code, and nothing is sent before it', async () => {
    const { supabase, db } = await openApp(manager, 'aal2', true);
    backend.handler = ({ url, claims }) => {
      if (url.pathname !== '/functions/v1/manage-attendance') return null;
      return claims?.aal === 'aal2'
        ? json({ id: 'shift-1', picker_id: 'p1', status: 'present', already_checked_in: false })
        : json({ error: 'Two-factor authentication required: verify your 2FA code and try again' }, 403);
    };
    await queueCheckIn(db, manager);
    backend.refreshStatus = 400;
    await act(async () => { void supabase.auth.refreshSession(); await sleep(1000); });
    backend.refreshStatus = null;
    backend.log.length = 0;
    const password = screen.getByLabelText(/password/i);
    fireEvent.change(password, { target: { value: manager.password } });
    await act(async () => { fireEvent.submit(password.closest('form')!); await sleep(1500); });

    // Solo con la contraseña: pantalla del código, la app no se ve y la cola espera
    const first = await screen.findByLabelText('OTP digit 1');
    expect(screen.queryByTestId('app')).toBeNull();
    expect(await db.dead_letter_queue.count()).toBe(0);
    expect(await db.sync_queue.count()).toBe(1);
    expect(backend.log.filter(l => l.includes('manage-attendance'))).toEqual([]);

    // Con el código entra y lo pendiente sale solo
    await act(async () => {
      fireEvent.paste(first, { clipboardData: { getData: () => TOTP_CODE } });
      await sleep(2000);
    });
    expect(screen.getByTestId('app')).toBeInTheDocument();
    await waitFor(async () => expect(await db.sync_queue.count()).toBe(0), { timeout: 5000 });
    expect(await db.dead_letter_queue.count()).toBe(0);
  });

  it.each([
    ['the person signs in again', async (_: Awaited<ReturnType<typeof openApp>>) => {
      const password = screen.getByLabelText(/password/i);
      fireEvent.change(password, { target: { value: runner.password } });
      fireEvent.submit(password.closest('form')!);
    }],
    ['the token is renewed', async ({ supabase }: Awaited<ReturnType<typeof openApp>>) => { await supabase.auth.refreshSession(); }],
  ])('buckets that did not go leave as soon as %s, without the wait between tries', async (name, back) => {
    const app = await openApp(runner, 'aal1');
    let refused = true;
    backend.handler = ({ url, body }) => {
      if (url.pathname !== '/functions/v1/record-bucket') return null;
      if (refused) return json({ error: 'Unauthorized' }, 401);
      return json({ results: (body as { scans: { id: string }[] }).scans.map(s => ({ id: s.id, status: 'saved' })) });
    };
    const { HarvestSyncBridge } = await import('@/components/common/HarvestSyncBridge');
    const { useHarvestStore } = await import('@/stores/useHarvestStore');
    render(<HarvestSyncBridge />);
    await act(() => useHarvestStore.getState().addBuckets([{ picker_id: 'p1', orchard_id: 'o1', quality_grade: 'A', timestamp: new Date().toISOString() }]));
    await waitFor(() => expect(backend.log.some(l => l.includes('record-bucket'))).toBe(true), { timeout: 6000 });
    if (name === 'the person signs in again') {
      backend.refreshStatus = 400;
      await act(async () => { void app.supabase.auth.refreshSession(); await sleep(1000); });
      backend.refreshStatus = null;
    }
    refused = false;
    await act(() => back(app));
    await waitFor(() => expect(useHarvestStore.getState().buckets[0].synced).toBe(true), { timeout: 1500 });
  }, 15_000);

  it('shared phone: another person can carry on, and the unsent work stays with its owner', async () => {
    const { supabase, db, wipe } = await openApp(runner, 'aal1');
    await queueCheckIn(db, runner);
    backend.refreshStatus = 400;
    await act(async () => { void supabase.auth.refreshSession(); await sleep(1000); });
    fireEvent.click(screen.getByRole('button', { name: /another account/i }));
    await waitFor(() => expect(reload()).toHaveBeenCalledTimes(1));
    expect(wipe).not.toHaveBeenCalled();
    expect(await db.auth_cache.count()).toBe(0);
    expect(await db.sync_queue.get('q1')).toMatchObject({ owner_id: runner.id });
  });

  it('unlocking the phone with the same session does not hide the app', async () => {
    await openApp(manager, 'aal2', true);
    const before = screen.getByTestId('app');
    await act(async () => { unlockPhone(); await sleep(500); });
    expect(screen.getByTestId('app')).toBe(before);
  });
});
