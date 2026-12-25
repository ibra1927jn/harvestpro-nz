/**
 * Team leader con todo caído: el Inicio decía «0 cubetas, $0, toda la cuadrilla
 * verificada», Equipo «no hay nadie» y Mapa «sin filas, toca para asignar».
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';

vi.mock('@/services/supabase', () => ({
    supabase: { auth: { getSession: vi.fn() }, from: vi.fn(), channel: vi.fn(), removeChannel: vi.fn(), getChannels: vi.fn(() => []) },
}));
vi.mock('@/context/AuthContext', () => ({
    useAuth: () => ({ appUser: { id: 'tl1', full_name: 'Maria Garcia', role: 'team_leader', orchard_id: 'o1' } }),
}));
vi.mock('@/context/MessagingContext', () => ({ useMessaging: () => ({ broadcasts: [], unreadCount: 0 }) }));
vi.mock('@/components/common/UnclosedShiftsAlert', () => ({ UnclosedShiftsAlert: () => null }));
vi.mock('./TeamQualityTodayCard', () => ({ TeamQualityTodayCard: () => <div data-testid="quality-card" /> }));
vi.mock('@/components/common/row-history/RowHistory', () => ({ default: () => null }));
vi.mock('../manager/OrchardMapView', () => ({ default: () => <div data-testid="orchard-map" /> }));

import HomeView from './HomeView';
import TeamView from './TeamView';
import TasksView from './TasksView';
import { useHarvestStore } from '@/stores/useHarvestStore';
import type { LoadState } from '@/stores/loadState';
import { defaultSettings } from '@/stores/slices/settingsSlice';

const ana = { id: 'p1', name: 'Ana Rua', role: 'picker', status: 'active', team_leader_id: 'tl1', picker_id: 'P-1', current_row: 3, total_buckets_today: 0, safety_verified: true };
const fetchGlobalData = vi.fn().mockResolvedValue(undefined);
const show = (view: React.ReactElement, loadState: LoadState, extra: Record<string, unknown> = {}) => {
    useHarvestStore.setState({
        crew: [], rowAssignments: [], bucketRecords: [], buckets: [], orchardBlocks: [], loadState, fetchGlobalData,
        currentUser: { id: 'tl1', name: 'Maria', role: 'team_leader', orchard_id: 'o1' }, ...extra,
    } as never);
    render(view);
};

beforeEach(() => fetchGlobalData.mockClear());

describe('Home', () => {
    it('nothing could be read: says so instead of zeros and the morning checks, and tries again with my orchard', async () => {
        show(<HomeView />, { team: 'failed' });
        expect(screen.getByRole('alert')).toHaveTextContent('Could not load this');
        expect(screen.queryByText(/who is still pending/)).toBeNull();
        expect(screen.queryByText(/Active Crew/)).toBeNull();
        expect(screen.queryByText('$0')).toBeNull();
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Retry/ })); });
        expect(fetchGlobalData).toHaveBeenCalledWith('o1');
    });

    it('still loading: neither zeros nor an error', () => {
        show(<HomeView />, {});
        expect(screen.queryByRole('alert')).toBeNull();
        expect(screen.queryByText(/who is still pending/)).toBeNull();
        expect(screen.queryByText('$0')).toBeNull();
        expect(screen.getByTestId('not-read-yet')).toBeInTheDocument();
    });

    it('the crew kept on the phone is shown, but not its buckets of today as 0', () => {
        show(<HomeView />, { team: 'failed' }, { crew: [ana] });
        expect(screen.getByText('Ana Rua')).toBeInTheDocument();
        expect(screen.getByTestId('saved-copy')).toBeInTheDocument();
        expect(screen.queryByRole('alert')).toBeNull();
        expect(screen.queryByText('$0')).toBeNull();
        expect(screen.queryByText('0')).toBeNull();
        expect(screen.queryByText(/Pace is/)).toBeNull();
    });

    it('opening the app with a slow signal: the crew of the phone, but no figures of today yet', () => {
        show(<HomeView />, {}, { crew: [{ ...ana, total_buckets_today: 340 }] });
        expect(screen.getByText('Ana Rua')).toBeInTheDocument();
        // Pueden ser las de ayer: aún no se ha leído nada de hoy
        expect(screen.queryAllByText('340')).toHaveLength(0);
        expect(screen.queryByText('$0')).toBeNull();
        expect(screen.queryByText(/Pace is/)).toBeNull();
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('a later failure keeps the figures, as the last ones loaded', () => {
        show(<HomeView />, { team: 'stale' }, { crew: [{ ...ana, total_buckets_today: 12 }] });
        expect(screen.getByTestId('saved-copy')).toBeInTheDocument();
        expect(screen.getAllByText('12').length).toBeGreaterThan(0);
    });

    it('price of today never read: neither a made-up $6.50 nor a pay worked out with it', () => {
        show(<HomeView />, { team: 'ok' }, { crew: [{ ...ana, total_buckets_today: 12 }], settings: defaultSettings });
        expect(screen.getByTestId('tl-price-today')).not.toHaveTextContent('6.50');
        expect(screen.queryByText(/^\$/)).toBeNull();
    });

    it('read and empty: the usual zeros, no notice', () => {
        show(<HomeView />, { team: 'ok' }, { settings: { ...defaultSettings, piece_rates: [] } });
        expect(screen.getByText('$0')).toBeInTheDocument();
        expect(screen.queryByTestId('saved-copy')).toBeNull();
        expect(screen.queryByTestId('could-not-load')).toBeNull();
    });
});

describe('Team', () => {
    it('not read is not "no pickers"', () => {
        show(<TeamView />, { team: 'failed' });
        expect(screen.getByTestId('could-not-load')).toBeInTheDocument();
        expect(screen.queryByText(/No active pickers/)).toBeNull();
        expect(screen.queryByText('0')).toBeNull();
    });

    it('people kept on the phone: shown with a calm notice', () => {
        show(<TeamView />, { team: 'failed' }, { crew: [ana] });
        expect(screen.getByText('Ana Rua')).toBeInTheDocument();
        expect(screen.getByTestId('saved-copy')).toBeInTheDocument();
        // Sin las cubetas de hoy: «—», no 0
        expect(screen.getByTestId('team-buckets-p1')).toHaveTextContent('—');
    });

    it('still loading: no buckets of today yet for the people kept on the phone', () => {
        show(<TeamView />, {}, { crew: [{ ...ana, total_buckets_today: 340 }] });
        expect(screen.getByTestId('team-buckets-p1')).toHaveTextContent('—');
        // Los fichajes guardados pueden ser de ayer: tampoco se sabe cuántos están trabajando
        expect(screen.getAllByText('—')).toHaveLength(2);
    });

    it('read and empty: says there is nobody', () => {
        show(<TeamView />, { team: 'ok' });
        expect(screen.queryByTestId('could-not-load')).toBeNull();
        expect(screen.getAllByText('0').length).toBe(3);
    });
});

describe('Rows', () => {
    it('rows not read: does not invite to assign them again', () => {
        show(<TasksView />, { team: 'ok', rows: 'failed', blocks: 'failed' });
        expect(screen.queryByText('No rows assigned.')).toBeNull();
        expect(screen.getAllByTestId('could-not-load').length).toBeGreaterThan(0);
        // La ventana diría «el manager no te ha asignado ninguna»
        expect(screen.getByRole('button', { name: /Assign/ })).toBeDisabled();
        // Un mapa sin bloques leído de la nada diría «0 filas»
        expect(screen.queryByTestId('orchard-map')).toBeNull();
    });

    it('rows kept on the phone: shown with a calm notice', () => {
        show(<TasksView />, { team: 'stale', rows: 'stale', blocks: 'stale' }, {
            crew: [ana], orchardBlocks: [{ id: 'b1', name: 'A', totalRows: 5, startRow: 1, colorCode: '#fff', status: 'active', rowVarieties: {} }],
            rowAssignments: [{ id: 'a1', row_number: 3, side: 'north', assigned_pickers: ['p1'], completion_percentage: 0, team_leader_id: 'tl1' }],
        });
        expect(screen.getByTestId('orchard-map')).toBeInTheDocument();
        expect(screen.getAllByTestId('saved-copy')).toHaveLength(1);
        expect(screen.queryByTestId('could-not-load')).toBeNull();
    });

    it('still loading with the rows of the phone: no map of 0 blocks and no progress of 0 % yet', () => {
        show(<TasksView />, {}, {
            crew: [ana],
            rowAssignments: [{ id: 'a1', row_number: 3, side: 'north', assigned_pickers: ['p1'], completion_percentage: 0, team_leader_id: 'tl1' }],
        });
        expect(screen.queryByTestId('orchard-map')).toBeNull();
        expect(screen.queryByText('0%')).toBeNull();
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('read and empty: no rows assigned', () => {
        show(<TasksView />, { team: 'ok', rows: 'ok', blocks: 'ok' });
        expect(screen.getByText('No rows assigned.')).toBeInTheDocument();
        expect(screen.getByTestId('orchard-map')).toBeInTheDocument();
    });
});
