/** Alta de picker: si no se guarda, el error se ve (antes se pedía un toast que nunca se pintaba) */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('../../context/AuthContext', () => ({
    useAuth: () => ({ appUser: { id: 'tl-1', email: 'tl@test.com', role: 'team_leader' } }),
}));
vi.mock('@/stores/useHarvestStore', () => ({
    useHarvestStore: () => ({ orchard: { id: 'o-1', name: 'Test Orchard' } }),
}));
vi.mock('@/utils/logger', () => ({ logger: { debug: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('@/components/ui/ModalOverlay', () => ({
    default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

import AddPickerModal from './AddPickerModal';
import { BadgeTakenError } from '@/utils/badgeTakenError';

describe('AddPickerModal — error toast', () => {
    const addLiam = async (error: Error) => {
        const onClose = vi.fn();
        render(<AddPickerModal onClose={onClose} onAdd={vi.fn().mockRejectedValue(error)} />);
        fireEvent.change(screen.getByPlaceholderText("e.g. Liam O'Connor"), { target: { value: 'Liam Test' } });
        fireEvent.change(screen.getByPlaceholderText('e.g. 402'), { target: { value: '402' } });
        fireEvent.change(screen.getByPlaceholderText('HN-402'), { target: { value: 'HN-402' } });
        const safetyLabel = screen.getByText(/Safety Induction Completed/).closest('label')!;
        fireEvent.click(safetyLabel.querySelector('input[type="checkbox"]')!);
        fireEvent.click(screen.getByText('Add Picker to Team'));
        expect(await screen.findByText('error')).toBeTruthy(); // icono de error, no de éxito
        expect(onClose).not.toHaveBeenCalled();
    };

    it('shows why the picker is not saved, not the text of the database', async () => {
        await addLiam(new Error('new row violates row-level security policy for table "pickers"'));
        expect(screen.getByText(/You do not have permission for this/)).toBeTruthy();
        expect(screen.queryByText(/row-level/)).toBeNull();
    });

    // Lo dice el servidor, que no da el nombre de quien lo lleva
    it('an ID taken in another orchard: another person has it', async () => {
        await addLiam(new BadgeTakenError('402'));
        expect(screen.getByText('ID 402 is already used by another person. Give this person a different one.')).toBeTruthy();
    });
});
