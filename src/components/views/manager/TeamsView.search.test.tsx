/** Equipos → buscar: «team leaders, runners, pickers», como dice la caja */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@/test-utils';
import type { Picker } from '@/types';
import { useHarvestStore } from '@/stores/useHarvestStore';

vi.mock('@/components/common/account/UserAvatar', () => ({ default: () => null }));
vi.mock('@/hooks/useLeave', () => ({ useLeaveOnDay: () => new Map() }));
vi.mock('../../modals/TeamLeaderSelectionModal', () => ({ default: () => null }));
vi.mock('../../modals/ImportCSVModal', () => ({ default: () => null }));
vi.mock('./teams/TeamsToolbar', () => ({
    default: ({ search, setSearch }: { search: string; setSearch: (s: string) => void }) =>
        <input aria-label="search" value={search} onChange={e => setSearch(e.target.value)} />,
}));

import TeamsView from './TeamsView';

const person = (id: string, name: string, role: string, extra: Partial<Picker> = {}): Picker => ({
    id, name, picker_id: id.toUpperCase(), role, orchard_id: 'o1', status: 'active', safety_verified: true,
    avatar: '', current_row: 1, total_buckets_today: 10, hours: 2, qcStatus: [], ...extra,
} as Picker);
const CREW = [
    person('tl1', 'Mere Hall', 'team_leader'),
    person('tl2', 'Ana Vila', 'team_leader'),
    person('p101', 'José Ngāta', 'picker', { team_leader_id: 'tl1' }),
    person('p102', 'Losa Te Rangi', 'picker', { team_leader_id: 'tl1' }),
    person('p103', 'Rui Costa', 'picker', { team_leader_id: 'tl2' }),
    person('p104', 'Sol Ito', 'picker'),
    person('r1', 'Rua Kane', 'runner'),
];
const show = () => render(<TeamsView crew={CREW} setSelectedUser={vi.fn()} settings={null} orchardId="o1" />);
const type = (value: string) => fireEvent.change(screen.getByLabelText('search'), { target: { value } });
const leaders = () => screen.queryAllByTestId(/^team-presence-/).map(e => e.getAttribute('data-testid')!.slice(14));

describe('TeamsView search', () => {
    beforeEach(() => useHarvestStore.setState({ dataStatus: 'ok', rowAssignments: [] }));

    it.each(['jose ngata ', 'Ngata, José', 'P101'])('"%s" finds the picker inside the open card of the leader', query => {
        show();
        type(query);
        expect(leaders()).toEqual(['tl1']);
        // Abierta y solo con quien coincide; los totales siguen siendo los del equipo
        expect(screen.getByTestId('presence-p101')).toBeInTheDocument();
        expect(screen.queryByTestId('presence-p102')).toBeNull();
        expect(screen.getByTestId('crew-tl1')).toHaveClass('opacity-100');
        expect(screen.getByText('2 members')).toBeInTheDocument();
        expect(screen.queryByTestId('unassigned-pickers')).toBeNull();
    });

    it('a leader found by name keeps the whole team, closed', () => {
        show();
        type(' mere');
        expect(leaders()).toEqual(['tl1']);
        expect(screen.getByTestId('crew-tl1')).toHaveClass('opacity-0');
        expect(screen.getByTestId('presence-p102')).toBeInTheDocument();
    });

    it('also finds a picker without a leader', () => {
        show();
        type('sol');
        expect(within(screen.getByTestId('unassigned-pickers')).getByText('Sol Ito')).toBeInTheDocument();
        expect(leaders()).toEqual([]);
        // Sin decir «sin resultados» encima de quien sí se ha encontrado
        expect(screen.queryByText('No results for "sol"')).toBeNull();
    });

    it('nobody matches is not an orchard without teams', () => {
        show();
        type('zzz');
        expect(screen.getAllByText('No results for "zzz"')).toHaveLength(1);
        expect(screen.queryByText('No Harvest Teams')).toBeNull();
        expect(screen.queryByText('Assign a leader')).toBeNull();
        expect(screen.queryByText('No Bucket Runners Assigned')).toBeNull();
        type('');
        expect(leaders()).toEqual(['tl1', 'tl2']);
    });
});
