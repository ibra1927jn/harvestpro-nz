/** Lo que contesta el servidor de cuentas, en el idioma de la app */
import { describe, it, expect } from 'vitest';
import { loadLocale, translate, type TFunction } from './index';
import { authErrorText } from './authErrorText';

describe('authErrorText', () => {
    it.each([
        ['Invalid login credentials', 'login.err.invalid_credentials'],
        ['TypeError: Failed to fetch', 'login.err.network'],
        // Safari en el iPhone
        ['Load failed', 'login.err.network'],
        // Cuenta dada de baja: lo que contesta el servidor de verdad
        ['User is banned', 'login.err.closed'],
        // Pedir el correo de recuperación dos veces seguidas
        ['For security purposes, you can only request this after 51 seconds.', 'login.err.rate_limit'],
    ])('%s', async (message, key) => {
        await loadLocale('fr');
        const fr: TFunction = (k, params) => translate(k, params, 'fr');
        expect(authErrorText(fr, message)).toBe(fr(key));
        expect(fr(key)).not.toBe(translate(key, undefined, 'en'));
    });

    // Antes salía tal cual, en inglés
    it('something new is one plain sentence', () => {
        expect(authErrorText(k => k, 'Database error querying schema')).toBe('srverr.unknown');
        // Servidor caído (502-504): la librería no encuentra mensaje y pone «{}»
        expect(authErrorText(k => k, '{}')).toBe('srverr.unknown');
    });
});
