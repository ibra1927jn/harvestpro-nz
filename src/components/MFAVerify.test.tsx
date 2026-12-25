/** Pantalla del código al entrar: lo que dice es verdad */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { supabase } from '@/services/supabase';
import { MFAVerify } from './MFAVerify';

const mfa = supabase.auth.mfa;
const box = (n: number) => screen.getByLabelText(`OTP digit ${n}`) as HTMLInputElement;
const paste = (code: string) => fireEvent.paste(box(1), { clipboardData: { getData: () => code } });

beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(mfa, 'challenge').mockResolvedValue({ data: { id: 'ch' }, error: null } as never);
    vi.spyOn(mfa, 'verify').mockResolvedValue({ data: {}, error: null } as never);
});

describe('MFAVerify', () => {
    it('enters by itself when the six digits are in', async () => {
        const onSuccess = vi.fn();
        render(<MFAVerify factorId="f1" onSuccess={onSuccess} />);
        paste('123 456');
        await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
        expect(mfa.verify).toHaveBeenCalledWith({ factorId: 'f1', challengeId: 'ch', code: '123456' });
    });

    it('a wrong code is announced and the boxes are empty again', async () => {
        vi.mocked(mfa.verify).mockResolvedValue({ data: null, error: new Error('Invalid TOTP code entered') } as never);
        render(<MFAVerify factorId="f1" />);
        paste('000000');
        expect(await screen.findByRole('alert')).toHaveTextContent(/invalid code/i);
        expect(box(1).value).toBe('');
    });

    it.each([
        ['Failed to fetch', /no connection/i],
        // Safari en el iPhone
        ['Load failed', /no connection/i],
        ['Request rate limit reached', /too many attempts/i],
    ])('«%s» is not a wrong code', async (message, says) => {
        vi.mocked(mfa.challenge).mockResolvedValue({ data: null, error: new Error(message) } as never);
        render(<MFAVerify factorId="f1" />);
        paste('123456');
        expect(await screen.findByRole('alert')).toHaveTextContent(says);
    });

    // El código lo da la app de códigos: ni la app lo manda ni caduca a los 30 s de abrir la pantalla
    it('does not say that the code expires nor offer to send it again', () => {
        render(<MFAVerify factorId="f1" />);
        expect(screen.queryByText(/resend|expires/i)).toBeNull();
    });
});
