/** Token caducado y sin renovar: nada sale como anónimo, y las lecturas pueden usar la copia sin señal */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fakeSession, nowSeconds, sleep, SESSION_KEY, TAB, type FakeUser } from '@/test/authBackend';
import { holdWithoutToken, patientGetSession } from './sessionGate';

const ana: FakeUser = { id: 'u1', email: 'a@test.nz', password: 'x', role: 'runner', full_name: 'TEST Ana', orchard_id: 'o1' };
const REST = 'http://db.test/rest/v1/pickers?select=id';
const anon = { headers: { Authorization: 'Bearer ANON', apikey: 'ANON' } };

const base = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();
const gated = holdWithoutToken(base as typeof fetch, 'ANON');
const signal = (online: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, value: online });
const store = (expiresIn: number) => {
  sessionStorage.setItem('harvestpro_tab_id', TAB);
  const session = fakeSession(ana, 'aal1', nowSeconds() + expiresIn);
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return session;
};

beforeEach(() => { base.mockReset().mockImplementation(async () => new Response('[]')); });
afterEach(() => { signal(true); sessionStorage.clear(); });

describe('holdWithoutToken', () => {
  it('nobody signed in: the request goes out as it is', async () => {
    await gated(REST, anon);
    expect(base).toHaveBeenCalledWith(REST, anon);
  });

  it('expired token: a write waits and never goes out as anonymous', async () => {
    store(-600);
    await expect(gated(REST, { ...anon, method: 'POST', body: '{}' })).rejects.toThrow(/^Failed to fetch/);
    await expect(gated('http://db.test/functions/v1/record-bucket', { ...anon, method: 'POST' })).rejects.toThrow(/^Failed to fetch/);
    expect(base).not.toHaveBeenCalled();
  });

  it('expired token: a read asks as that person, so the copy saved for them can answer', async () => {
    const session = store(-600);
    const res = await gated(REST, anon);
    expect(await res.text()).toBe('[]');
    const sent = new Headers(base.mock.calls[0][1]?.headers);
    expect(sent.get('Authorization')).toBe(`Bearer ${session.access_token}`);
    expect(sent.get('apikey')).toBe('ANON');
  });

  it('expired token refused by the server: it is a wait, not «you have no access»', async () => {
    store(-600);
    base.mockResolvedValue(new Response('{"message":"JWT expired"}', { status: 401 }));
    await expect(gated(REST, anon)).rejects.toThrow(/^Failed to fetch/);
  });

  it('signing in and recovering the password always go out', async () => {
    store(-600);
    await gated('http://db.test/auth/v1/token?grant_type=password', { ...anon, method: 'POST' });
    expect(base).toHaveBeenCalledOnce();
  });

  it('renewing the token without signal waits for the signal', async () => {
    store(-600);
    signal(false);
    const renewal = gated('http://db.test/auth/v1/token?grant_type=refresh_token', { ...anon, method: 'POST' });
    await sleep(20);
    expect(base).not.toHaveBeenCalled();
    signal(true);
    window.dispatchEvent(new Event('online'));
    await renewal;
    expect(base).toHaveBeenCalledOnce();
  });

  it.each([429, 500])('renewing answered %i: it is a wait, supabase-js must not drop the session', async status => {
    store(-600);
    base.mockResolvedValue(new Response('{}', { status }));
    const renewal = { ...anon, method: 'POST' };
    await expect(gated('http://db.test/auth/v1/token?grant_type=refresh_token', renewal)).rejects.toThrow(/^Failed to fetch/);
    // Un rechazo de verdad y el límite al entrar con contraseña llegan tal cual
    expect((await gated('http://db.test/auth/v1/token?grant_type=password', renewal)).status).toBe(status);
    base.mockResolvedValue(new Response('{}', { status: 400 }));
    expect((await gated('http://db.test/auth/v1/token?grant_type=refresh_token', renewal)).status).toBe(400);
  });
});

describe('patientGetSession', () => {
  type Answer = Awaited<ReturnType<Parameters<typeof patientGetSession>[0]>>;
  const nothing = { data: { session: null }, error: null } as Answer;

  it('with a valid token it is the one of supabase-js', async () => {
    store(3000);
    const real = vi.fn(async () => nothing);
    await patientGetSession(real)();
    expect(real).toHaveBeenCalledOnce();
  });

  it('expired without signal: answers at once and does not ask', async () => {
    store(-600);
    signal(false);
    const real = vi.fn(async () => nothing);
    expect((await patientGetSession(real)()).data.session).toBeNull();
    expect(real).not.toHaveBeenCalled();
  });

  it('expired with signal: one renewal for everybody, a pause if it fails, and again when the signal returns', async () => {
    store(-600);
    const real = vi.fn(async () => { await sleep(10); throw new DOMException('signal is aborted without reason', 'AbortError'); });
    const getSession = patientGetSession(real as unknown as () => Promise<Answer>);
    const answers = await Promise.all([getSession(), getSession(), getSession()]);
    expect(answers.every(a => a.data.session === null)).toBe(true);
    await getSession();
    expect(real).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event('online'));
    await getSession();
    expect(real).toHaveBeenCalledTimes(2);
  });
});
