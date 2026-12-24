/**
 * corsHeaders (el real de _shared/security.ts): qué direcciones pueden llamar a
 * las funciones. En local el gateway de Supabase contesta «*» a cualquiera y
 * tapa el fallo; en un servidor de verdad lo que falte aquí no llega nunca.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { corsHeaders } from '../../../supabase/functions/_shared/security';

vi.mock('https://esm.sh/@supabase/supabase-js@2', () => ({ createClient: () => ({}) }));

const allowed = (origin: string | null) => corsHeaders(origin)['Access-Control-Allow-Origin'];
const withSecret = (value?: string) =>
    vi.stubGlobal('Deno', { env: { get: (k: string) => (k === 'ALLOWED_ORIGINS' ? value : undefined) } });

describe('corsHeaders', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('lets the Android app call the functions', () => {
        withSecret();
        expect(allowed('https://localhost')).toBe('https://localhost');
        expect(allowed('https://app.harvestpro.nz')).toBe('https://app.harvestpro.nz');
    });

    it('lets in the exact addresses of ALLOWED_ORIGINS, with stray spaces, slashes and commas', () => {
        withSecret(' https://campo.example.nz/ , https://otra.example.nz:8443,, ');
        expect(allowed('https://campo.example.nz')).toBe('https://campo.example.nz');
        expect(allowed('https://otra.example.nz:8443')).toBe('https://otra.example.nz:8443');
    });

    it.each([
        'https://evil.example', 'https://campo.example.nz.evil.example', 'https://x.campo.example.nz',
        'http://campo.example.nz', 'null', '', null,
    ])('refuses %s', origin => {
        withSecret('https://campo.example.nz, *');
        expect(allowed(origin)).toBeUndefined();
    });

    it('a wildcard in the secret opens nothing', () => {
        withSecret('*, https://*.example.nz');
        expect(allowed('https://campo.example.nz')).toBeUndefined();
        expect(allowed('*')).toBeUndefined();
    });
});
