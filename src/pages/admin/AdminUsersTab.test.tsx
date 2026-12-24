/** Admin → Usuarios: quitar el 2FA a quien perdió el móvil del autenticador (auth-8) */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import AdminUsersTab from './AdminUsersTab';
import type { Reset2faResult, UserRecord } from '@/services/admin.service';

vi.mock('@/components/common/invitations/InvitationsPanel', () => ({ default: () => null }));

const user = (id: string, role: string, full_name: string): UserRecord =>
    ({ id, role, full_name, email: `${id}@example.test`, is_active: true, orchard_id: 'o1', created_at: '2026-11-01T00:00:00Z' });
const USERS = [user('me', 'admin', 'Ana Admin'), user('m1', 'manager', 'Mere Hall'), user('r1', 'runner', 'Rua Hall')];

const onReset2fa = vi.fn<(u: UserRecord) => Promise<Reset2faResult>>();
const onRoleChange = vi.fn();
const onToggleActive = vi.fn();
const show = () => render(
    <AdminUsersTab users={USERS} currentUserId="me" userSearch="" roleFilter="" onSearchChange={vi.fn()} onRoleFilterChange={vi.fn()}
        onRoleChange={onRoleChange} onToggleActive={onToggleActive} onReset2fa={onReset2fa} />,
);
const button = (name: string) => screen.queryByRole('button', { name: `Reset two-factor sign-in for ${name}` });

beforeEach(() => { vi.clearAllMocks(); onReset2fa.mockReset().mockResolvedValue('done'); });
afterEach(() => vi.restoreAllMocks());

describe('AdminUsersTab: reset 2FA', () => {
    it('only for roles that sign in with 2FA, and never for oneself', () => {
        show();
        expect(button('Mere Hall')).toBeInTheDocument();
        expect(button('Rua Hall')).toBeNull();
        expect(button('Ana Admin')).toBeNull();
    });

    it('asks first, saying to check who it is, and does nothing if cancelled', () => {
        const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
        show();
        fireEvent.click(button('Mere Hall')!);
        expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/Mere Hall.*in person.*password alone/s));
        expect(onReset2fa).not.toHaveBeenCalled();
    });

    it.each<[Reset2faResult, string, RegExp]>([
        ['done', 'status', /Mere Hall can sign in with their password and set up two-factor again/],
        ['none', 'status', /Mere Hall has no two-factor sign-in set up/],
        ['failed', 'alert', /Two-factor sign-in for Mere Hall was not reset/],
    ])('after confirming, "%s" is said on screen', async (result, role, text) => {
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        onReset2fa.mockResolvedValue(result);
        show();
        fireEvent.click(button('Mere Hall')!);
        expect(onReset2fa).toHaveBeenCalledWith(USERS[1]);
        expect(await screen.findByRole(role)).toHaveTextContent(text);
    });
});

describe('AdminUsersTab: access of a person', () => {
    it('deactivating asks with the name, and sends nothing if the answer is no', () => {
        const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
        show();
        const off = screen.getByRole('button', { name: 'Deactivate Rua Hall' });
        fireEvent.click(off);
        expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Rua Hall'));
        expect(onToggleActive).not.toHaveBeenCalled();
        confirm.mockReturnValue(true);
        fireEvent.click(off);
        expect(onToggleActive).toHaveBeenCalledWith(USERS[2]);
    });

    it('changing the role asks with the name and both roles; no leaves the old one', () => {
        const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
        show();
        const role = screen.getByRole('combobox', { name: 'Change role for Rua Hall' });
        fireEvent.change(role, { target: { value: 'manager' } });
        expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/Rua Hall.*Runner.*Manager/));
        expect(onRoleChange).not.toHaveBeenCalled();
        expect(role).toHaveValue('runner');
        confirm.mockReturnValue(true);
        fireEvent.change(role, { target: { value: 'manager' } });
        expect(onRoleChange).toHaveBeenCalledWith('r1', 'manager');
    });
});
