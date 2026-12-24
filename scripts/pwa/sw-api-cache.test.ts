// @vitest-environment node
/**
 * Qué respuestas de la API guarda el service worker (public/sw-api-cache.js) para
 * abrir las pantallas de campo sin señal: nunca las de RRHH, nómina, auditoría,
 * archivos ni datos de contacto; cada una con caducidad y solo para quien la pidió.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, beforeEach } from 'vitest';
import type { UserConfig } from 'vite';

const ROOT = join(__dirname, '..', '..');
const API = 'https://demo.supabase.co';
const DAY = 24 * 60 * 60 * 1000;

interface CacheKeyArgs { request: Request }
interface StoredArgs { cacheName: string; request: Request; cachedResponse: Response | null }
interface ApiCache {
  CACHE_NAME: string;
  MAX_AGE_SECONDS: number;
  isStorable(url: URL, request: Request): boolean;
  keyFor(args: CacheKeyArgs): Promise<Request>;
  stamp(args: { response: Response }): Promise<Response | null>;
  freshOnly(args: StoredArgs): Promise<Response | null>;
}

/** Cache Storage en memoria: guarda también la petición, con sus cabeceras, como el navegador */
class FakeCache {
  entries = new Map<string, Response>();
  requests = new Map<string, Request>();
  async keys() { return [...this.entries.keys()].map(u => this.requests.get(u) ?? new Request(u)); }
  async match(r: Request) { return this.entries.get(r.url)?.clone(); }
  async put(r: Request, answer: Response) { this.entries.set(r.url, answer); this.requests.set(r.url, r); }
  async delete(r: Request) { this.requests.delete(r.url); return this.entries.delete(r.url); }
}

let cache: FakeCache;
let listeners: Map<string, (e: { waitUntil(p: Promise<unknown>): void }) => void>;

function loadWorker(): ApiCache {
  const code = readFileSync(join(ROOT, 'public', 'sw-api-cache.js'), 'utf8');
  listeners = new Map();
  cache = new FakeCache();
  const self: Record<string, unknown> = {
    addEventListener: (type: string, l: never) => { listeners.set(type, l); },
    caches: { has: async () => true, open: async () => cache },
  };
  new Function('self', 'caches', code)(self, self.caches);
  return self.hpApiCache as ApiCache;
}

