/**
 * Cerrar sesión con cubetas sin subir (AuthProvider y Dexie reales).
 * «Mi cuenta», el menú de escritorio y la sesión caducada llaman a signOut o a
 * handleSessionLost: ninguno puede borrar cubetas sin avisar.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act, waitFor, cleanup } from '@testing-library/react';

const USER_ID = vi.hoisted(() => 'aaaaaaaa-1111-4111-8111-111111111111');
const h = vi.hoisted(() => ({
  onChange: null as null | ((event: string, session: unknown) => Promise<void>),
  refresh: vi.fn(),
}));

vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('@/services/supabase', () => ({
  supabase: {
    removeAllChannels: vi.fn(),
    getChannels: () => [],
    realtime: { setAuth: vi.fn() },
    auth: {
      getSession: async () => ({ data: { session: { user: { id: USER_ID } } } }),
      signOut: vi.fn(async () => ({ error: null })),
      refreshSession: h.refresh,
      onAuthStateChange: (cb: (event: string, session: unknown) => Promise<void>) => {
        h.onChange = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
    },
  },
}));
vi.mock('@/repositories/auth-context.repository', () => ({
  authContextRepository: {
    getUserProfile: vi.fn(async () => ({
      data: { id: USER_ID, email: 'test-runner@example.test', full_name: 'TEST Runner', role: 'runner', orchard_id: 'o1', is_active: true },
      error: null,
    })),
    getAllOrchards: vi.fn(async () => [{ id: 'o1', name: 'TEST Orchard', total_rows: 10 }]),
    getFirstOrchardId: vi.fn(async () => 'o1'),
    assignOrchard: vi.fn(),
  },
}));
vi.mock('@/config/analytics', () => ({ analytics: new Proxy({}, { get: () => () => undefined }) }));
vi.mock('@/config/sentry', () => ({ setSentryUser: vi.fn(), clearSentryUser: vi.fn() }));
vi.mock('@/services/edgeFunctionWarmup.service', () => ({ edgeFunctionWarmupService: { start: vi.fn(), stop: vi.fn() } }));
vi.mock('@/services/notification.service', () => ({ notificationService: { stopChecking: vi.fn(), resume: async () => undefined } }));
vi.mock('@/services/push.service', () => ({ pushService: { forgetDevice: async () => undefined } }));
vi.mock('@/services/deviceTrust.service', () => ({ clearDeviceTrust: async () => undefined }));

import { AuthProvider, useAuth } from '@/context/AuthContext';
import { offlineService } from '@/services/offline.service';
import { db } from '@/services/db';

let auth: ReturnType<typeof useAuth>;
const Probe = () => { auth = useAuth(); return null; };

async function signedInWithBuckets(n: number) {
  render(<AuthProvider><Probe /></AuthProvider>);
  await waitFor(() => expect(auth.isAuthenticated).toBe(true));
  if (!db.isOpen()) await db.open();
  await db.bucket_queue.clear();
  for (let i = 0; i < n; i++) {
    await offlineService.queueBucket({
      id: crypto.randomUUID(), picker_id: 'TEST-1', orchard_id: 'o1', quality_grade: 'A',
      timestamp: '2026-04-15T09:00:00+12:00', scanned_by: USER_ID,
    });
  }
}
async function bucketsOnPhone(): Promise<number> {
  if (!db.isOpen()) await db.open();
  return db.bucket_queue.count();
}

describe('sign-out with bucket scans that were not uploaded (sync_queue empty)', () => {
  beforeEach(() => { h.refresh.mockReset(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('asks first and keeps everything when the person cancels', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await signedInWithBuckets(3);
    let closed: boolean | undefined;
    await act(async () => { closed = await auth.signOut(); });
    expect(confirm).toHaveBeenCalledOnce();
    expect(confirm.mock.calls[0][0]).toContain('3');
    expect(closed).toBe(false);
    expect(await bucketsOnPhone()).toBe(3);
    expect(auth.isAuthenticated).toBe(true);
  });

  it('a session lost by itself keeps the scans and asks to sign in again', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await signedInWithBuckets(3);
    await act(async () => { await h.onChange?.('SIGNED_OUT', null); });
    // No se intenta renovar: SIGNED_OUT llega cuando la sesión ya no está guardada
    await waitFor(() => expect(auth.needsReAuth).toBe(true));
    expect(h.refresh).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
    expect(await bucketsOnPhone()).toBe(3);
  });

  it('with nothing pending it signs out without asking', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await signedInWithBuckets(0);
    let closed: boolean | undefined;
    await act(async () => { closed = await auth.signOut(); });
    expect(confirm).not.toHaveBeenCalled();
    expect(closed).toBe(true);
  });
});
