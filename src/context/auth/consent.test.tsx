/**
 * Aviso de privacidad (Ley de Privacidad NZ 2020): se decide con el perfil recién
 * leído, se entre como se entre; nunca bloquea a nadie sin señal, y no se da por
 * aceptado si el registro del consentimiento no se guardó.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act, cleanup, fireEvent } from '@testing-library/react';
import {
  closeApp, installBackend, json, setSignal, sleep, storeSession, type FakeBackend, type FakeUser,
} from '@/test/authBackend';
import type { AuthContextType } from '../auth.types';

const TODAY = '2026-01-01T00:00:00Z';
let person: FakeUser;
let backend: FakeBackend;
let auth: AuthContextType;

async function openApp() {
  closeApp();
  const { AuthProvider, useAuth } = await import('@/context/AuthContext');
  const Capture = () => { auth = useAuth(); return null; };
  render(<AuthProvider><Capture /></AuthProvider>);
  await waitFor(() => expect(auth.isLoading).toBe(false), { timeout: 10_000 });
  await act(() => sleep(50));
}
const notice = () => screen.queryByTestId('privacy-consent-modal');
async function accept() {
  fireEvent.scroll(screen.getByTestId('privacy-consent-content'));
  await act(async () => { fireEvent.click(screen.getByTestId('privacy-consent-accept')); await sleep(200); });
}
/** El servidor guarda la fecha como el de verdad (PATCH de la propia fila) */
const savesConsent: NonNullable<FakeBackend['handler']> = ({ url, method, body }) => {
  if (url.pathname !== '/rest/v1/users' || method !== 'PATCH') return null;
  Object.assign(person, body);
  return new Response(null, { status: 204 });
};

beforeEach(() => {
  person = {
    id: '11111111-1111-4111-8111-111111111111', email: 'new@test.nz', password: 'secret-1', role: 'runner',
    full_name: 'New Runner', orchard_id: 'o1', privacy_consent_at: null,
  };
  backend = installBackend([person]);
  backend.handler = savesConsent;
  setSignal(backend, true);
});
afterEach(() => { cleanup(); setSignal(backend, true); });

describe('privacy notice', () => {
  it('is shown after signing in, with the role in the sign-in event', async () => {
    await openApp();
    const { analytics } = await import('@/config/analytics');
    const login = vi.spyOn(analytics, 'trackLogin');
    let result: Awaited<ReturnType<AuthContextType['signIn']>> | undefined;
    await act(async () => { result = await auth.signIn(person.email, person.password); await sleep(50); });
    expect(notice()).toBeInTheDocument();
    expect(result?.profile?.role).toBe('runner');
    expect(login).toHaveBeenCalledWith('runner', 'o1');
  });

  it('is shown when the app is reopened without having accepted it', async () => {
    storeSession(person, 'aal1', 3000);
    await openApp();
    expect(notice()).toBeInTheDocument();
  });

  it('once accepted it is recorded and does not come back, also from the copy on the phone', async () => {
    storeSession(person, 'aal1', 3000);
    await openApp();
    await accept();
    expect(notice()).toBeNull();
    expect(person.privacy_consent_at).toBeTruthy();
    expect(backend.log.filter(l => l.startsWith('POST /rest/v1/privacy_consent_log'))).toHaveLength(1);
    const { db } = await import('@/services/db');
    expect((await db.auth_cache.get(person.id))?.profile).toMatchObject({ privacy_consent_at: person.privacy_consent_at });
    expect(auth.appUser?.privacy_consent_at).toBe(person.privacy_consent_at);
  });

  it('is not taken as accepted if the consent record was refused, and does not lock the person out', async () => {
    backend.handler = req => req.url.pathname === '/rest/v1/privacy_consent_log'
      ? json({ code: '42501', message: 'refused' }, 403)
      : savesConsent(req);
    storeSession(person, 'aal1', 3000);
    await openApp();
    await accept();
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(person.privacy_consent_at).toBeNull();
    fireEvent.click(screen.getByTestId('privacy-consent-later'));
    expect(notice()).toBeNull();
  });

  it('never blocks a person without signal, and comes back with it', async () => {
    storeSession(person, 'aal1', 3000);
    await openApp();
    expect(notice()).toBeInTheDocument();
    // Se va la señal con el aviso delante
    await act(async () => { setSignal(backend, false); window.dispatchEvent(new Event('offline')); });
    expect(notice()).toBeNull();
    await act(async () => { setSignal(backend, true); window.dispatchEvent(new Event('online')); });
    expect(notice()).toBeInTheDocument();
  });

  it('is not decided from the copy on the phone', async () => {
    storeSession(person, 'aal1', 3000);
    await openApp();
    cleanup();
    // Aceptó en otro móvil; este se reabre sin señal con la copia antigua
    person.privacy_consent_at = TODAY;
    setSignal(backend, false);
    await openApp();
    expect(auth.isAuthenticated).toBe(true);
    await act(async () => { setSignal(backend, true); window.dispatchEvent(new Event('online')); });
    expect(notice()).toBeNull();
  });
});
