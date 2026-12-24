/** Historial de filas: no haber podido leerlo no es «no se ha movido ninguna fila» */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const getHistory = vi.hoisted(() => vi.fn());
vi.mock('@/repositories/row.repository', () => ({ rowRepository: { getHistory } }));
const store = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('@/stores/useHarvestStore', () => ({ useHarvestStore: (sel: (s: unknown) => unknown) => sel(store.value) }));

const copy = vi.hoisted(() => ({ at: null as number | null }));
vi.mock('@/services/savedCopy', async importOriginal => ({ ...(await importOriginal<typeof import('@/services/savedCopy')>()), savedCopyAt: () => copy.at }));

import RowHistory from './RowHistory';

const visit = { id: 'v1', row_number: 42, side: 'north', team_leader_id: 'tl1', status: 'active', assigned_at: '2026-10-13T07:00:00+13:00', ended_at: null };
beforeEach(() => {
    copy.at = null;
    getHistory.mockReset().mockResolvedValue([visit]);
    store.value = { orchard: { id: 'o1' }, crew: [], rowAssignments: [], loadState: { team: 'ok' } };
});

describe('RowHistory', () => {
    it('failed: says so (with signal too) and Retry reads it', async () => {
        getHistory.mockRejectedValueOnce(new Error('500'));
        render(<RowHistory teamLeaderId="tl1" />);
        expect(await screen.findByText('Could not load the row history')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        expect((await screen.findAllByText(/42/)).length).toBeGreaterThan(0);
        expect(screen.queryByText('Could not load the row history')).toBeNull();
    });

    it('this week not read: the rows of today are not shown as the ones of the week', async () => {
        render(<RowHistory teamLeaderId="tl1" />);
        await screen.findAllByText(/42/);
        getHistory.mockRejectedValueOnce(new Error('500'));
        fireEvent.click(screen.getByRole('button', { name: 'This week' }));
        await screen.findByText('Could not load the row history');
        expect(screen.queryByText(/42/)).toBeNull();
    });

    it('answered with the copy the phone keeps: said, with a retry', async () => {
        copy.at = Date.now() - 3_600_000;
        render(<RowHistory teamLeaderId="tl1" />);
        await screen.findAllByText(/42/);
        expect(screen.getByTestId('saved-copy')).toBeInTheDocument();
        copy.at = null;
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        await waitFor(() => expect(screen.queryByTestId('saved-copy')).toBeNull());
    });

    it('orchard not known yet: does not say no row was worked', async () => {
        store.value = { ...store.value, orchard: null };
        render(<RowHistory teamLeaderId="tl1" />);
        await waitFor(() => expect(screen.getByTestId('row-history')).toBeInTheDocument());
        expect(screen.getByTestId('row-history').querySelectorAll('p')).toHaveLength(0);
        expect(getHistory).not.toHaveBeenCalled();
    });
});
