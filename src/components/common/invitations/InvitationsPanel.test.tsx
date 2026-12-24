import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const list = vi.fn();
const create = vi.fn();
const resend = vi.fn();
const revoke = vi.fn();
vi.mock('@/repositories/invitations.repository', () => ({
    INVITATION_DAYS: 14,
    invitationsRepository: {
        list: (...a: unknown[]) => list(...a),
        create: (...a: unknown[]) => create(...a),
        resend: (...a: unknown[]) => resend(...a),
        revoke: (...a: unknown[]) => revoke(...a),
    },
}));
vi.mock('@/repositories/pay-rates.repository', () => ({
    loadOrchardNames: () => Promise.resolve({ o1: 'Cromwell Block' }),
}));

import InvitationsPanel from './InvitationsPanel';

const future = new Date(Date.now() + 5 * 86_400_000).toISOString();
const past = new Date(Date.now() - 86_400_000).toISOString();
const base = { orchard_id: 'o1', full_name: null, resent_at: null, created_by: 'u', created_at: '2026-10-20T00:00:00Z', has_link: true };

beforeEach(() => {
    list.mockReset(); create.mockReset(); resend.mockReset(); revoke.mockReset();
    list.mockResolvedValue([
        { ...base, id: 'p1', email: 'pending@x.nz', assigned_role: 'runner', used_at: null, expires_at: future },
        { ...base, id: 'e1', email: 'old@x.nz', assigned_role: 'team_leader', used_at: null, expires_at: past },
        { ...base, id: 'u1', email: 'done@x.nz', assigned_role: 'qc_inspector', used_at: past, expires_at: past },
    ]);
});

