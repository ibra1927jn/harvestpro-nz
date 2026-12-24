/**
 * safeStorage Tests
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Undo the global mock from test-setup.ts so we can test the real implementation
vi.unmock('@/stores/safeStorage');

import { safeStorage } from './safeStorage';

describe('safeStorage', () => {
    beforeEach(() => {
        localStorage.clear();
        vi.restoreAllMocks();
    });

    describe('getItem', () => {
        it('returns null for missing key', () => {
            expect(safeStorage.getItem('nonexistent')).toBeNull();
        });

        it('returns stored value', () => {
            localStorage.setItem('test-key', 'test-value');
            expect(safeStorage.getItem('test-key')).toBe('test-value');
        });

        it('delegates directly to localStorage', () => {
            const spy = vi.spyOn(Storage.prototype, 'getItem');
            safeStorage.getItem('test-key');
            expect(spy).toHaveBeenCalledWith('test-key');
        });
    });

    describe('setItem', () => {
        it('stores value in localStorage', () => {
            safeStorage.setItem('key', 'value');
            expect(localStorage.getItem('key')).toBe('value');
        });

        // Antes se borraba todo menos la copia de la app: la sesion, el idioma y la suscripcion
        // de avisos. Sin senal, esa persona ya no podia volver a entrar.
        it('storage full: frees only what can be rebuilt; the session and the settings stay', () => {
            localStorage.setItem('sb-local-auth-token', 'session');
            localStorage.setItem('harvest-pro-lang', 'es');
            localStorage.setItem('harvest-pro-storage', 'previous copy');
            localStorage.setItem('ph_test_posthog', 'analytics');
            const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
                throw new DOMException('quota exceeded', 'QuotaExceededError');
            });
            safeStorage.setItem('harvest-pro-storage', 'new copy');
            expect(spy).toHaveBeenCalledTimes(2);
            expect(localStorage.getItem('sb-local-auth-token')).toBe('session');
            expect(localStorage.getItem('harvest-pro-lang')).toBe('es');
            expect(localStorage.getItem('ph_test_posthog')).toBeNull();
            expect(localStorage.getItem('harvest-pro-storage')).toBe('new copy');
        });

        it('still full after the clean-up: does not throw and keeps the previous copy', () => {
            localStorage.setItem('sb-local-auth-token', 'session');
            localStorage.setItem('harvest-pro-storage', 'previous copy');
            vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
                throw new DOMException('quota exceeded', 'QuotaExceededError');
            });
            expect(() => safeStorage.setItem('harvest-pro-storage', 'new copy')).not.toThrow();
            expect(localStorage.getItem('harvest-pro-storage')).toBe('previous copy');
            expect(localStorage.getItem('sb-local-auth-token')).toBe('session');
        });
    });

    describe('removeItem', () => {
        it('removes stored value', () => {
            localStorage.setItem('key', 'value');
            safeStorage.removeItem('key');
            expect(localStorage.getItem('key')).toBeNull();
        });

        it('does not throw on missing key', () => {
            expect(() => safeStorage.removeItem('nonexistent')).not.toThrow();
        });
    });
});
