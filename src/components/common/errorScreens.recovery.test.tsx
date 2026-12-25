/**
 * Pantallas de error: salir de verdad del fallo.
 *  - Trozo de la app que ya no existe (se publicó otra versión con la app abierta):
 *    se recarga una vez; si no sirve, se dice qué pasa y «reintentar» recarga.
 *  - «Limpiar caché»: no puede dejar el móvil sin app ni sin datos cuando no hay señal.
 */
import React, { lazy, Suspense } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import ErrorBoundary from './ErrorBoundary';
import ComponentErrorBoundary from '@/components/ui/ComponentErrorBoundary';

const reload = vi.fn();
const originalLocation = window.location;
let cacheNames: Set<string>;

/** React.lazy de verdad con el error que da Chrome cuando el archivo no está */
const missingScreen = () => lazy<React.FC>(() =>
    Promise.reject(new TypeError('Failed to fetch dynamically imported module: https://x.test/assets/Old-abc.js')));
const Crash: React.FC = () => { throw new Error('boom'); };

function runVersion(entry: string) {
    document.head.innerHTML = `<script type="module" src="/assets/${entry}.js"></script>`;
}

beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    reload.mockReset();
    Object.defineProperty(window, 'location', { configurable: true, value: { href: 'https://x.test/runner', reload } });
    localStorage.clear();
    sessionStorage.clear();
    runVersion('index-v1');
    cacheNames = new Set(['workbox-precache-v2-https://x.test/', 'supabase-api-cache', 'images']);
    vi.stubGlobal('caches', { keys: async () => [...cacheNames], delete: async (n: string) => cacheNames.delete(n) });
});
afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.head.innerHTML = '';
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
});

describe.each([
    ['whole page', ErrorBoundary],
    ['one section', ComponentErrorBoundary],
] as const)('a part of the app that no longer exists (%s)', (_name, Boundary) => {
    const open = () => {
        const Screen = missingScreen();
        render(<Boundary><Suspense fallback={null}><Screen /></Suspense></Boundary>);
    };

    it('reloads by itself once, and says what happens if that did not help', async () => {
        open();
        await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
        cleanup();

        // Misma versión tras recargar: recargar otra vez no sirve
        open();
        expect(await screen.findByText(/could not be downloaded/i)).toBeInTheDocument();
        expect(reload).toHaveBeenCalledTimes(1);
        cleanup();

        // La siguiente versión publicada vuelve a tener su intento
        runVersion('index-v2');
        open();
        await waitFor(() => expect(reload).toHaveBeenCalledTimes(2));
    });
});

it('retrying a section that could not be downloaded reloads the page', async () => {
    const Screen = missingScreen();
    const view = <ComponentErrorBoundary><Suspense fallback={null}><Screen /></Suspense></ComponentErrorBoundary>;
    render(view);
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    cleanup();
    render(view);
    fireEvent.click(await screen.findByText('Retry'));
    expect(reload).toHaveBeenCalledTimes(2);
});

it('any other crash does not reload by itself', async () => {
    render(<ErrorBoundary><Crash /></ErrorBoundary>);
    render(<ComponentErrorBoundary><Crash /></ComponentErrorBoundary>);
    await new Promise(r => setTimeout(r, 20));
    expect(reload).not.toHaveBeenCalled();
});

describe('Download the data again', () => {
    beforeEach(() => {
        localStorage.setItem('harvest-pro-storage', '{"state":{"crew":[{"id":"p1"}]}}');
        localStorage.setItem('sb-harvestpro-auth-tab_1_a', '{"refresh_token":"r"}');
        localStorage.setItem('harvestpro_locale', 'es');
        localStorage.setItem('harvestpro_data_owner', 'u1');
        sessionStorage.setItem('harvestpro_tab_id', 'tab_1_a');
        render(<ErrorBoundary><Crash /></ErrorBoundary>);
    });
    const press = () => fireEvent.click(screen.getByText('Download the data again'));

    it('without signal keeps the app and its data on the phone, and says why', async () => {
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
        press();
        expect(await screen.findByText(/no signal/i)).toBeInTheDocument();
        expect([...cacheNames]).toHaveLength(3);
        expect(localStorage.getItem('harvest-pro-storage')).toContain('p1');
        expect(reload).not.toHaveBeenCalled();
    });

    it('with signal drops the saved copies, but never the app itself, the session or the settings', async () => {
        const deleted: string[] = [];
        const remove = async (n: string) => { await new Promise(r => setTimeout(r, 5)); deleted.push(n); return cacheNames.delete(n); };
        vi.stubGlobal('caches', { keys: async () => [...cacheNames], delete: remove });
        reload.mockImplementation(() => { expect(deleted).toHaveLength(2); });
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }));
        press();
        await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
        expect([...cacheNames]).toEqual(['workbox-precache-v2-https://x.test/']);
        expect(localStorage.getItem('harvest-pro-storage')).toBeNull();
        expect(localStorage.getItem('sb-harvestpro-auth-tab_1_a')).toContain('refresh_token');
        expect(localStorage.getItem('harvestpro_locale')).toBe('es');
        expect(localStorage.getItem('harvestpro_data_owner')).toBe('u1');
        expect(sessionStorage.getItem('harvestpro_tab_id')).toBe('tab_1_a');
    });
});
