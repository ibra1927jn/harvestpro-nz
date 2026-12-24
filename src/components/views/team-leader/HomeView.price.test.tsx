/** El precio que ve el team leader es el de las filas donde está ahora su equipo */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser: { id: 'tl1', full_name: 'Mere Tau', role: 'team_leader' } }) }));

import HomeView from './HomeView';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { todayNZST } from '@/utils/nzst';
import type { Picker, RowAssignment } from '@/types';

const person = (id: string, current_row: number, present = true) => ({
    id, picker_id: id, name: id, role: 'picker', status: 'active', team_leader_id: 'tl1', current_row, qcStatus: [],
    ...(present ? { checked_in_today: true, check_in: new Date().toISOString() } : {}),
}) as unknown as Picker;
const row = (n: number, people: string[]) => ({ id: `a${n}`, row_number: n, side: 'north', assigned_pickers: people, completion_percentage: 0, team_leader_id: 'tl1' }) as RowAssignment;
const price = () => screen.getByTestId('tl-price-today').textContent;

beforeEach(() => {
    const today = todayNZST();
    useHarvestStore.setState(s => ({
        orchard: { id: 'o1', name: 'A' }, loadState: { team: 'ok' }, bucketRecords: [], buckets: [],
        rowAssignments: [row(10, ['ana', 'ben', 'cleo']), row(30, ['ana', 'ben', 'cleo'])],
        orchardBlocks: [{ id: 'b', name: 'B', totalRows: 40, startRow: 1, colorCode: '#000', status: 'idle', rowVarieties: { 10: 'Lapins', 30: 'Sweetheart' } }],
        settings: {
            ...s.settings, piece_rate: 6.5,
            piece_rates: [{ orchardId: 'o1', variety: null, effectiveDate: today, pieceRate: 6.5 }, { orchardId: 'o1', variety: 'Sweetheart', effectiveDate: today, pieceRate: 8 }],
        },
    }));
});

describe("the team leader's price of today", () => {
    it('is the one of the row where the team is, not of the last assigned one', () => {
        useHarvestStore.setState({ crew: [person('ana', 10), person('ben', 10)] });
        render(<HomeView />);
        expect(price()).toBe('Piece Rate: $6.50 / bucket · Lapins');
    });

    it('says both when the team is split between two varieties, without counting who is not here', () => {
        useHarvestStore.setState({ crew: [person('ana', 30), person('ben', 10), person('cleo', 30)] });
        const { unmount } = render(<HomeView />);
        expect(price()).toBe('Piece Rate: $6.50 / bucket · Lapins, $8.00 / bucket · Sweetheart');
        unmount();
        useHarvestStore.setState({ crew: [person('ana', 30), person('ben', 10, false), person('cleo', 30)] });
        render(<HomeView />);
        expect(price()).toBe('Piece Rate: $8.00 / bucket · Sweetheart');
    });

    it('without any row, the general price', () => {
        useHarvestStore.setState({ crew: [person('dan', 0)], rowAssignments: [] });
        render(<HomeView />);
        expect(price()).toBe('Piece Rate: $6.50 / bucket');
    });
});
