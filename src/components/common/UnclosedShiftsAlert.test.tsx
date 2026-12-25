import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const getUnclosed = vi.fn();
vi.mock('@/repositories/attendance.repository', () => ({
    attendanceRepository: { getUnclosedPastShifts: (...a: unknown[]) => getUnclosed(...a) },
}));
vi.mock('@/utils/nzst', () => ({ todayNZST: () => '2026-10-12' }));

import { UnclosedShiftsAlert } from './UnclosedShiftsAlert';

describe('UnclosedShiftsAlert', () => {
    it('no muestra nada si no hay tramos sin cerrar', async () => {
        getUnclosed.mockResolvedValueOnce([]);
        const { container } = render(<UnclosedShiftsAlert />);
        await new Promise(r => setTimeout(r, 0));
        expect(container).toBeEmptyDOMElement();
    });

    it('cuenta tramos y personas y lista quién y cuándo', async () => {
        getUnclosed.mockResolvedValueOnce([
            { id: 'a', pickerId: 'p1', pickerName: 'Ana', orchardName: 'A', date: '2026-10-10', checkIn: '2026-10-09T18:00:00Z' },
            { id: 'b', pickerId: 'p1', pickerName: 'Ana', orchardName: 'A', date: '2026-10-11', checkIn: '2026-10-10T18:00:00Z' },
        ]);
        render(<UnclosedShiftsAlert orchardId="o1" />);
        expect(await screen.findByText(/2 shifts from past days with no check-out \(1 person\)/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button'));
        expect(screen.getByText('Ana — 10/10/2026 (in 07:00, A)')).toBeInTheDocument();
        expect(getUnclosed).toHaveBeenLastCalledWith('2026-10-12', { orchardId: 'o1', pickerIds: undefined });
    });

    it('whoever can correct them opens the timesheets of that day from the list', async () => {
        getUnclosed.mockResolvedValueOnce([
            { id: 'a', pickerId: 'p1', pickerName: 'Ana', orchardName: 'A', date: '2026-10-10', checkIn: '2026-10-09T18:00:00Z' },
        ]);
        const onOpenDay = vi.fn();
        render(<UnclosedShiftsAlert onOpenDay={onOpenDay} />);
        fireEvent.click(await screen.findByRole('button'));
        fireEvent.click(screen.getByRole('button', { name: /^Ana/ }));
        expect(onOpenDay).toHaveBeenCalledWith('2026-10-10');
    });

    it('a shift open today for more than 14 h is listed as a forgotten check-out', async () => {
        getUnclosed.mockResolvedValueOnce([
            { id: 'c', pickerId: 'p2', pickerName: 'Bo', orchardName: 'A', date: '2026-10-12', checkIn: '2026-10-11T17:00:00Z', long: true },
        ]);
        render(<UnclosedShiftsAlert />);
        expect(await screen.findByText(/open for more than 14 h \(1 person\)\. At most 14 h are paid/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button'));
        expect(screen.getByText('Bo — open since 06:00 (A), more than 14 h')).toBeInTheDocument();
    });

    // Sin respuesta no enseñaba nada, igual que cuando no hay ninguno
    it('says so when they could not be read, and Retry reads them again', async () => {
        getUnclosed.mockRejectedValueOnce(new Error('no signal')).mockResolvedValueOnce([
            { id: 'a', pickerId: 'p1', pickerName: 'Ana', orchardName: 'A', date: '2026-10-10', checkIn: '2026-10-09T18:00:00Z' },
        ]);
        render(<UnclosedShiftsAlert />);
        expect(await screen.findByText('Shifts with no check-out could not be checked.')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        expect(await screen.findByTestId('unclosed-shifts-alert')).toBeInTheDocument();
        expect(screen.queryByText(/could not be checked/)).toBeNull();
    });

    it('a failed read for another orchard does not leave the previous orchard on screen', async () => {
        getUnclosed.mockResolvedValueOnce([
            { id: 'a', pickerId: 'p1', pickerName: 'Ana', orchardName: 'A', date: '2026-10-10', checkIn: '2026-10-09T18:00:00Z' },
        ]).mockRejectedValueOnce(new Error('no signal'));
        const { rerender } = render(<UnclosedShiftsAlert orchardId="o1" />);
        await screen.findByTestId('unclosed-shifts-alert');
        rerender(<UnclosedShiftsAlert orchardId="o2" />);
        await waitFor(() => expect(screen.queryByTestId('unclosed-shifts-alert')).toBeNull());
        expect(screen.getByText(/could not be checked/)).toBeInTheDocument();
    });
});
