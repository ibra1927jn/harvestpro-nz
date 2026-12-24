/**
 * Servidor falso (GoTrue + PostgREST) detrás de `fetch` para los tests de sesión:
 * el código de la app y supabase-js son los de verdad. Los tests que sustituyen
 * `supabase.auth` no ven los bloqueos del cliente (llamar a supabase.auth dentro
 * de onAuthStateChange lo dejaba esperándose a sí mismo).
 */
import { vi } from 'vitest';

export interface FakeUser {
  id: string;
  email: string;
  password: string;
  role: string;
  full_name: string;
  orchard_id: string | null;
  team_id?: string | null;
  privacy_consent_at?: string | null;
  is_active?: boolean;
  factors?: { id: string; status: 'verified' | 'unverified'; factor_type: 'totp' }[];
}

export interface FakeClaims {
  sub: string;
  aal: 'aal1' | 'aal2';
  exp: number;
  session_id: string;
}

export interface FakeRequest {
  url: URL;
  method: string;
  body: unknown;
  /** null = llega con la clave anónima */
  claims: FakeClaims | null;
}

export interface FakeBackend {
  online: boolean;
  /** Las peticiones no contestan nunca (señal de mentira) */
  hang: boolean;
  /** Estado con el que se rechaza la renovación del token (sesión cerrada en el servidor) */
  refreshStatus: number | null;
  users: FakeUser[];
  log: string[];
  /** Respuesta propia del test; null = la normal */
  handler?: (req: FakeRequest) => Response | null;
}

