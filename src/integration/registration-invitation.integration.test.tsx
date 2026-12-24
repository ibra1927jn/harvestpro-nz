/**
 * Alta con enlace de invitación, de punta a punta: la pantalla de entrada, el
 * AuthProvider y supabase-js de verdad; solo se simula el servidor (con las
 * respuestas que da GoTrue v2 y la migración 20261224045000).
 *
 * Lo que no puede volver a pasar: que se pierda UNA petición y la persona se
 * quede con cuenta, sin perfil y sin ninguna salida (ni explicación).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const TOKEN = 'ab'.repeat(32);
const EMAIL = 'new.person@example.nz';
const PASSWORD = 'Good-Pass-1';

interface Server {
  online: boolean;
  /** Se pierde la RESPUESTA de esta petición (el servidor sí la hizo) */
  loseAnswerOf: string | null;
  invitation: { token: string; email: string; status: 'valid' | 'used' | 'expired'; claimedBy: string | null };
  account: { id: string; email: string; password: string } | null;
  profile: Record<string, unknown> | null;
  /** El paso del perfil falla dentro del alta */
  profileStepFails: boolean;
  confirmEmail: boolean;
  /** La sesión se abrió desde un correo (recuperar contraseña), no con la contraseña */
  openedByMail: boolean;
  calls: string[];
}
let server: Server;
const realFetch = globalThis.fetch;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

