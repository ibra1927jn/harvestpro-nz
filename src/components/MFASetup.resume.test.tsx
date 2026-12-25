/**
 * Alta del código de dos pasos a medias: en el móvil hay que salir a la app de códigos
 * y al volver la página se recarga. Se podía escribir una clave que ya no valía, y
 * volver a generar daba un error en inglés durante cinco minutos.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { supabase } from '@/services/supabase';
import { MFASetup } from './MFASetup';

const mfa = supabase.auth.mfa;
const MINUTE = 60_000;
interface Factor { id: string; factor_type: 'totp'; status: 'verified' | 'unverified'; friendly_name: string; created_at: string }
/** Los autenticadores de la cuenta en el servidor */
let factors: Factor[];
const factor = (id: string, status: Factor['status'], minutesAgo = 0, friendly_name = id): Factor =>
    ({ id, factor_type: 'totp', status, friendly_name, created_at: new Date(Date.now() - minutesAgo * MINUTE).toISOString() });

beforeEach(() => {
    vi.restoreAllMocks();
    factors = [];
    vi.spyOn(mfa, 'listFactors').mockImplementation(async () =>
        ({ data: { all: factors, totp: factors.filter(f => f.status === 'verified'), phone: [], webauthn: [] }, error: null }) as never);
    vi.spyOn(mfa, 'unenroll').mockImplementation(async ({ factorId }) => {
        factors = factors.filter(f => f.id !== factorId);
        return { data: { id: factorId }, error: null } as never;
    });
    // Como el servidor de verdad: no deja dos con el mismo nombre
    let made = 0;
    vi.spyOn(mfa, 'enroll').mockImplementation(async ({ friendlyName = '' }) => {
        if (factors.some(f => f.friendly_name === friendlyName))
            return { data: null, error: new Error(`A factor with the friendly name "${friendlyName}" for this user already exists`) } as never;
        const id = `made-${++made}`;
        factors.push(factor(id, 'unverified', 0, friendlyName));
        return { data: { id, totp: { qr_code: 'data:image/svg+xml,qr', secret: `SECRET-${made}` } }, error: null } as never;
    });
    vi.spyOn(mfa, 'challenge').mockResolvedValue({ data: { id: 'ch' }, error: null } as never);
    vi.spyOn(mfa, 'verify').mockResolvedValue({ data: {}, error: null } as never);
});

const generate = () => fireEvent.click(screen.getByRole('button', { name: /generate qr code/i }));
/** Genera la clave y la página se recarga antes de escribir el código */
async function leaveHalfway() {
    render(<MFASetup />);
    generate();
    await screen.findByText('SECRET-1');
    cleanup();
}

describe('two-step setup left halfway', () => {
    it('coming back asks for the code of the key already in the authenticator app', async () => {
        await leaveHalfway();
        const onComplete = vi.fn();
        render(<MFASetup onComplete={onComplete} />);
        fireEvent.change(await screen.findByPlaceholderText('000000'), { target: { value: '123456' } });
        expect(screen.getByText(/halfway/i)).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: /verify & activate/i }));
        await waitFor(() => expect(onComplete).toHaveBeenCalled());
        expect(mfa.verify).toHaveBeenCalledWith({ factorId: 'made-1', challengeId: 'ch', code: '123456' });
        expect(mfa.enroll).toHaveBeenCalledTimes(1);
    });

    it('who had not added the key goes back and gets a new one', async () => {
        await leaveHalfway();
        render(<MFASetup />);
        await screen.findByPlaceholderText('000000');
        fireEvent.click(screen.getByRole('button', { name: /back/i }));
        generate();
        expect(await screen.findByText('SECRET-2')).toBeTruthy();
        expect(factors.map(f => f.id)).toEqual(['made-2']);
    });

    it('a setup of another day is not resumed, and does not get in the way', async () => {
        factors = [factor('old', 'unverified', 60, 'HarvestPro Authenticator')];
        render(<MFASetup />);
        await act(async () => undefined);
        expect(screen.queryByPlaceholderText('000000')).toBeNull();
        generate();
        expect(await screen.findByText('SECRET-1')).toBeTruthy();
    });

    it('never removes the authenticator in use', async () => {
        factors = [factor('in-use', 'verified', 9999), factor('half', 'unverified', 60)];
        render(<MFASetup friendlyName="New phone" />);
        generate();
        await screen.findByText('SECRET-1');
        expect(factors.map(f => f.id)).toEqual(['in-use', 'made-1']);
    });

    it('pressing the button before the server answers wins', async () => {
        factors = [factor('half', 'unverified', 1)];
        let answer: () => void = () => undefined;
        vi.mocked(mfa.listFactors).mockImplementationOnce(() => new Promise(resolve => {
            answer = () => resolve({ data: { all: [factor('half', 'unverified', 1)], totp: [], phone: [], webauthn: [] }, error: null } as never);
        }));
        render(<MFASetup />);
        generate();
        await screen.findByText('SECRET-1');
        await act(async () => answer());
        expect(screen.getByText('SECRET-1')).toBeTruthy();
    });

    it('Enter sends the code (computer keyboard, «Go» on the phone)', async () => {
        await leaveHalfway();
        const onComplete = vi.fn();
        render(<MFASetup onComplete={onComplete} />);
        const box = await screen.findByLabelText(/6-digit code/i);
        fireEvent.change(box, { target: { value: '123456' } });
        fireEvent.submit(box);
        await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    });

    // En el propio móvil no se puede escanear: se copia. Sin https el navegador no tiene portapapeles
    it('says «copied» only when the key was copied', async () => {
        render(<MFASetup />);
        generate();
        await screen.findByText('SECRET-1');
        const copy = async (clipboard: unknown) => {
            Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard });
            await act(async () => { fireEvent.click(screen.getByRole('button', { name: /copy secret/i, hidden: true })); });
        };
        await copy({ writeText: vi.fn().mockRejectedValue(new Error('denied')) });
        expect(screen.queryByText('check')).toBeNull();
        await copy({ writeText: vi.fn().mockResolvedValue(undefined) });
        expect(screen.getByText('check')).toBeTruthy();
    });

    it('without signal it says so, not that the code is wrong', async () => {
        await leaveHalfway();
        render(<MFASetup />);
        const box = await screen.findByPlaceholderText('000000');
        vi.mocked(mfa.challenge).mockResolvedValue({ data: null, error: new TypeError('Failed to fetch') } as never);
        fireEvent.change(box, { target: { value: '123456' } });
        fireEvent.click(screen.getByRole('button', { name: /verify & activate/i }));
        expect(await screen.findByText(/no connection/i)).toBeTruthy();
    });
});
