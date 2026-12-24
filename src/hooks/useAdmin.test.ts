/**
 * useAdmin Hook Tests
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

vi.mock('@/services/admin.service', () => ({
    adminService: {
        getAllOrchards: vi.fn().mockResolvedValue([
            { id: 'o1', name: 'Orchard A', total_rows: 10, checked_in_today: 4, buckets_today: 90 },
            { id: 'o2', name: 'Orchard B', total_rows: 10, checked_in_today: 0, buckets_today: 0 },
        ]),
        getAllUsers: vi.fn().mockResolvedValue([
            { id: 'u1', email: 'a@b.com', is_active: true, role: 'manager' },
            { id: 'u2', email: 'c@d.com', is_active: true, role: 'runner' },
            { id: 'u3', email: 'e@f.com', is_active: false, role: 'qc_inspector' },
        ]),
        updateUserRole: vi.fn().mockResolvedValue(null),
        deactivateUser: vi.fn().mockResolvedValue(null),
        reactivateUser: vi.fn().mockResolvedValue(null),
    },
}));

vi.mock('@/utils/logger', () => ({
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { useAdmin } from './useAdmin';
import { adminService } from '@/services/admin.service';
import { loadLocale, setCurrentLocale } from '@/i18n';

describe('useAdmin', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        // Re-set defaults after clearAllMocks
        vi.mocked(adminService.getAllOrchards).mockResolvedValue([
            { id: 'o1', name: 'Orchard A', total_rows: 10, checked_in_today: 4, buckets_today: 90 } as any,
            { id: 'o2', name: 'Orchard B', total_rows: 10, checked_in_today: 0, buckets_today: 0 } as any,
        ]);
        vi.mocked(adminService.getAllUsers).mockResolvedValue([
            { id: 'u1', email: 'a@b.com', is_active: true, role: 'manager' } as any,
            { id: 'u2', email: 'c@d.com', is_active: true, role: 'runner' } as any,
            { id: 'u3', email: 'e@f.com', is_active: false, role: 'qc_inspector' } as any,
        ]);
        vi.mocked(adminService.updateUserRole).mockResolvedValue(null);
        vi.mocked(adminService.deactivateUser).mockResolvedValue(null);
        vi.mocked(adminService.reactivateUser).mockResolvedValue(null);
    });

    it('starts with loading state', () => {
        const { result } = renderHook(() => useAdmin());
        expect(result.current.isLoading).toBe(true);
    });

    it('loads orchards and users on mount', async () => {
        const { result } = renderHook(() => useAdmin());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(result.current.orchards).toHaveLength(2);
        expect(result.current.users).toHaveLength(3);
    });

    it('calculates activeUsers from data', async () => {
        const { result } = renderHook(() => useAdmin());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(result.current.activeUsers).toBe(2);
    });

    // Antes «complianceRate» era cuentas activas / cuentas: 67 % de «cumplimiento» por tener una baja
    it('gives no compliance percentage', async () => {
        const { result } = renderHook(() => useAdmin());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(result.current).not.toHaveProperty('complianceRate');
    });

    it('searching or filtering changes the list, not the totals', async () => {
        const { result } = renderHook(() => useAdmin());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        act(() => result.current.setRoleFilter('runner'));
        await waitFor(() => expect(result.current.users.map(u => u.id)).toEqual(['u2']));
        expect(result.current.totalUsers).toBe(3);
        expect(result.current.activeUsers).toBe(2);
        act(() => { result.current.setRoleFilter(''); result.current.setUserSearch('E@F'); });
        await waitFor(() => expect(result.current.users.map(u => u.id)).toEqual(['u3']));
        expect(result.current.totalUsers).toBe(3);
        // Se filtra lo ya cargado: escribir no vuelve a pedir la lista
        expect(adminService.getAllUsers).toHaveBeenCalledTimes(1);
    });

    it('a failed read is said and can be retried; the numbers are unknown, not zero', async () => {
        vi.mocked(adminService.getAllUsers).mockRejectedValueOnce(new Error('500'));
        const { result } = renderHook(() => useAdmin());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(result.current.loadFailed).toBe(true);
        expect(result.current.totalUsers).toBeNull();
        expect(result.current.activeUsers).toBeNull();
        expect(result.current.orchards).toHaveLength(2); // lo que sí se leyó
        await act(async () => { await result.current.reload(); });
        expect(result.current.loadFailed).toBe(false);
        expect(result.current.totalUsers).toBe(3);
    });

    it('provides search and filter setters', async () => {
        const { result } = renderHook(() => useAdmin());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(typeof result.current.setUserSearch).toBe('function');
        expect(typeof result.current.setRoleFilter).toBe('function');
    });

    it('handleRoleChange calls service and reloads', async () => {
        const { result } = renderHook(() => useAdmin());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        await result.current.handleRoleChange('u1', 'admin');
        expect(adminService.updateUserRole).toHaveBeenCalledWith('u1', 'admin');
    });

    it('handleToggleActive deactivates active user', async () => {
        const { result } = renderHook(() => useAdmin());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        await result.current.handleToggleActive({ id: 'u1', is_active: true } as any);
        expect(adminService.deactivateUser).toHaveBeenCalledWith('u1');
    });

    it('handleToggleActive reactivates inactive user', async () => {
        const { result } = renderHook(() => useAdmin());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        await result.current.handleToggleActive({ id: 'u3', is_active: false } as any);
        expect(adminService.reactivateUser).toHaveBeenCalledWith('u3');
    });

    it('finds a person by surname, name and accents (limits-7)', async () => {
        vi.mocked(adminService.getAllUsers).mockResolvedValue([
            { id: 'u1', full_name: 'José Ngāta', email: 'jose@x.test', is_active: true, role: 'runner' } as never,
            { id: 'u2', full_name: 'Ana Singh', email: 'ana@x.test', is_active: true, role: 'runner' } as never,
        ]);
        const { result } = renderHook(() => useAdmin());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        for (const q of ['Ngata, José', 'jose ngata ', 'JOSE@x']) {
            act(() => result.current.setUserSearch(q));
            expect(result.current.users.map(u => u.id)).toEqual(['u1']);
        }
    });

    it('a change that was not saved is said in the language of the app, with the name', async () => {
        await loadLocale('es');
        setCurrentLocale('es');
        vi.mocked(adminService.updateUserRole).mockResolvedValue('Network error: the server could not be reached');
        vi.mocked(adminService.deactivateUser).mockResolvedValue('boom');
        vi.mocked(adminService.getAllUsers).mockResolvedValue([{ id: 'u1', full_name: 'Ana Singh', email: 'a@x', is_active: true, role: 'runner' } as never]);
        const { result } = renderHook(() => useAdmin());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        await act(() => result.current.handleRoleChange('u1', 'manager'));
        expect(result.current.actionError).toMatch(/Ana Singh.*Sin conexión/);
        expect(result.current.actionError).not.toMatch(/please|not changed|Network/);
        await act(() => result.current.handleToggleActive(result.current.users[0]));
        expect(result.current.actionError).toMatch(/Ana Singh/);
        expect(result.current.actionError).not.toMatch(/could not|boom/);
        setCurrentLocale('en');
    });

    // sk-8: decía «inténtalo de nuevo», y repetirlo no sirve
    it.each([
        ['the only active admin', 'Failed to deactivate user: LAST_ADMIN: there must always be at least one active admin. Make someone else an admin first.', /Make someone else an admin first/],
        ['their own account', 'Cannot modify your own account via this endpoint', /another admin/],
    ])('%s: says what to do instead of trying again', async (_who, reason, whatToDo) => {
        vi.mocked(adminService.deactivateUser).mockResolvedValue(reason);
        vi.mocked(adminService.updateUserRole).mockResolvedValue(reason);
        const { result } = renderHook(() => useAdmin());
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        await act(() => result.current.handleToggleActive(result.current.users[0]));
        expect(result.current.actionError).toMatch(whatToDo);
        await act(() => result.current.handleRoleChange('u1', 'runner'));
        expect(result.current.actionError).toMatch(whatToDo);
        expect(result.current.actionError).not.toMatch(/try again|LAST_ADMIN|endpoint/i);
    });
});