function session(id: string) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, aal: 'aal1', exp, role: 'authenticated' })}.c2ln`;
  return {
    access_token: token, refresh_token: 'rt', expires_in: 3600, expires_at: exp, token_type: 'bearer',
    user: { id, aud: 'authenticated', email: EMAIL, identities: [{ id }], user_metadata: {}, app_metadata: {}, created_at: '2026-01-01' },
  };
}
function createProfile(id: string) {
  server.profile = {
    id, email: EMAIL, full_name: 'New Person', role: 'runner', orchard_id: 'o1', is_active: true,
    privacy_consent_at: '2026-12-24T00:00:00Z',
  };
  server.invitation.status = 'used';
}

function handle(path: string, method: string, body: Record<string, unknown> | null): Response {
  const inv = server.invitation;
  switch (`${method} ${path}`) {
    case 'POST /rest/v1/rpc/check_invitation':
      if (body?.p_token !== inv.token) return json([]);
      return json([inv.status === 'valid' && !inv.claimedBy
        ? { status: 'valid', email: inv.email, full_name: 'New Person' }
        : { status: inv.claimedBy ? 'used' : inv.status, email: null, full_name: null }]);
    case 'POST /auth/v1/signup': {
      if (server.account) return json({ code: 422, error_code: 'user_already_exists', msg: 'User already registered' }, 422);
      const token = (body?.data as { invite_token?: string } | undefined)?.invite_token;
      if (token !== undefined && (token !== inv.token || inv.status !== 'valid' || body?.email !== inv.email)) {
        return json({ code: 500, error_code: 'unexpected_failure', msg: 'Database error saving new user' }, 500);
      }
      server.account = { id: 'u-new', email: String(body?.email), password: String(body?.password) };
      if (token) {
        inv.claimedBy = 'u-new';
        if (!server.profileStepFails) createProfile('u-new');
      }
      return server.confirmEmail ? json(session('u-new').user) : json(session('u-new'));
    }
    case 'POST /auth/v1/token':
      if (server.account && body?.password === server.account.password) {
        server.openedByMail = false;
        return json(session(server.account.id));
      }
      return json({ code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400);
    case 'POST /rest/v1/rpc/complete_registration':
      if (server.profile) return json('ready');
      if (body?.p_token === inv.token && inv.status === 'valid' && server.openedByMail) return json('password_needed');
      if (inv.claimedBy === server.account?.id || (body?.p_token === inv.token && inv.status === 'valid')) {
        createProfile('u-new');
        return json('ready');
      }
      return json(body?.p_token === inv.token ? inv.status : 'no_invitation');
    case 'GET /rest/v1/users':
      return json(server.profile ? [server.profile] : []);
    case 'POST /rest/v1/users': // el servidor ya no acepta un perfil escrito a mano sin haber gastado el enlace
      return json({ code: '42501', message: 'No invitation for this account' }, 403);
    case 'GET /rest/v1/orchards':
      return json([{ id: 'o1', name: 'Orchard 1', total_rows: 10 }]);
    default:
      return json([]);
  }
}

// test-setup cambia window.location por una copia fija; aquí hace falta la dirección real
const frozenLocation = window.location;
Object.defineProperty(window, 'location', {
  configurable: true,
  writable: true,
  value: Object.defineProperties({ ...frozenLocation }, {
    search: { get: () => new URL(document.URL).search },
    pathname: { get: () => new URL(document.URL).pathname },
  }),
});

beforeEach(() => {
  vi.resetModules();
  sessionStorage.clear();
  localStorage.clear();
  server = {
    online: true, loseAnswerOf: null, account: null, profile: null, profileStepFails: false, confirmEmail: false, openedByMail: false, calls: [],
    invitation: { token: TOKEN, email: EMAIL, status: 'valid', claimedBy: null },
  };
  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    if (!server.online) throw new TypeError('Failed to fetch');
    const method = (init.method ?? 'GET').toUpperCase();
    server.calls.push(`${method} ${url.pathname}`);
    const res = handle(url.pathname, method, typeof init.body === 'string' ? JSON.parse(init.body) : null);
    if (server.loseAnswerOf === url.pathname) {
      server.loseAnswerOf = null;
      throw new TypeError('Failed to fetch');
    }
    return res;
  }) as typeof fetch;
});
afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
  window.history.replaceState(null, '', '/');
});

/** Abre la app en /login (con el enlace o sin él), como una pestaña nueva o una recarga */
async function open(search = '') {
  cleanup();
  vi.resetModules();
  window.history.replaceState(null, '', `/login${search}`);
  const { AuthProvider } = await import('@/context/AuthContext');
  const { I18nProvider, prepareInitialLocale } = await import('@/i18n');
  await prepareInitialLocale(); // como index.tsx
  const Login = (await import('@/pages/Login')).default;
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/runner" element={<div>RUNNER HOME</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    </I18nProvider>
  );
}
const link = `?invite=${TOKEN}`;
const passwordBox = () => document.querySelector('input[type="password"]') as HTMLInputElement;
const emailBox = () => document.querySelector('input[type="email"]') as HTMLInputElement;

async function register() {
  await screen.findByDisplayValue(EMAIL);
  fireEvent.change(screen.getByPlaceholderText('John Doe'), { target: { value: 'New Person' } });
  fireEvent.change(passwordBox(), { target: { value: PASSWORD } });
  fireEvent.submit(passwordBox().closest('form')!);
}
async function signIn(email = EMAIL) {
  await waitFor(() => expect(emailBox()).toBeTruthy());
  fireEvent.change(emailBox(), { target: { value: email } });
  fireEvent.change(passwordBox(), { target: { value: PASSWORD } });
  fireEvent.submit(passwordBox().closest('form')!);
}

describe('registering with an invitation link', () => {
  it('shows the invited email fixed, takes the link out of the address and gets in', async () => {
    await open(link);
    const email = (await screen.findByDisplayValue(EMAIL)) as HTMLInputElement;
    expect(email.readOnly).toBe(true);
    expect(window.location.search).toBe('');
    await register();
    expect(await screen.findByText('RUNNER HOME')).toBeInTheDocument();
    // Cuenta y perfil van en una sola petición: el móvil no escribe el perfil
    expect(server.calls.filter(c => c === 'POST /rest/v1/users')).toEqual([]);
  });

  it('without a link there is no form, only what to do', async () => {
    await open();
    fireEvent.click(await screen.findByRole('button', { name: /Register/ }));
    expect(await screen.findByText(/you need your invitation link/i)).toBeInTheDocument();
    expect(passwordBox()).toBeNull();
  });

  it.each([
    ['an expired link', 'expired', link, /has expired/i],
    ['a used link', 'used', link, /already been used/i],
    ['a replaced link', 'valid', `?invite=${'cd'.repeat(32)}`, /does not work/i],
    ['an old link with the email', 'valid', '?invite=new.person%40example.nz', /does not work/i],
  ] as const)('%s says what happened and never the email', async (_name, status, search, text) => {
    server.invitation.status = status;
    await open(search);
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(document.body.innerHTML).not.toContain(EMAIL);
    expect(passwordBox()).toBeNull();
    expect(window.location.search).toBe('');
  });

  it('without signal it says so and tries again', async () => {
    server.online = false;
    await open(link);
    expect(await screen.findByText(/could not check your invitation/i, {}, { timeout: 5000 })).toBeInTheDocument();
    server.online = true;
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByDisplayValue(EMAIL)).toBeInTheDocument();
  });

  it('a reload does not lose the invitation', async () => {
    await open(link);
    await screen.findByDisplayValue(EMAIL);
    await open();
    expect(await screen.findByDisplayValue(EMAIL)).toBeInTheDocument();
  });

  it('with email confirmation on it asks to confirm and does not stay loading', async () => {
    server.confirmEmail = true;
    await open(link);
    await register();
    expect(await screen.findByText(/Check your email to confirm/)).toBeInTheDocument();
    expect(emailBox().value).toBe(EMAIL);
  });
});

describe('one request is lost while registering', () => {
  it('the answer to the sign-up is lost: trying again leads to signing in, and it works', async () => {
    await open(link);
    await screen.findByDisplayValue(EMAIL);
    server.loseAnswerOf = '/auth/v1/signup';
    await register();
    expect(await screen.findByText(/No connection/)).toBeInTheDocument();
    await register();
    expect(await screen.findByText(/already has an account/i)).toBeInTheDocument();
    expect(emailBox().value).toBe(EMAIL);
    await signIn();
    expect(await screen.findByText('RUNNER HOME')).toBeInTheDocument();
  });

  it('the profile step was lost: the next sign-in creates it, on any phone and without the link', async () => {
    server.account = { id: 'u-new', email: EMAIL, password: PASSWORD };
    server.invitation.claimedBy = 'u-new';
    await open();
    await signIn();
    expect(await screen.findByText('RUNNER HOME')).toBeInTheDocument();
    expect(server.calls.filter(c => c.endsWith('/complete_registration'))).toHaveLength(1);
  });

  it('an account left half-made before this change gets in with a new link', async () => {
    server.account = { id: 'u-new', email: EMAIL, password: PASSWORD };
    await open(link);
    await register();
    expect(await screen.findByText(/already has an account/i)).toBeInTheDocument();
    await signIn();
    expect(await screen.findByText('RUNNER HOME')).toBeInTheDocument();
  });
});

describe('never back to the login page without a word', () => {
  it('signed in without a profile or invitation: says what to do, also after reopening', async () => {
    server.account = { id: 'u-new', email: EMAIL, password: PASSWORD };
    server.invitation.token = 'ef'.repeat(32);
    await open();
    await signIn();
    expect(await screen.findByText(/your account is not set up yet/i)).toBeInTheDocument();
    await open();
    expect(await screen.findByText(/your account is not set up yet/i)).toBeInTheDocument();
  });

  it('signed in from a recovery email: asks for the own password before using the link', async () => {
    server.account = { id: 'u-new', email: EMAIL, password: PASSWORD };
    server.openedByMail = true;
    sessionStorage.setItem('harvestpro_tab_id', 'tab_mail');
    localStorage.setItem('sb-harvestpro-auth-tab_mail', JSON.stringify(session('u-new')));
    await open(link);
    expect(await screen.findByText(/sign in with your own password/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Sign In/ }));
    await waitFor(() => expect(emailBox().readOnly).toBe(false));
    await signIn();
    expect(await screen.findByText('RUNNER HOME')).toBeInTheDocument();
  });

  it('the signal drops while finishing the account: says so, and signing in again works', async () => {
    server.account = { id: 'u-new', email: EMAIL, password: PASSWORD };
    server.invitation.claimedBy = 'u-new';
    await open();
    server.loseAnswerOf = '/rest/v1/rpc/complete_registration';
    await signIn();
    expect(await screen.findByText(/could not be loaded/i)).toBeInTheDocument();
    await signIn();
    expect(await screen.findByText('RUNNER HOME')).toBeInTheDocument();
  });

  it('asking for a new password takes the notice away', async () => {
    server.account = { id: 'u-new', email: EMAIL, password: PASSWORD };
    server.invitation.token = 'ef'.repeat(32);
    await open();
    await signIn();
    expect(await screen.findByText(/your account is not set up yet/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /forgot/i }));
    expect(await screen.findByText(/📧/)).toBeInTheDocument();
    expect(screen.queryByText(/your account is not set up yet/i)).toBeNull();
  });

  it.each([
    ['es', /tu cuenta aún no está lista/i],
    ['fr', /votre compte n’est pas encore prêt/i],
  ])('in %s too', async (locale, text) => {
    localStorage.setItem('harvestpro_locale', locale);
    server.account = { id: 'u-new', email: EMAIL, password: PASSWORD };
    server.invitation.token = 'ef'.repeat(32);
    await open();
    await signIn();
    expect(await screen.findByText(text)).toBeInTheDocument();
  });
});