const tokenOf = (sub?: string, askedAt = Date.now()) => {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'HS256' })}.${b64(sub ? { sub, role: 'authenticated', name: 'Māia', iat: Math.floor(askedAt / 1000) } : { role: 'anon' })}.x`;
};
const ask = (path: string, sub: string | undefined = 'person-a', api = API) => {
  const request = new Request(`${api}${path}`, { headers: { apikey: 'public-key', authorization: `Bearer ${tokenOf(sub)}` } });
  return { url: new URL(request.url), request };
};
const storable = (path: string, sub?: string) => {
  const { url, request } = ask(path, sub);
  return api.isStorable(url, request);
};

let api: ApiCache;
beforeEach(() => { api = loadWorker(); });

describe('service worker: which API answers are stored', () => {
  it.each([
    '/rest/v1/hr_documents?select=*',
    '/rest/v1/contracts?select=id,hourly_rate',
    '/rest/v1/leave_requests?select=id,picker_id',
    '/rest/v1/payroll_exports?select=*',
    '/rest/v1/pay_weeks?select=*',
    '/rest/v1/audit_logs?select=*',
    '/rest/v1/allowed_registrations?select=*',
    '/rest/v1/privacy_consent_log?select=*',
    '/rest/v1/api_keys?select=*',
    '/rest/v1/some_table_added_next_year?select=*',
    '/rest/v1/users?select=*&id=eq.1',
    '/rest/v1/users?order=full_name.asc',
    '/rest/v1/users?select=id,full_name,email',
    '/rest/v1/users?select=id,phone',
    '/rest/v1/chat_messages?select=*,sender:users(full_name,email)',
    '/rest/v1/chat_messages?select=*,sender:users(*)',
    '/storage/v1/object/sign/hr-documents/o1/passport/a.pdf?token=abc',
    '/auth/v1/user',
    '/functions/v1/calculate-payroll?week=1',
  ])('never stores %s', path => {
    expect(storable(path)).toBe(false);
  });

  it.each([
    '/rest/v1/orchards?select=*',
    '/rest/v1/harvest_settings?select=*',
    '/rest/v1/pickers?select=*&team_leader_id=eq.1',
    '/rest/v1/daily_attendance?select=*,picker:pickers(id,name,picker_id)',
    '/rest/v1/bucket_records?select=*',
    '/rest/v1/row_assignments?select=id,row_number',
    '/rest/v1/block_rows?select=id',
    '/rest/v1/bins?select=*',
    '/rest/v1/conversations?select=*',
    '/rest/v1/chat_messages?select=*,sender:users(full_name)',
    '/rest/v1/users?select=id,full_name,role,avatar_url,is_active',
  ])('stores what the field screens need without signal: %s', path => {
    expect(storable(path)).toBe(true);
  });

  it('stores nothing when it does not know who is asking (no session)', () => {
    const anon = ask('/rest/v1/orchards?select=*', '');
    anon.request.headers.set('authorization', `Bearer ${tokenOf()}`);
    expect(api.isStorable(anon.url, anon.request)).toBe(false);
    const none = new Request(`${API}/rest/v1/orchards?select=*`);
    expect(api.isStorable(new URL(none.url), none)).toBe(false);
    const broken = new Request(none.url, { headers: { authorization: 'Bearer not-a-token' } });
    expect(api.isStorable(new URL(broken.url), broken)).toBe(false);
  });

  // Solo se aceptaba *.supabase.co: con un Supabase propio no se guardaba nada para trabajar sin señal
  it.each(['http://127.0.0.1:54321', 'http://192.168.1.20:54321', 'https://api.example.org'])('a Supabase of our own is the same: %s', host => {
    const fieldList = ask('/rest/v1/pickers?select=*', 'person-a', host);
    expect(api.isStorable(fieldList.url, fieldList.request)).toBe(true);
    const contracts = ask('/rest/v1/contracts?select=*', 'person-a', host);
    expect(api.isStorable(contracts.url, contracts.request)).toBe(false);
  });

  it('ignores what is not asked with the key of our API', () => {
    const { url, request } = ask('/rest/v1/orchards?select=*');
    request.headers.delete('apikey');
    expect(api.isStorable(url, request)).toBe(false);
  });
});

describe('service worker: a stored answer is only for the person who asked', () => {
  it('two people asking for the same address get different entries', async () => {
    const path = '/rest/v1/pickers?select=*';
    const a = await api.keyFor(ask(path, 'person-a'));
    const b = await api.keyFor(ask(path, 'person-b'));
    expect(a.url).not.toBe(b.url);
    // La misma persona, con otro token (se renueva cada hora), la misma entrada
    expect((await api.keyFor(ask(path, 'person-a'))).url).toBe(a.url);
  });
});

describe('service worker: stored answers have a maximum age', () => {
  const answer = () => new Response('[{"id":1}]', { status: 200, headers: { 'content-range': '0-0/1' } });

  it('writes down when it was stored, keeping body and headers', async () => {
    const stamped = await api.stamp({ response: answer() });
    expect(stamped?.headers.get('content-range')).toBe('0-0/1');
    expect(await stamped?.json()).toEqual([{ id: 1 }]);
    const key = await api.keyFor(ask('/rest/v1/pickers?select=*'));
    const fresh = await api.stamp({ response: answer() });
    expect(await api.freshOnly({ cacheName: api.CACHE_NAME, request: key, cachedResponse: fresh })).toBe(fresh);
  });

  it('does not serve an old answer, and deletes it', async () => {
    const key = await api.keyFor(ask('/rest/v1/pickers?select=*'));
    const old = (await api.stamp({ response: answer() })) as Response;
    const headers = new Headers(old.headers);
    headers.set('x-hp-stored-at', String(Date.now() - api.MAX_AGE_SECONDS * 1000 - 1000));
    const expired = new Response('[]', { headers });
    cache.entries.set(key.url, expired);
    expect(await api.freshOnly({ cacheName: api.CACHE_NAME, request: key, cachedResponse: expired })).toBeNull();
    expect(cache.entries.size).toBe(0);
    // Sin fecha (guardada por una versión anterior) tampoco vale
    expect(await api.freshOnly({ cacheName: api.CACHE_NAME, request: key, cachedResponse: new Response('[]') })).toBeNull();
    expect(await api.freshOnly({ cacheName: api.CACHE_NAME, request: key, cachedResponse: null })).toBeNull();
  });

  it('the limit is the same 7 days as the profile kept for starting without signal', () => {
    expect(api.MAX_AGE_SECONDS * 1000).toBe(7 * DAY);
  });

  it('only stores correct answers', async () => {
    expect(await api.stamp({ response: new Response('{}', { status: 500 }) })).toBeNull();
    expect(await api.stamp({ response: new Response('[]', { status: 206 }) })).toBeNull();
  });
});

describe('service worker: answers stored by earlier versions', () => {
  /** Como las guardaba la versión anterior: la petición entera, con el token de quien preguntó */
  const oldCopy = (path: string, sub?: string, askedAt?: number, body = '[{"id":1}]') => {
    const headers: HeadersInit = sub ? { apikey: 'public-key', authorization: `Bearer ${tokenOf(sub, askedAt)}` } : {};
    return cache.put(new Request(`${API}${path}`, { headers }), new Response(body, { headers: { 'content-range': '0-0/1' } }));
  };
  const takeOver = async () => {
    let done: Promise<unknown> = Promise.resolve();
    listeners.get('activate')?.({ waitUntil: p => { done = p; } });
    await done;
  };

  it('HR and contact data, and copies that do not say whose they are, are deleted', async () => {
    const mine = await api.keyFor(ask('/rest/v1/pickers?select=*'));
    await cache.put(mine, (await api.stamp({ response: new Response('[]') })) as Response);
    await oldCopy('/rest/v1/hr_documents?select=*', 'hr-1');
    await oldCopy('/rest/v1/contracts?select=*', 'hr-1');
    await oldCopy('/rest/v1/leave_requests?select=*', 'tl-1');
    await oldCopy('/rest/v1/users?select=*&id=eq.1', 'tl-1');
    await oldCopy('/rest/v1/bins?select=*');
    await takeOver();
    expect([...cache.entries.keys()]).toEqual([mine.url]);
  });

  // Se actualiza con señal, se cierra la app y se abre en el huerto sin señal: el pase
  // de lista salía vacío ese día
  it('what the field screens need passes to whoever asked for it, with its real age and without the token', async () => {
    const path = '/rest/v1/pickers?select=*&team_leader_id=eq.tl-1';
    const askedAt = Date.now() - 2 * DAY;
    await oldCopy(path, 'tl-1', askedAt);
    await takeOver();
    const key = await api.keyFor(ask(path, 'tl-1'));
    expect([...cache.entries.keys()]).toEqual([key.url]);
    expect(cache.requests.get(key.url)?.headers.get('authorization')).toBeNull();
    const cachedResponse = await cache.match(key) as Response;
    expect(Number(cachedResponse.headers.get('x-hp-stored-at'))).toBe(Math.floor(askedAt / 1000) * 1000);
    expect(cachedResponse.headers.get('content-range')).toBe('0-0/1');
    const served = await api.freshOnly({ cacheName: api.CACHE_NAME, request: key, cachedResponse });
    expect(await served?.json()).toEqual([{ id: 1 }]);
  });

  it('does not replace a newer answer, and drops what is past the maximum age', async () => {
    const key = await api.keyFor(ask('/rest/v1/pickers?select=*', 'tl-1'));
    await cache.put(key, (await api.stamp({ response: new Response('["new"]') })) as Response);
    await oldCopy('/rest/v1/pickers?select=*', 'tl-1');
    await oldCopy('/rest/v1/orchards?select=*', 'tl-1', Date.now() - 8 * DAY);
    await takeOver();
    expect([...cache.entries.keys()]).toEqual([key.url]);
    expect(await (await cache.match(key))?.json()).toEqual(['new']);
  });

  it('with no room left on the phone the private copies are deleted all the same', async () => {
    await oldCopy('/rest/v1/pickers?select=*', 'hr-1');
    await oldCopy('/rest/v1/hr_documents?select=*', 'hr-1');
    cache.put = async () => { throw new DOMException('full', 'QuotaExceededError'); };
    await takeOver();
    expect(cache.entries.size).toBe(0);
  });

  it('own copies past the maximum age are also cleared on a later update', async () => {
    const key = await api.keyFor(ask('/rest/v1/pickers?select=*', 'tl-1'));
    await cache.put(key, new Response('[]', { headers: { 'x-hp-stored-at': String(Date.now() - 8 * DAY) } }));
    await takeOver();
    expect(cache.entries.size).toBe(0);
  });
});

describe('vite.config: the service worker uses these rules', () => {
  it('has one route for the API, with the rules above and an expiry', async () => {
    const source = readFileSync(join(ROOT, 'vite.config.ts'), 'utf8');
    expect(source).toMatch(/importScripts: \[[^\]]*'\/sw-api-cache\.js'/);
    const { apiCacheRoute } = await import('./api-cache-route');
    const calls: string[] = [];
    const fake = {
      isStorable: () => { calls.push('isStorable'); return true; },
      keyFor: async () => { calls.push('keyFor'); return new Request(API); },
      stamp: async () => { calls.push('stamp'); return null; },
      freshOnly: async () => { calls.push('freshOnly'); return null; },
    };
    // Workbox copia el texto de estas funciones dentro de sw.js: no pueden usar nada de fuera
    const revive = (fn: unknown) => new Function('self', `return (${String(fn)})`)({ hpApiCache: fake }) as (a: unknown) => unknown;
    const { url, request } = ask('/rest/v1/pickers?select=*');
    expect(revive(apiCacheRoute.urlPattern)({ url, request })).toBe(true);
    const plugin = apiCacheRoute.options.plugins[0];
    await revive(plugin.cacheKeyWillBeUsed)({ request });
    await revive(plugin.cacheWillUpdate)({ response: new Response('[]') });
    await revive(plugin.cachedResponseWillBeUsed)({ cacheName: 'x', request, cachedResponse: null });
    expect(calls).toEqual(['isStorable', 'keyFor', 'stamp', 'freshOnly']);
    expect(apiCacheRoute.handler).toBe('NetworkFirst');
    expect(apiCacheRoute.options.cacheName).toBe(api.CACHE_NAME);
    expect(apiCacheRoute.options.expiration.maxAgeSeconds).toBe(api.MAX_AGE_SECONDS);
    expect((await import('../../vite.config')).default as unknown as () => UserConfig).toBeTypeOf('function');
  });
});