describe('InvitationsPanel', () => {
    it('lists pending invitations by default and counts each status', async () => {
        render(<InvitationsPanel canInviteAdmin={false} />);
        expect(await screen.findByText('pending@x.nz')).toBeInTheDocument();
        expect(screen.queryByText('old@x.nz')).not.toBeInTheDocument();
        expect(screen.getByRole('tab', { name: /Pending \(1\)/ })).toBeInTheDocument();
        fireEvent.click(screen.getByRole('tab', { name: /Expired \(1\)/ }));
        expect(screen.getByText('old@x.nz')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('tab', { name: /Used \(1\)/ }));
        expect(screen.getByText('done@x.nz')).toBeInTheDocument();
    });

    it('invitations not read: the tabs do not count zero', async () => {
        list.mockRejectedValue(new Error('down'));
        render(<InvitationsPanel canInviteAdmin />);
        await screen.findByRole('alert');
        expect(screen.getByRole('tab', { name: 'Pending' })).toBeInTheDocument();
        expect(screen.queryByText(/\(0\)/)).toBeNull();
    });

    it('HR does not get the admin role in the form', async () => {
        render(<InvitationsPanel canInviteAdmin={false} />);
        await screen.findByText('pending@x.nz');
        fireEvent.click(screen.getByRole('button', { name: 'Invite user' }));
        const roleSelect = screen.getByLabelText('Role') as HTMLSelectElement;
        expect([...roleSelect.options].map(o => o.value)).not.toContain('admin');
    });

    it('creates an invitation and shows the sign-up link to share', async () => {
        create.mockResolvedValue({ invitation: { ...base, id: 'n1', email: 'new@x.nz', assigned_role: 'admin', used_at: null, expires_at: future }, token: 'tok-1' });
        render(<InvitationsPanel canInviteAdmin />);
        await screen.findByText('pending@x.nz');
        fireEvent.click(screen.getByRole('button', { name: 'Invite user' }));
        fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'new@x.nz' } });
        fireEvent.change(screen.getByLabelText('Role'), { target: { value: 'admin' } });
        fireEvent.change(screen.getByLabelText('Orchard'), { target: { value: 'o1' } });
        fireEvent.click(screen.getByRole('button', { name: 'Create invitation' }));
        await waitFor(() => expect(create).toHaveBeenCalledWith({ email: 'new@x.nz', role: 'admin', orchardId: 'o1', fullName: '' }));
        expect(await screen.findByText('new@x.nz')).toBeInTheDocument();
        expect((screen.getByLabelText('Sign-up link') as HTMLInputElement).value).toMatch(/\/login\?invite=tok-1$/);
        // Solo se puede copiar el enlace que se acaba de crear: de los demás la BD guarda el hash
        expect(screen.getByRole('button', { name: 'Copy sign-up link for new@x.nz' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Copy sign-up link for pending@x.nz' })).not.toBeInTheDocument();
    });

    it('explains a duplicate email instead of failing silently', async () => {
        create.mockRejectedValue({ code: '23505', message: 'duplicate key value violates unique constraint "allowed_registrations_email_key"' });
        render(<InvitationsPanel canInviteAdmin />);
        await screen.findByText('pending@x.nz');
        fireEvent.click(screen.getByRole('button', { name: 'Invite user' }));
        fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'pending@x.nz' } });
        fireEvent.click(screen.getByRole('button', { name: 'Create invitation' }));
        expect(await screen.findByRole('alert')).toHaveTextContent(/already has an invitation/);
    });

    it('resends and revokes (with confirmation)', async () => {
        resend.mockResolvedValue({ invitation: { ...base, id: 'p1', email: 'pending@x.nz', assigned_role: 'runner', used_at: null, expires_at: future }, token: 'tok-2' });
        revoke.mockResolvedValue(undefined);
        render(<InvitationsPanel canInviteAdmin />);
        await screen.findByText('pending@x.nz');
        fireEvent.click(screen.getByRole('button', { name: 'Send a new link to pending@x.nz' }));
        await waitFor(() => expect(resend).toHaveBeenCalledWith('p1'));
        expect(await screen.findByRole('status')).toHaveTextContent(/previous link no longer works/);
        expect((screen.getByLabelText('Sign-up link') as HTMLInputElement).value).toMatch(/\?invite=tok-2$/);
        const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
        fireEvent.click(screen.getByRole('button', { name: 'Cancel invitation for pending@x.nz' }));
        expect(revoke).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'Cancel invitation for pending@x.nz' }));
        await waitFor(() => expect(revoke).toHaveBeenCalledWith('p1'));
        await waitFor(() => expect(screen.queryByText('pending@x.nz')).not.toBeInTheDocument());
        // Y su enlace, que ya no sirve, desaparece
        expect(screen.queryByLabelText('Sign-up link')).not.toBeInTheDocument();
        confirm.mockRestore();
    });

    it('a double tap asks for one new link, not two (the second would cancel the first)', async () => {
        let answer!: (v: unknown) => void;
        resend.mockReturnValue(new Promise(r => { answer = r; }));
        render(<InvitationsPanel canInviteAdmin />);
        const button = await screen.findByRole('button', { name: 'Send a new link to pending@x.nz' });
        fireEvent.click(button);
        fireEvent.click(button);
        expect(resend).toHaveBeenCalledTimes(1);
        answer({ invitation: { ...base, id: 'p1', email: 'pending@x.nz', assigned_role: 'runner', used_at: null, expires_at: future }, token: 'tok-3' });
        expect(await screen.findByLabelText('Sign-up link')).toHaveValue(`${window.location.origin}/login?invite=tok-3`);
        expect(button).toBeEnabled();
    });

    it('if the answer to a new link is lost, the previous one can no longer be copied', async () => {
        const row = { ...base, id: 'p1', email: 'pending@x.nz', assigned_role: 'runner', used_at: null, expires_at: future };
        resend.mockResolvedValueOnce({ invitation: row, token: 'tok-1' }).mockRejectedValueOnce(new TypeError('Failed to fetch'));
        render(<InvitationsPanel canInviteAdmin />);
        const button = await screen.findByRole('button', { name: 'Send a new link to pending@x.nz' });
        fireEvent.click(button);
        await screen.findByLabelText('Sign-up link');
        fireEvent.click(button);
        expect(await screen.findByRole('alert')).toHaveTextContent(/try again/i);
        expect(screen.queryByLabelText('Sign-up link')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Copy sign-up link for pending@x.nz' })).not.toBeInTheDocument();
    });

    it('if the answer to a new invitation is lost, it shows up in the list to send its link', async () => {
        create.mockRejectedValue(new TypeError('Failed to fetch'));
        render(<InvitationsPanel canInviteAdmin />);
        await screen.findByText('pending@x.nz');
        list.mockResolvedValue([{ ...base, id: 'n1', email: 'new@x.nz', assigned_role: 'runner', used_at: null, expires_at: future }]);
        fireEvent.click(screen.getByRole('button', { name: 'Invite user' }));
        fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'new@x.nz' } });
        fireEvent.click(screen.getByRole('button', { name: 'Create invitation' }));
        expect(await screen.findByRole('button', { name: 'Send a new link to new@x.nz' })).toBeInTheDocument();
        expect(screen.getByRole('alert')).toBeInTheDocument();
    });

    it('an invitation from before the links says to send a new one', async () => {
        list.mockResolvedValue([
            { ...base, id: 'p1', email: 'pending@x.nz', assigned_role: 'runner', used_at: null, expires_at: future, has_link: false },
            { ...base, id: 'u1', email: 'done@x.nz', assigned_role: 'runner', used_at: past, expires_at: past, has_link: false },
        ]);
        render(<InvitationsPanel canInviteAdmin />);
        expect(await screen.findByText(/send a new link/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('tab', { name: /Used \(1\)/ }));
        expect(screen.queryByText(/send a new link/)).not.toBeInTheDocument();
    });

    it('shows a retry when the list cannot be loaded', async () => {
        list.mockRejectedValueOnce(new Error('offline'));
        render(<InvitationsPanel canInviteAdmin />);
        expect(await screen.findByText('Could not load invitations.')).toBeInTheDocument();
    });
});
