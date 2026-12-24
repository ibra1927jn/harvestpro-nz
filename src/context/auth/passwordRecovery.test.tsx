/**
 * Enlace «he olvidado mi contraseña» con el supabase-js de verdad: antes que nada se
 * elige una contraseña nueva (los roles con 2FA ponen antes su código), también tras
 * recargar o cerrar la app a medias. Antes el enlace entraba directo sin pedirla.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act, cleanup, fireEvent } from '@testing-library/react';
import {
  closeApp, fakeSession, installBackend, nowSeconds, setSignal, sleep, TOTP_CODE, type FakeBackend, type FakeUser,
} from '@/test/authBackend';
import type { AuthContextType } from '../auth.types';

let backend: FakeBackend;
let auth: AuthContextType;
let runner: FakeUser;
let manager: FakeUser;

async function openApp() {
  cleanup();
  closeApp();
  const { AuthProvider, useAuth } = await import('@/context/AuthContext');
  const { MFAGuard } = await import('@/components/MFAGuard');
  const { NewPasswordGate } = await import('@/components/auth/NewPasswordGate');
  const { db } = await import('@/services/db');
  await db.open();
  const Capture = () => { auth = useAuth(); return null; };
  render(
    <AuthProvider>
      <Capture />
      <MFAGuard><NewPasswordGate><div data-testid="app">app</div></NewPasswordGate></MFAGuard>
    </AuthProvider>
  );
}
/** Dirección a la que lleva el enlace del correo */
const openLink = async (user: FakeUser) => {
  const s = fakeSession(user, 'aal1', nowSeconds() + 3600, 'recovery-1');
  const hash = `#access_token=${s.access_token}&refresh_token=${encodeURIComponent(s.refresh_token)}&expires_in=3600&expires_at=${s.expires_at}&token_type=bearer&type=recovery`;
  // El setup global cambia window.location por un objeto fijo: no sigue al historial
  Object.assign(window.location, { href: `http://localhost:3000/login${hash}`, hash });
  await openApp();
  // Lo que hace el navegador cuando supabase-js quita los datos de la dirección
  Object.assign(window.location, { href: 'http://localhost:3000/login', hash: '' });
};
const newPassword = () => screen.findByLabelText('New password', {}, { timeout: 5000 });
async function choose(next: string, repeat = next) {
  fireEvent.change(await newPassword(), { target: { value: next } });
  fireEvent.change(screen.getByLabelText('Repeat new password'), { target: { value: repeat } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: /save and continue/i })); await sleep(300); });
}

beforeEach(async () => {
  runner = {
    id: '11111111-1111-4111-8111-111111111111', email: 'runner@test.nz', password: 'forgotten-1', role: 'runner',
    full_name: 'TEST Runner', orchard_id: 'o1', privacy_consent_at: null,
  };
  manager = {
    id: '22222222-2222-4222-8222-222222222222', email: 'boss@test.nz', password: 'forgotten-2', role: 'manager',
    full_name: 'TEST Boss', orchard_id: 'o1', privacy_consent_at: '2026-01-01',
    factors: [{ id: 'factor-1', status: 'verified', factor_type: 'totp' }],
  };
  backend = installBackend([runner, manager]);
});
afterEach(() => { cleanup(); setSignal(backend, true); vi.restoreAllMocks(); });

