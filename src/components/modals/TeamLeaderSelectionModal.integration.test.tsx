/**
 * Integration tests for TeamLeaderSelectionModal (406L)
 * Covers: render, fetchStaff, toggleSelection, selectAll, clearSelection, roleLabel/roleColor/roleIcon
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';

const getLeaders = vi.fn();
const getRunners = vi.fn();
const assign = vi.fn();
vi.mock('../../services/user.service', () => ({
    userService: {
        getAvailableTeamLeaders: (...a: unknown[]) => getLeaders(...a),
        getAvailableRunners: (...a: unknown[]) => getRunners(...a),
        assignUserToOrchard: (...a: unknown[]) => assign(...a),
        unassignUserFromOrchard: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('@/utils/logger', () => ({
    logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

vi.mock('@/components/ui/ModalOverlay', () => ({
    default: ({ children, onClose }: { children: React.ReactNode; onClose: () => void }) =>
        React.createElement('div', { 'data-testid': 'modal-overlay' },
            React.createElement('button', { 'data-testid': 'close-modal', onClick: onClose }, 'X'),
            children
        ),
}));

import TeamLeaderSelectionModal from './TeamLeaderSelectionModal';
import { StillCheckedInError } from '@/utils/unlinkError';

describe('TeamLeaderSelectionModal Integration', () => {
    const defaultProps = {
        onClose: vi.fn(),
        orchardId: 'o1',
        onAdd: vi.fn(),
        onRemoveUser: vi.fn().mockResolvedValue(undefined),
    };

    beforeEach(() => {
        vi.clearAllMocks();
        getLeaders.mockResolvedValue([
            { id: 's1', full_name: 'Alice Staff', role: 'team_leader', orchard_id: null, is_active: true },
            { id: 's9', full_name: 'Gone Leader', role: 'team_leader', orchard_id: null, is_active: false },
        ]);
        getRunners.mockResolvedValue([{ id: 's2', full_name: 'Bob Staff', role: 'runner', orchard_id: 'o1', is_active: true }]);
    });

    it('lists the real active staff (Link Staff used to say "0 staff")', async () => {
        render(React.createElement(TeamLeaderSelectionModal, defaultProps));
        expect(await screen.findByText('Alice Staff')).toBeDefined();
        expect(screen.getByText('Bob Staff')).toBeDefined();
        expect(screen.queryByText('Gone Leader')).toBeNull();
    });

    it('says the list could not load (with retry) instead of "no staff"', async () => {
        getLeaders.mockRejectedValueOnce(new Error('offline'));
        render(React.createElement(TeamLeaderSelectionModal, defaultProps));
        expect(await screen.findByRole('alert')).toBeDefined();
        await act(async () => { screen.getByText('Retry').click(); });
        expect(await screen.findByText('Alice Staff')).toBeDefined();
    });

    // Se cerraba siempre, y el aviso no se dibujaba nunca: quien fallaba se perdía
    it('someone could not be linked: stays open, says it and keeps them selected', async () => {
        getRunners.mockResolvedValue([{ id: 's2', full_name: 'Bob Staff', role: 'runner', is_active: true }]);
        assign.mockImplementation((id: string) => (id === 's2' ? Promise.reject(new Error('down')) : Promise.resolve()));
        render(React.createElement(TeamLeaderSelectionModal, defaultProps));
        await screen.findByText('Alice Staff');
        await act(async () => { screen.getByText('Select All').click(); });
        await act(async () => { screen.getByText('Link (2)').click(); });
        expect(screen.getByText('Linked 1 staff. 1 failed.')).toBeDefined();
        expect(defaultProps.onClose).not.toHaveBeenCalled();
        expect(defaultProps.onAdd).not.toHaveBeenCalled();

        // El botón de vincular repite solo con quien falló
        assign.mockReset().mockResolvedValue(undefined);
        await act(async () => { screen.getByText('Link (1)').click(); });
        expect(assign).toHaveBeenCalledTimes(1);
        expect(assign).toHaveBeenCalledWith('s2', 'o1');
        expect(defaultProps.onAdd).toHaveBeenCalledWith('Successfully linked 1 staff member.');
    });

    it('closing after linking only some refreshes the teams', async () => {
        getRunners.mockResolvedValue([{ id: 's2', full_name: 'Bob Staff', role: 'runner', is_active: true }]);
        assign.mockImplementation((id: string) => (id === 's2' ? Promise.reject(new Error('down')) : Promise.resolve()));
        render(React.createElement(TeamLeaderSelectionModal, defaultProps));
        await screen.findByText('Alice Staff');
        await act(async () => { screen.getByText('Select All').click(); });
        await act(async () => { screen.getByText('Link (2)').click(); });
        await act(async () => { screen.getByTestId('close-modal').click(); });
        expect(defaultProps.onAdd).toHaveBeenCalledWith('');
    });

    // El resultado solo salía dentro de la ventana: cerrada, nadie sabía quién se había quedado fuera
    it('closed while still linking: the teams screen says who could not be linked', async () => {
        getRunners.mockResolvedValue([{ id: 's2', full_name: 'Bob Staff', role: 'runner', is_active: true }]);
        let fail: (e: Error) => void = () => {};
        assign.mockImplementation((id: string) => (id === 's2' ? new Promise((_, reject) => { fail = reject; }) : Promise.resolve()));
        const { unmount } = render(React.createElement(TeamLeaderSelectionModal, defaultProps));
        await screen.findByText('Alice Staff');
        await act(async () => { screen.getByText('Select All').click(); });
        await act(async () => { screen.getByText('Link (2)').click(); });
        await act(async () => { screen.getByTestId('close-modal').click(); });
        unmount();
        await act(async () => { fail(new Error('down')); });
        expect(defaultProps.onAdd).toHaveBeenCalledTimes(1);
        expect(defaultProps.onAdd).toHaveBeenCalledWith('Linked 1 staff. 1 failed. (Bob Staff)', 'warning');
    });

    it('a double tap on unlink never does it on its own: it asks, with the name', async () => {
        const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
        render(React.createElement(TeamLeaderSelectionModal, defaultProps));
        await screen.findByText('Bob Staff');
        await act(async () => { screen.getByText('link_off').click(); });
        await act(async () => { screen.getByText('link_off').click(); });
        expect(ask).toHaveBeenCalledWith(expect.stringContaining('Bob Staff'));
        expect(defaultProps.onRemoveUser).not.toHaveBeenCalled();

        ask.mockReturnValue(true);
        await act(async () => { screen.getByText('link_off').click(); });
        expect(defaultProps.onRemoveUser).toHaveBeenCalledWith('s2');
        ask.mockRestore();
    });

    it('somebody still checked in is not unlinked, and it says where to check them out', async () => {
        const ask = vi.spyOn(window, 'confirm').mockReturnValue(true);
        defaultProps.onRemoveUser.mockRejectedValueOnce(new StillCheckedInError());
        render(React.createElement(TeamLeaderSelectionModal, defaultProps));
        await screen.findByText('Bob Staff');
        await act(async () => { screen.getByText('link_off').click(); });
        expect(screen.getByText('Not unlinked: this person is still checked in. Check them out in Timesheets first.')).toBeDefined();
        ask.mockRestore();
    });

    it('renders modal overlay', async () => {
        render(React.createElement(TeamLeaderSelectionModal, defaultProps));
        expect(screen.getByTestId('modal-overlay')).toBeDefined();
    });

    it('renders staff list area on mount', async () => {
        render(React.createElement(TeamLeaderSelectionModal, defaultProps));
        // Component renders and loads staff internally
        await waitFor(() => {
            expect(screen.getByTestId('modal-overlay')).toBeDefined();
        });
    });

    it('close button calls onClose', async () => {
        render(React.createElement(TeamLeaderSelectionModal, defaultProps));
        await act(async () => { screen.getByTestId('close-modal').click(); });
        expect(defaultProps.onClose).toHaveBeenCalled();
    });
});
