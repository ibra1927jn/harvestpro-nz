/** Si el servidor no acepta mover al equipo de fila, se ve (el aviso no se pintaba nunca). */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import RowAssignmentModal from './RowAssignmentModal';

describe('RowAssignmentModal', () => {
    it('a move that was refused is said on screen and the window stays open', async () => {
        const onClose = vi.fn();
        render(
            <RowAssignmentModal
                onClose={onClose}
                onAssign={vi.fn().mockRejectedValue(new Error('refused'))}
                pickers={[{ id: 'p1', name: 'Ana', avatar: 'AN', idNumber: 'P-1', status: 'Active' }]}
                allowedRows={[3]}
            />
        );
        fireEvent.click(screen.getByRole('checkbox'));
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Assign.*3/ })); });
        expect(await screen.findByText("Error assigning row", { selector: ".font-bold" })).toBeInTheDocument();
        expect(onClose).not.toHaveBeenCalled();
    });
});
