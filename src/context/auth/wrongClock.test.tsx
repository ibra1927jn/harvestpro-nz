/**
 * Móvil con el reloj mal puesto (horas de diferencia): la caducidad de la sesión llega con
 * la hora del servidor. Adelantado, el token nacía caducado: uno nuevo por consulta y la
 * ficha no se releía nunca. Atrasado, se usaba horas después de caducar.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, waitFor, act, cleanup } from '@testing-library/react';
import {
  closeApp, fakeSession, installBackend, json, sleep, unlockPhone, SESSION_KEY, TAB, type FakeBackend, type FakeUser,
} from '@/test/authBackend';
import type { AuthContextType } from '../auth.types';

const HOUR = 3_600_000;
const realNow = Date.now.bind(Date);
const serverSeconds = () => Math.floor(realNow() / 1000);
let backend: FakeBackend;
let auth: AuthContextType;
let ana: FakeUser;
let clock: ReturnType<typeof vi.spyOn>;
const phoneClockOffBy = (ms: number) => { clock = vi.spyOn(Date, 'now').mockImplementation(() => realNow() + ms); };
const renewals = () => backend.log.filter(l => l.includes('grant_type=refresh_token')).length;

async function openApp() {
  const { AuthProvider, useAuth } = await import('@/context/AuthContext');
  const { supabase } = await import('@/services/supabase');
  const { db } = await import('@/services/db');
  await db.open();
  const Capture = () => { auth = useAuth(); return null; };
  render(<AuthProvider><Capture /></AuthProvider>);
  await waitFor(() => expect(auth.isLoading).toBe(false), { timeout: 5000 });
  return supabase;
}

beforeEach(() => {
  closeApp();
  localStorage.clear();
  sessionStorage.setItem('harvestpro_tab_id', TAB);
  ana = {
    id: 'aaaaaaaa-0000-4000-8000-000000000001', email: 'ana@test.nz', password: 'pw', role: 'runner',
    full_name: 'TEST Ana', orchard_id: 'o1', privacy_consent_at: '2026-01-01',
  };
  backend = installBackend([ana]);
  // El servidor va con su hora, no con la del móvil
  backend.handler = ({ url, claims }) => {
    if (url.pathname === '/auth/v1/token') return json(fakeSession(ana, 'aal1', serverSeconds() + 3600));
    if (claims && claims.exp < serverSeconds()) return json({ code: 'PGRST301', message: 'JWT expired' }, 401);
    return null;
  };
});
afterEach(() => { cleanup(); clock?.mockRestore(); });

describe('phone clock hours off', () => {
  it('ahead: reads do not ask for a new token each time, and a change made by an admin arrives', async () => {
    phoneClockOffBy(2 * HOUR);
    const supabase = await openApp();
    await act(async () => { await auth.signIn(ana.email, ana.password); });
    for (let i = 0; i < 5; i++) await supabase.from('pickers').select('id');
    expect(renewals()).toBe(0);
    ana.role = 'team_leader';
    await act(async () => { unlockPhone(); await sleep(300); });
    await waitFor(() => expect(auth.currentRole).toBe('team_leader'), { timeout: 3000 });
  });

  it('behind: the token is renewed when it really expires', async () => {
    phoneClockOffBy(-2 * HOUR);
    const supabase = await openApp();
    await act(async () => { await auth.signIn(ana.email, ana.password); });
    const { isTokenExpired, readStoredSession } = await import('@/services/storedSession');
    expect(isTokenExpired(readStoredSession()!)).toBe(false);
    clock.mockRestore();
    phoneClockOffBy(-HOUR); // pasa una hora
    expect(isTokenExpired(readStoredSession()!)).toBe(true);
    await supabase.from('pickers').select('id');
    expect(renewals()).toBe(1);
  });

  it('it was ahead and somebody puts it right: asks for a new token instead of using a dead one for hours', async () => {
    // Guardada con el reloj 2 h adelantado; ya pasó la hora que dura
    const old = fakeSession(ana, 'aal1', serverSeconds() - 60);
    localStorage.setItem(SESSION_KEY, JSON.stringify({ ...old, expires_at: old.expires_at + 7200 }));
    const supabase = await openApp();
    await waitFor(() => expect(auth.isAuthenticated).toBe(true), { timeout: 3000 });
    expect(renewals()).toBe(1);
    expect((await supabase.from('pickers').select('id')).error).toBeNull();
    expect(renewals()).toBe(1);
  });
});