describe('password reset link', () => {
  it('asks for a new password before anything else, with the rules of My account', async () => {
    await openLink(runner);
    await newPassword();
    expect(screen.queryByTestId('app')).toBeNull();
    // El aviso de privacidad (esta persona no lo ha aceptado) espera su turno
    expect(screen.queryByText(/privacy/i)).toBeNull();
    await choose('short');
    expect(await screen.findByRole('alert')).toHaveTextContent('at least 8 characters');
    await choose('long-enough-1', 'long-enough-2');
    expect(await screen.findByRole('alert')).toHaveTextContent('do not match');
    await choose('forgotten-1');
    expect(await screen.findByRole('alert')).toHaveTextContent('must differ');
    expect(runner.password).toBe('forgotten-1');

    await choose('brand-new-1');
    expect(await screen.findByTestId('app')).toBeInTheDocument();
    expect(runner.password).toBe('brand-new-1');
    // Quien tuviera la contraseña vieja se queda fuera en los demás dispositivos; aquí no
    expect(backend.log.filter(l => l.includes('/auth/v1/logout'))).toEqual([
      expect.stringContaining('scope=others'),
    ]);
    expect(auth.isAuthenticated).toBe(true);
    // Y no se vuelve a pedir al reabrir
    await openApp();
    expect(await screen.findByTestId('app', {}, { timeout: 5000 })).toBeInTheDocument();
  });

  it('closing the app halfway does not skip it', async () => {
    await openLink(runner);
    await newPassword();
    await openApp();
    await newPassword();
    expect(screen.queryByTestId('app')).toBeNull();
  });

  it('a manager types the 2FA code first', async () => {
    await openLink(manager);
    const digit = await screen.findByLabelText('OTP digit 1', {}, { timeout: 5000 });
    expect(screen.queryByLabelText('New password')).toBeNull();
    await act(async () => { fireEvent.paste(digit, { clipboardData: { getData: () => TOTP_CODE } }); await sleep(500); });
    await choose('brand-new-2');
    expect(await screen.findByTestId('app')).toBeInTheDocument();
    expect(manager.password).toBe('brand-new-2');
  });

  it('a field person who has a 2FA of their own is asked for the code when it is needed', async () => {
    runner.factors = [{ id: 'factor-9', status: 'verified', factor_type: 'totp' }];
    await openLink(runner);
    await choose('brand-new-3');
    const digit = await screen.findByLabelText('OTP digit 1');
    await act(async () => { fireEvent.paste(digit, { clipboardData: { getData: () => TOTP_CODE } }); await sleep(800); });
    expect(await screen.findByTestId('app')).toBeInTheDocument();
    expect(runner.password).toBe('brand-new-3');
  });

  it('failing to sign out the other devices does not stop the person', async () => {
    backend.handler = ({ url }) => (url.pathname === '/auth/v1/logout' ? json500() : null);
    await openLink(runner);
    await choose('brand-new-4');
    expect(await screen.findByTestId('app')).toBeInTheDocument();
  });

  it('the answer to the first attempt was lost but the password was saved: trying again goes on', async () => {
    let lost = 0;
    backend.handler = ({ url, method, body }) => {
      if (url.pathname !== '/auth/v1/user' || method !== 'PUT' || lost++) return null;
      runner.password = (body as { password: string }).password;
      throw new TypeError('Failed to fetch');
    };
    await openLink(runner);
    await choose('brand-new-5');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await choose('brand-new-5');
    expect(await screen.findByTestId('app')).toBeInTheDocument();
    // También el resto: fuera los demás dispositivos
    expect(backend.log.filter(l => l.includes('/auth/v1/logout'))).toHaveLength(1);
  });

  it('an expired or already used link says so on the sign-in page', async () => {
    const hash = '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired';
    Object.assign(window.location, { href: `http://localhost:3000/login${hash}`, hash });
    cleanup();
    closeApp();
    const { AuthProvider } = await import('@/context/AuthContext');
    const { default: Login } = await import('@/pages/Login');
    const { MemoryRouter } = await import('react-router-dom');
    render(<MemoryRouter><AuthProvider><Login /></AuthProvider></MemoryRouter>);
    Object.assign(window.location, { href: 'http://localhost:3000/login', hash: '' });
    expect(await screen.findByText(/link has expired or was already used/i, {}, { timeout: 5000 })).toBeInTheDocument();
  });

  it('halfway and then without signal: the person can work, and is asked when the signal returns', async () => {
    await openLink(runner);
    await newPassword();
    setSignal(backend, false);
    await openApp();
    expect(await screen.findByTestId('app', {}, { timeout: 5000 })).toBeInTheDocument();
    await act(async () => { setSignal(backend, true); window.dispatchEvent(new Event('online')); await sleep(300); });
    await waitFor(() => expect(screen.queryByTestId('app')).toBeNull());
    await newPassword();
  });

  it('a normal sign-in is not asked', async () => {
    await openApp();
    await act(async () => { await auth.signIn(runner.email, runner.password); });
    expect(await screen.findByTestId('app')).toBeInTheDocument();
  });
});

const json500 = () => new Response('{"msg":"down"}', { status: 500, headers: { 'content-type': 'application/json' } });
