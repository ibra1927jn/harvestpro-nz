/**
 * Tests for ErrorBoundary — Catches React errors and displays recovery UI
 * @module components/common/ErrorBoundary.test
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

// All mocks with vi.hoisted
const mocks = vi.hoisted(() => ({
    captureSentryError: vi.fn(),
}));

vi.mock('@/services/config.service', () => ({
    getConfig: () => ({ SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'k', isDevelopment: true }),
}));
vi.mock('@/services/supabase', () => ({
    supabase: { auth: { getSession: vi.fn() }, from: vi.fn() },
}));
vi.mock('@/utils/logger', () => ({
    logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/config/sentry', () => ({
    captureSentryError: mocks.captureSentryError,
}));
import ErrorBoundary from './ErrorBoundary';

const Bomb = ({ shouldThrow }: { shouldThrow: boolean }) => {
    if (shouldThrow) throw new Error('Test explosion');
    return <p>Safe</p>;
};

describe('ErrorBoundary', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(console, 'error').mockImplementation(() => { });
    });

    it('renders children when no error', () => {
        render(<ErrorBoundary><p>Hello</p></ErrorBoundary>);
        expect(screen.getByText('Hello')).toBeTruthy();
    });

    it('renders error UI when child throws', () => {
        render(<ErrorBoundary><Bomb shouldThrow={true} /></ErrorBoundary>);
        expect(screen.getByText('Something went wrong')).toBeTruthy();
    });

    it('displays the error message', () => {
        render(<ErrorBoundary><Bomb shouldThrow={true} /></ErrorBoundary>);
        expect(screen.getByText(/Test explosion/)).toBeTruthy();
    });

    it('reports error to Sentry', () => {
        render(<ErrorBoundary><Bomb shouldThrow={true} /></ErrorBoundary>);
        expect(mocks.captureSentryError).toHaveBeenCalledWith(
            expect.any(Error),
            expect.objectContaining({ componentStack: expect.any(String) })
        );
    });

    it('renders Reload button', () => {
        render(<ErrorBoundary><Bomb shouldThrow={true} /></ErrorBoundary>);
        expect(screen.getByText('Reload Application')).toBeTruthy();
    });

    it('renders the button that downloads the data again', () => {
        render(<ErrorBoundary><Bomb shouldThrow={true} /></ErrorBoundary>);
        expect(screen.getByText('Download the data again')).toBeTruthy();
    });

    it('clearing the cache keeps the installed app (it has to open without signal) and what only this phone knows', async () => {
        const deleted: string[] = [];
        vi.stubGlobal('caches', {
            keys: async () => ['workbox-precache-v2-https://app/', 'supabase-field-data'],
            delete: async (name: string) => { deleted.push(name); return true; },
        });
        const kept = {
            'sb-harvestpro-auth-tab_1': 's', harvestpro_data_owner: 'u1',
            harvestpro_push_endpoint: 'https://push.test/a', harvestpro_password_recovery: 'r1', harvestpro_locale: 'es',
        };
        for (const [k, v] of Object.entries(kept)) localStorage.setItem(k, v);
        localStorage.setItem('harvest-pro-storage', '{}'); // la copia que puede estar rota: se vuelve a bajar
        sessionStorage.setItem('harvestpro_tab_id', 'tab_1');
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response())); // hay señal
        render(<ErrorBoundary><Bomb shouldThrow={true} /></ErrorBoundary>);
        fireEvent.click(screen.getByText('Download the data again'));
        await waitFor(() => expect(window.location.reload).toHaveBeenCalled());
        expect(deleted).toEqual(['supabase-field-data']);
        expect({ ...localStorage }).toEqual(kept);
        expect({ ...sessionStorage }).toEqual({ harvestpro_tab_id: 'tab_1' });
        localStorage.clear();
        sessionStorage.clear();
        vi.unstubAllGlobals();
    });

    it('does not show error UI when child is fine', () => {
        render(<ErrorBoundary><Bomb shouldThrow={false} /></ErrorBoundary>);
        expect(screen.getByText('Safe')).toBeTruthy();
        expect(screen.queryByText('Something went wrong')).toBeNull();
    });
});
