/** Alta de los dos pasos que no arranca: el motivo, en el idioma de la app */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { I18nProvider, loadLocale, setCurrentLocale } from '@/i18n';

const setupMFA = vi.fn();
vi.mock('../hooks/useMFA', () => ({ useMFA: () => ({ qrCode: null, secret: null, factorId: null, isLoading: false, setupMFA, verifySetupCode: vi.fn(), findUnfinishedSetup: () => Promise.resolve(null) }) }));

import { MFASetup } from './MFASetup';

describe('MFASetup', () => {
    afterEach(() => setCurrentLocale('en'));

    it.each([
        ['Failed to fetch', /Sin conexión/],
        ['Failed to enroll MFA: no TOTP data returned', /No se pudo generar el código QR/],
    ])('%s', async (message, text) => {
        await loadLocale('es');
        setCurrentLocale('es');
        setupMFA.mockRejectedValue(new Error(message));
        render(<I18nProvider><MFASetup /></I18nProvider>);
        fireEvent.click(screen.getByRole('button', { name: /QR/ }));
        expect(await screen.findByText(text)).toBeInTheDocument();
        expect(screen.queryByText(new RegExp(message))).toBeNull();
    });
});
