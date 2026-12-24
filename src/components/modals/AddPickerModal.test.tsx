/**
 * AddPickerModal.test.tsx — Tests for adding a new picker
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import AddPickerModal from './AddPickerModal';
import { BadgeTakenError } from '@/utils/badgeTakenError';
import { logger } from '@/utils/logger';

// Mock dependencies
vi.mock('../../context/AuthContext', () => ({
    useAuth: () => ({ appUser: { id: 'tl-1', email: 'tl@test.com', role: 'team_leader' } }),
}));
vi.mock('@/stores/useHarvestStore', () => ({
    useHarvestStore: () => ({ orchard: { id: 'o-1', name: 'Test Orchard' } }),
}));
vi.mock('@/utils/logger', () => ({
    logger: { debug: vi.fn(), error: vi.fn() },
}));
const toast = vi.hoisted(() => ({ showToast: vi.fn() }));
vi.mock('@/hooks/useToast', () => ({ useToast: () => toast }));
vi.mock('@/components/ui/ModalOverlay', () => ({
    default: ({ children, onClose }: { children: React.ReactNode; onClose: () => void }) => (
        <div data-testid="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
            {children}
        </div>
    ),
}));

describe('AddPickerModal', () => {
    const onClose = vi.fn();
    const onAdd = vi.fn();

    beforeEach(() => {
        vi.clearAllMocks();
        onAdd.mockResolvedValue(undefined);
    });

    it('renders "Add New Picker" heading', () => {
        render(<AddPickerModal onClose={onClose} onAdd={onAdd} />);
        expect(screen.getByText('Add New Picker')).toBeTruthy();
    });

    it('renders all required fields', () => {
        render(<AddPickerModal onClose={onClose} onAdd={onAdd} />);
        expect(screen.getByText('Full Name *')).toBeTruthy();
        expect(screen.getByText('Picker ID *')).toBeTruthy();
        expect(screen.getByText('Harness No. *')).toBeTruthy();
    });

    it('does not ask for start time or row (they were never saved)', () => {
        render(<AddPickerModal onClose={onClose} onAdd={onAdd} />);
        expect(screen.queryByText('Start Time *')).toBeNull();
        expect(screen.queryByText('Row (Optional)')).toBeNull();
    });

    it('renders Safety Induction section', () => {
        render(<AddPickerModal onClose={onClose} onAdd={onAdd} />);
        expect(screen.getByText('Safety Induction')).toBeTruthy();
    });

    // Decía «Cooper Lane Protocols» (el huerto de la demo) en todos los huertos
    it('the safety protocols are those of this orchard', () => {
        render(<AddPickerModal onClose={onClose} onAdd={onAdd} />);
        expect(screen.getByText('Test Orchard Protocols')).toBeTruthy();
        expect(screen.queryByText(/Cooper Lane/)).toBeNull();
    });

    it('submit button is disabled when fields are empty', () => {
        render(<AddPickerModal onClose={onClose} onAdd={onAdd} />);
        const btn = screen.getByText('Add Picker to Team');
        expect((btn as HTMLButtonElement).disabled).toBe(true);
    });

    it('submit button is disabled until safety checks are completed', () => {
        render(<AddPickerModal onClose={onClose} onAdd={onAdd} />);

        // Fill all required fields
        fireEvent.change(screen.getByPlaceholderText("e.g. Liam O'Connor"), { target: { value: 'Test Name' } });
        fireEvent.change(screen.getByPlaceholderText('e.g. 402'), { target: { value: '402' } });
        fireEvent.change(screen.getByPlaceholderText('HN-402'), { target: { value: 'HN-402' } });

        // Button should still be disabled (safety not checked)
        const btn = screen.getByText('Add Picker to Team');
        expect((btn as HTMLButtonElement).disabled).toBe(true);
    });

    it('enables submit after filling all fields and checking safety', () => {
        render(<AddPickerModal onClose={onClose} onAdd={onAdd} />);

        fireEvent.change(screen.getByPlaceholderText("e.g. Liam O'Connor"), { target: { value: 'Test Name' } });
        fireEvent.change(screen.getByPlaceholderText('e.g. 402'), { target: { value: '402' } });
        fireEvent.change(screen.getByPlaceholderText('HN-402'), { target: { value: 'HN-402' } });

        // Check safety induction
        const safetyText = screen.getByText(/Safety Induction Completed/);
        const label = safetyText.closest('label')!;
        const checkbox = label.querySelector('input[type="checkbox"]')!;
        fireEvent.click(checkbox);

        const btn = screen.getByText('Add Picker to Team');
        expect((btn as HTMLButtonElement).disabled).toBe(false);
    });

    it('calls onAdd with correct data after submit', async () => {
        render(<AddPickerModal onClose={onClose} onAdd={onAdd} />);

        fireEvent.change(screen.getByPlaceholderText("e.g. Liam O'Connor"), { target: { value: 'Liam Test' } });
        fireEvent.change(screen.getByPlaceholderText('e.g. 402'), { target: { value: '402' } });
        fireEvent.change(screen.getByPlaceholderText('HN-402'), { target: { value: 'HN-402' } });

        const safetyLabel = screen.getByText(/Safety Induction Completed/).closest('label')!;
        fireEvent.click(safetyLabel.querySelector('input[type="checkbox"]')!);

        fireEvent.click(screen.getByText('Add Picker to Team'));

        await waitFor(() => {
            expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({
                name: 'Liam Test',
                picker_id: '402',
                harness_id: 'HN-402',
                role: 'picker', // la BD solo acepta minúsculas
                status: 'active',
                safety_verified: true,
            }));
        });
    });

    it('calls onClose after successful submission', async () => {
        render(<AddPickerModal onClose={onClose} onAdd={onAdd} />);

        fireEvent.change(screen.getByPlaceholderText("e.g. Liam O'Connor"), { target: { value: 'Test' } });
        fireEvent.change(screen.getByPlaceholderText('e.g. 402'), { target: { value: '1' } });
        fireEvent.change(screen.getByPlaceholderText('HN-402'), { target: { value: 'HN' } });
        fireEvent.click(screen.getByText(/Safety Induction Completed/).closest('label')!.querySelector('input[type="checkbox"]')!);

        fireEvent.click(screen.getByText('Add Picker to Team'));
        await waitFor(() => expect(onClose).toHaveBeenCalled());
    });

    // logger.error acaba en Sentry: el nombre de quien lleva el distintivo no puede ir ahí
    it('badge already in use: says whose on screen, and the name never reaches the error log', async () => {
        const taken = new BadgeTakenError('402', 'Sione Test');
        expect(JSON.stringify([taken.message, String(taken.stack), { ...taken }])).not.toContain('Sione');
        onAdd.mockRejectedValue(taken);
        render(<AddPickerModal onClose={onClose} onAdd={onAdd} />);
        fireEvent.change(screen.getByPlaceholderText("e.g. Liam O'Connor"), { target: { value: 'Test' } });
        fireEvent.change(screen.getByPlaceholderText('e.g. 402'), { target: { value: '402' } });
        fireEvent.change(screen.getByPlaceholderText('HN-402'), { target: { value: 'HN' } });
        fireEvent.click(screen.getByText(/Safety Induction Completed/).closest('label')!.querySelector('input[type="checkbox"]')!);
        fireEvent.click(screen.getByText('Add Picker to Team'));
        await waitFor(() => expect(toast.showToast).toHaveBeenCalledWith(expect.stringMatching(/402.*Sione Test/), 'error'));
        expect(logger.error).not.toHaveBeenCalled();
        expect(onClose).not.toHaveBeenCalled();
    });

    it('calls onClose when close button clicked', () => {
        render(<AddPickerModal onClose={onClose} onAdd={onAdd} />);
        fireEvent.click(screen.getByText('close'));
        expect(onClose).toHaveBeenCalled();
    });
});
