import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';

const fetchGlobalData = vi.fn().mockResolvedValue(undefined);
const { setState } = vi.hoisted(() => ({ setState: vi.fn() }));
let appUser: { id: string; orchard_id?: string; full_name?: string; role?: string } | null = null;

let orchardName: string | undefined;
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser, orchardName }) }));
vi.mock('@/stores/useHarvestStore', () => ({
    useHarvestStore: Object.assign((selector: (s: unknown) => unknown) => selector({ fetchGlobalData }), { setState }),
}));

import { OrchardDataBootstrap } from './OrchardDataBootstrap';

describe('OrchardDataBootstrap', () => {
    beforeEach(() => { fetchGlobalData.mockClear(); appUser = null; orchardName = undefined; });

    it('carga el huerto asignado al usuario (cualquier rol)', () => {
        appUser = { id: 'payroll-1', orchard_id: 'orch-A', full_name: 'Pay', role: 'payroll_admin' };
        render(<OrchardDataBootstrap />);
        expect(fetchGlobalData).toHaveBeenCalledWith('orch-A');
        // El rol decide de dónde sale la presencia (fichajes o presence_today)
        expect(setState).toHaveBeenCalledWith({ currentUser: { id: 'payroll-1', name: 'Pay', role: 'payroll_admin', orchard_id: 'orch-A' } });
    });

    it('no carga sin usuario y no repite la carga al volver a renderizar', () => {
        const { rerender } = render(<OrchardDataBootstrap />);
        expect(fetchGlobalData).not.toHaveBeenCalled();
        appUser = { id: 'u1', orchard_id: 'orch-A' };
        rerender(<OrchardDataBootstrap />);
        rerender(<OrchardDataBootstrap />);
        expect(fetchGlobalData).toHaveBeenCalledTimes(1);
    });

    it('vuelve a cargar si cambia el huerto del usuario', () => {
        appUser = { id: 'u1', orchard_id: 'orch-A' };
        const { rerender } = render(<OrchardDataBootstrap />);
        appUser = { id: 'u1', orchard_id: 'orch-B' };
        rerender(<OrchardDataBootstrap />);
        expect(fetchGlobalData).toHaveBeenLastCalledWith('orch-B');
    });

    it('orchard and role changed at once: the new page (another route) still says where the person works now', () => {
        appUser = { id: 'u9', orchard_id: 'orch-A', role: 'runner' };
        orchardName = 'TEST Orchard A';
        const runnerPage = render(<OrchardDataBootstrap />);
        expect(screen.queryByRole('status')).toBeNull();
        // ProtectedRoute lleva a la pantalla del rol nuevo: se monta otra vez
        runnerPage.unmount();
        appUser = { id: 'u9', orchard_id: 'orch-B', role: 'team_leader' };
        orchardName = 'TEST Orchard B';
        const leaderPage = render(<OrchardDataBootstrap />);
        expect(screen.getByRole('status')).toHaveTextContent('TEST Orchard B');
        // Cerrado, no vuelve al cambiar de pantalla; ni le sale a la siguiente persona
        fireEvent.click(screen.getByRole('button'));
        leaderPage.unmount();
        const again = render(<OrchardDataBootstrap />);
        expect(screen.queryByRole('status')).toBeNull();
        again.unmount();
        appUser = { id: 'u10', orchard_id: 'orch-A', role: 'runner' };
        render(<OrchardDataBootstrap />);
        expect(screen.queryByRole('status')).toBeNull();
    });

    it('writes a role or name change mid-session to the store without reloading the orchard', () => {
        appUser = { id: 'u7', orchard_id: 'orch-A', full_name: 'Tia', role: 'team_leader' };
        const { rerender } = render(<OrchardDataBootstrap />);
        setState.mockClear();
        appUser = { id: 'u7', orchard_id: 'orch-A', full_name: 'Tia Ngata', role: 'manager' };
        rerender(<OrchardDataBootstrap />);
        expect(setState).toHaveBeenCalledWith({ currentUser: { id: 'u7', name: 'Tia Ngata', role: 'manager', orchard_id: 'orch-A' } });
        expect(fetchGlobalData).toHaveBeenCalledTimes(1);
    });
});
