/** La contraseña vale pero la ficha no se puede leer (el servidor falla justo ahí): aún no se está dentro */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { closeApp, installBackend, json, setSignal, type FakeBackend, type FakeUser } from '@/test/authBackend';
import type { AuthContextType } from '../auth.types';

const runner: FakeUser = {
  id: '11111111-1111-4111-8111-111111111111', email: 'runner@test.nz', password: 'secret-1', role: 'runner',
  full_name: 'Runner One', orchard_id: 'o1', privacy_consent_at: '2026-01-01',
};

let backend: FakeBackend;
let auth: AuthContextType;

beforeEach(async () => {
  backend = installBackend([runner]);
  const { db } = await import('@/services/db');
  await Promise.all(db.tables.map(t => t.clear()));
});
afterEach(() => { cleanup(); setSignal(backend, true); vi.restoreAllMocks(); });

describe('signing in when the profile cannot be read', () => {
  it('stays out, and the next answer of the server lets the person in without typing anything', async () => {
    closeApp();
    const { AuthProvider, useAuth } = await import('@/context/AuthContext');
    const { supabase } = await import('@/services/supabase');
    const Capture = () => { auth = useAuth(); return null; };
    render(<AuthProvider><Capture /></AuthProvider>);
    await waitFor(() => expect(auth.isLoading).toBe(false));

    backend.handler = ({ url }) => (url.pathname === '/rest/v1/users' ? json({ message: '504 upstream' }, 504) : null);
    await act(async () => { await auth.signIn(runner.email, runner.password); });
    expect(auth).toMatchObject({ isAuthenticated: false, isLoading: false, currentRole: null });

    backend.handler = undefined;
    await act(async () => { await supabase.auth.refreshSession(); });
    await waitFor(() => expect(auth).toMatchObject({ isAuthenticated: true, currentRole: 'runner' }));
  }, 20_000);
});