export const TAB = 'tab_1_abc';
export const SESSION_KEY = `sb-harvestpro-auth-${TAB}`;
/** Código 2FA que acepta el servidor falso */
export const TOTP_CODE = '123456';

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
export const nowSeconds = () => Math.floor(Date.now() / 1000);
export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function accessToken(claims: FakeClaims): string {
  const payload = { ...claims, role: 'authenticated', amr: [{ method: 'password', timestamp: 1 }] };
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload)}.${b64('sig')}`;
}

const authUser = (u: FakeUser) => ({
  id: u.id,
  aud: 'authenticated',
  email: u.email,
  factors: (u.factors ?? []).map(f => ({ ...f, friendly_name: 'App', created_at: '2026-01-01', updated_at: '2026-01-01' })),
  user_metadata: {},
  app_metadata: {},
  created_at: '2026-01-01',
});

/** Respuesta de GoTrue con la sesión; el refresh token lleva dentro persona, sesión y nivel */
export function fakeSession(u: FakeUser, aal: 'aal1' | 'aal2', expiresAt: number, sessionId = 'session-1') {
  return {
    access_token: accessToken({ sub: u.id, aal, exp: expiresAt, session_id: sessionId }),
    refresh_token: `rt|${u.id}|${sessionId}|${aal}`,
    expires_in: 3600,
    expires_at: expiresAt,
    token_type: 'bearer',
    user: authUser(u),
  };
}

function claimsOf(headers: Headers): FakeClaims | null {
  try {
    const payload = (headers.get('authorization') ?? '').replace('Bearer ', '').split('.')[1];
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString()) as Partial<FakeClaims>;
    return claims.sub ? (claims as FakeClaims) : null;
  } catch {
    return null;
  }
}

export function installBackend(users: FakeUser[]): FakeBackend {
  const b: FakeBackend = { online: true, hang: false, refreshStatus: null, users, log: [] };
  let sessions = 0;

  const byId = (id: string | undefined) => b.users.find(u => u.id === id);
  const answer = (req: FakeRequest): Response => {
    const { url, method, claims } = req;
    const body = (req.body ?? {}) as Record<string, string>;
    const custom = b.handler?.(req);
    if (custom) return custom;
    if (url.pathname === '/auth/v1/token') {
      if (url.searchParams.get('grant_type') === 'password') {
        const u = b.users.find(x => x.email === body.email && x.password === body.password);
        if (!u) return json({ code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400);
        sessions++;
        return json(fakeSession(u, 'aal1', nowSeconds() + 3600, `password-${sessions}`));
      }
      if (b.refreshStatus) return json({ code: b.refreshStatus, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' }, b.refreshStatus);
      const [, id, sessionId, aal] = (body.refresh_token ?? '').split('|');
      const u = byId(id);
      return u
        ? json(fakeSession(u, aal as 'aal1' | 'aal2', nowSeconds() + 3600, sessionId))
        : json({ code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' }, 400);
    }
    if (url.pathname === '/auth/v1/logout') return new Response(null, { status: 204 });
    const me = byId(claims?.sub);
    if (url.pathname.endsWith('/challenge')) return json({ id: 'challenge-1', type: 'totp', expires_at: nowSeconds() + 300 });
    if (url.pathname.endsWith('/verify') && me && claims) {
      return body.code === TOTP_CODE
        ? json(fakeSession(me, 'aal2', nowSeconds() + 3600, claims.session_id))
        : json({ code: 422, error_code: 'mfa_verification_failed', msg: 'Invalid TOTP code entered' }, 422);
    }
    if (url.pathname === '/auth/v1/user') {
      if (!me) return json({ code: 401, msg: 'no user' }, 401);
      if (method === 'PUT' && body.password) {
        if (me.factors?.some(f => f.status === 'verified') && claims?.aal !== 'aal2') {
          return json({ code: 401, error_code: 'insufficient_aal', msg: 'AAL2 session is required' }, 401);
        }
        if (body.password === me.password) {
          return json({ code: 422, error_code: 'same_password', msg: 'New password should be different from the old password.' }, 422);
        }
        me.password = body.password;
      }
      return json(authUser(me));
    }
    if (url.pathname === '/rest/v1/users' && method === 'GET') {
      const wanted = byId(url.searchParams.get('id')?.replace('eq.', ''));
      if (!wanted || wanted.id !== claims?.sub) return json([]);
      const { password: _password, factors: _factors, ...row } = wanted;
      return json([{ is_active: true, privacy_consent_at: null, team_id: null, ...row }]);
    }
    if (url.pathname === '/rest/v1/orchards') {
      if (!claims) return json([]);
      const all = [{ id: 'o1', name: 'Orchard 1', total_rows: 10 }, { id: 'o2', name: 'Orchard 2', total_rows: 10 }];
      const id = url.searchParams.get('id')?.replace('eq.', '');
      const rows = id ? all.filter(o => o.id === id) : all;
      return json(rows);
    }
    return json([]);
  };

  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const method = (init.method ?? 'GET').toUpperCase();
    if (!b.online) {
      b.log.push(`OFFLINE ${method} ${url.pathname}`);
      throw new TypeError('Failed to fetch');
    }
    if (b.hang) {
      b.log.push(`HANG ${method} ${url.pathname}`);
      return new Promise<Response>((_, reject) => {
        init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
      });
    }
    const claims = claimsOf(new Headers(init.headers));
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : null;
    b.log.push(`${method} ${url.pathname}${url.search}${claims ? ` as ${claims.sub}@${claims.aal}` : ' anon'}`);
    // `single()` espera un objeto, no una lista
    const res = answer({ url, method, body, claims });
    if (new Headers(init.headers).get('accept')?.includes('vnd.pgrst.object')) {
      const rows = (await res.clone().json()) as unknown[];
      if (Array.isArray(rows)) {
        return rows.length === 1 ? json(rows[0]) : json({ code: 'PGRST116', message: 'no rows', details: null, hint: null }, 406);
      }
    }
    return res;
  }) as typeof fetch;
  return b;
}

/** El móvil pierde o recupera la señal (navigator.onLine + servidor) */
export function setSignal(b: FakeBackend, online: boolean): void {
  b.online = online;
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: online });
}

/** Desbloquear el móvil: la app vuelve a primer plano */
export function unlockPhone(): void {
  document.dispatchEvent(new Event('visibilitychange'));
}

/** Deja en el navegador la sesión de `u`, como si ya hubiera entrado antes */
export function storeSession(u: FakeUser, aal: 'aal1' | 'aal2', expiresInSeconds: number, sessionId?: string): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify(fakeSession(u, aal, nowSeconds() + expiresInSeconds, sessionId)));
}

// Temporizadores y escuchas que deja la app: al cerrarla mueren con ella. Sin
// esto, la app del test anterior seguía viva y enviaba la cola del siguiente.
const leftovers: (() => void)[] = [];
for (const name of ['setTimeout', 'setInterval'] as const) {
  const real = globalThis[name] as unknown as (...args: unknown[]) => ReturnType<typeof setTimeout>;
  Object.assign(globalThis, {
    [name]: (...args: unknown[]) => {
      const id = real(...args);
      leftovers.push(() => clearTimeout(id));
      return id;
    },
  });
}
for (const target of [window, document]) {
  const real = target.addEventListener.bind(target);
  target.addEventListener = (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
    real(type, listener, options);
    leftovers.push(() => target.removeEventListener(type, listener, options));
  };
}

/** Módulos nuevos y sessionStorage vacío: lo que pasa al cerrar y volver a abrir la app */
export function closeApp(): void {
  leftovers.splice(0).forEach(stop => stop());
  vi.resetModules();
  sessionStorage.clear();
}

/** ¿Contesta la promesa en ese plazo? */
export function answersWithin(p: PromiseLike<unknown>, ms: number): Promise<boolean> {
  return Promise.race([
    Promise.resolve(p).then(() => true, () => true),
    new Promise<boolean>(resolve => setTimeout(() => resolve(false), ms)),
  ]);
}

export const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
