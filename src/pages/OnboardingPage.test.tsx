/** Alta de la primera empresa (/signup): los pasos, en los tres idiomas, y lo que dice cuando el servidor no la acepta */
import React from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';
import { I18nProvider, loadLocale, setCurrentLocale, type Locale } from '@/i18n';

const { invoke, signIn, navigate } = vi.hoisted(() => ({ invoke: vi.fn(), signIn: vi.fn(), navigate: vi.fn() }));
vi.mock('react-router-dom', () => ({ useNavigate: () => navigate }));
vi.mock('@/services/supabase', () => ({ supabase: { functions: { invoke }, auth: { signInWithPassword: signIn } } }));

import { OnboardingPage } from './OnboardingPage';

const refusal = (status: number, error: string) =>
  new FunctionsHttpError(new Response(JSON.stringify({ error }), { status }));

const field = (id: string) => document.getElementById(id) as HTMLInputElement;
const type = (id: string, value: string) => fireEvent.change(field(id), { target: { value } });
/** El botón de seguir es siempre el último de la tarjeta */
const next = () => fireEvent.click(Array.from(document.querySelectorAll('.max-w-md button')).at(-1) as HTMLElement);
/** Todo lo que se lee o se oye en la pantalla */
const texts = () => {
  const found: string[] = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) found.push(walk.currentNode.textContent ?? '');
  for (const el of document.body.querySelectorAll('[placeholder], [aria-label], [title]'))
    for (const name of ['placeholder', 'aria-label', 'title']) found.push(el.getAttribute(name) ?? '');
  return found.map(text => text.trim()).filter(text => /\p{L}/u.test(text));
};

const open = async (locale: Locale) => {
  await loadLocale(locale);
  setCurrentLocale(locale);
  return render(<I18nProvider><OnboardingPage /></I18nProvider>);
};
const toTerms = () => {
  type('orchard-name-input', 'Rose Hill');
  next();
  type('admin-name-input', 'Mere');
  type('admin-email-input', 'mere@rosehill.nz');
  type('admin-password-input', 'Secreto123');
  next();
};
const send = () => {
  fireEvent.click(field('accept-terms-checkbox'));
  fireEvent.click(field('accept-privacy-checkbox'));
  fireEvent.click(field('onboarding-submit-btn'));
};

beforeAll(() => Promise.all([loadLocale('es'), loadLocale('fr')]).then(() => undefined));
beforeEach(() => {
  invoke.mockReset().mockResolvedValue({ data: { success: true, orchardId: 'o1' }, error: null });
  signIn.mockReset().mockResolvedValue({ data: { session: null }, error: null });
  navigate.mockReset();
});
afterEach(() => setCurrentLocale('en'));

describe('OnboardingPage', () => {
  /** Lo que se lee en cada paso, también los avisos de lo que falta */
  const walkThrough = async (locale: Locale) => {
    const { unmount } = await open(locale);
    const seen: string[] = [];
    next();
    seen.push(...texts());
    type('orchard-name-input', 'Rose Hill');
    next();
    next();
    seen.push(...texts());
    type('admin-name-input', 'Mere');
    type('admin-email-input', 'mere@rosehill.nz');
    type('admin-password-input', 'Secreto123');
    next();
    next();
    seen.push(...texts());
    send();
    await vi.waitFor(() => expect(document.getElementById('enter-dashboard-btn')).not.toBeNull());
    seen.push(...texts());
    unmount();
    return new Set(seen);
  };

  // La página entera salía en inglés, también con la app en español o en francés
  it.each(['es', 'fr'] as const)('%s: nothing stays in English in any step', async (locale) => {
    const english = await walkThrough('en');
    expect(english.size).toBeGreaterThan(30);
    const same = [...await walkThrough(locale)].filter(text => english.has(text));
    // La versión, la marca, el nombre que ha escrito la persona y un correo de ejemplo
    expect(same.sort()).toEqual(['(v1.0)', 'HarvestPro NZ', 'Rose Hill', 'james@sunnyhill.co.nz']);
  });

  it('says what is missing before going on', async () => {
    await open('es');
    next();
    expect(screen.getByRole('alert')).toHaveTextContent('Falta el nombre del huerto');
    type('orchard-name-input', 'Rose Hill');
    next();
    type('admin-name-input', 'Mere');
    type('admin-email-input', 'mere@rosehill.nz');
    type('admin-password-input', 'corta');
    next();
    expect(screen.getByRole('alert')).toHaveTextContent('La contraseña debe tener al menos 8 caracteres');
  });

  it.each([
    ['a company exists already', refusal(403, 'This HarvestPro installation is already set up. Ask your administrator for an account.'),
      'La app ya está configurada aquí. Si acabas de hacerlo tú, inicia sesión; si no, pide una cuenta a tu admin.'],
    ['the email has an account', refusal(409, 'An account with this email already exists. Please log in.'),
      'Ya hay una cuenta con este correo. Inicia sesión.'],
    ['too many tries', refusal(429, 'Too many signup attempts. Please try again in 1 hour.'),
      'Demasiados intentos. Espera una hora y vuelve a intentarlo.'],
    // La cuenta puede haberse creado: primero, probar a entrar
    ['the server did not finish', refusal(503, 'The server did not answer. Try to log in, or sign up again in a minute.'),
      'El servidor no contestó. Intenta iniciar sesión. Si no puedes, regístrate otra vez en un minuto.'],
    ['it did not leave the phone', new FunctionsFetchError(new Error('Failed to fetch')),
      'Sin conexión. Revisa la señal e inténtalo de nuevo.'],
    ['anything else', refusal(400, 'Account creation failed: some words in English'),
      'No se creó la cuenta. Revisa el correo y la contraseña, e inténtalo de nuevo.'],
  ])('the server refuses it, in the language of the person: %s', async (_what, error, sentence) => {
    invoke.mockResolvedValue({ data: null, error });
    await open('es');
    toTerms();
    send();
    expect(await screen.findByRole('alert')).toHaveTextContent(sentence);
    expect(signIn).not.toHaveBeenCalled();
    // Se puede volver a intentar
    expect(field('onboarding-submit-btn')).toBeEnabled();
  });

  it('tells where the number of rows is changed: «Settings» only shows it', async () => {
    await open('en');
    expect(screen.getByText('You can change it later in «Orchard setup»')).toBeInTheDocument();
  });
});
