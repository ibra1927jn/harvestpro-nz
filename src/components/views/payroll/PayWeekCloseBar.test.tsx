import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PayWeekCloseBar, type PayWeekCloseBarProps } from './PayWeekCloseBar';

const base: PayWeekCloseBarProps = {
    weekEnd: '2026-10-11', closedInfo: null, canManageWeek: true, weekFinished: true,
    closing: false, closeResult: null, onClose: vi.fn(), onReopen: vi.fn(),
};

describe('PayWeekCloseBar', () => {
    it('semana en curso: no se puede cerrar', () => {
        render(<PayWeekCloseBar {...base} weekFinished={false} />);
        expect(screen.getByTestId('pay-week-open')).toBeInTheDocument();
        expect(screen.queryByText('Close pay week')).toBeNull();
    });

    it('semana terminada: pide confirmación antes de cerrar', () => {
        const onClose = vi.fn();
        render(<PayWeekCloseBar {...base} onClose={onClose} />);
        fireEvent.click(screen.getByText('Close pay week'));
        expect(onClose).not.toHaveBeenCalled();
        fireEvent.click(screen.getByText('Yes, close the week to Sun, 11 Oct'));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('doble toque: donde estaba «Cerrar» queda Cancelar, y ocupa al menos lo mismo', () => {
        render(<PayWeekCloseBar {...base} />);
        const close = screen.getByText('Close pay week');
        const row = close.parentElement!;
        fireEvent.click(close);
        const column = row.lastElementChild!;
        // Columna: Cancelar arriba (mismo sitio) y a todo el ancho; el sí, debajo
        expect(column).toHaveClass('flex-col', 'items-stretch');
        expect(column.children[0]).toHaveTextContent('Cancel');
        expect(column.children[1]).toHaveTextContent('Yes, close the week');
    });

    it('sin permiso no aparece el botón', () => {
        render(<PayWeekCloseBar {...base} canManageWeek={false} />);
        expect(screen.queryByText('Close pay week')).toBeNull();
    });

    it('muestra quién tiene horas sin cerrar', () => {
        render(<PayWeekCloseBar {...base} closeResult={{
            week: { start: '2026-10-05', end: '2026-10-11' }, closed: false, reason: 'ESTIMATED_HOURS',
            pending: [{ picker_id: 'p1', picker_name: 'Ana', dates: ['2026-10-07'] }],
        }} />);
        expect(screen.getByText('Ana: Wed, 7 Oct')).toBeInTheDocument();
    });

    it('cubetas sin turno: lo dice, y manda a quien puede añadirlo y a su pestaña', () => {
        render(<PayWeekCloseBar {...base} closeResult={{
            week: { start: '2026-10-05', end: '2026-10-11' }, closed: false, reason: 'ESTIMATED_HOURS',
            pending: [{ picker_id: 'p1', picker_name: 'Ana', dates: ['2026-10-07', '2026-10-08'], issues: [{ date: '2026-10-07', issue: 'no_check_out' }, { date: '2026-10-08', issue: 'no_shift' }] }],
        }} />);
        expect(screen.getByText('Ana: Wed, 7 Oct, Thu, 8 Oct (no shift)')).toBeInTheDocument();
        expect(screen.getByRole('alert')).toHaveTextContent('The manager adds the check-out or the missing shift in Timesheets, or the team leader in Timesheet.');
    });

    it('muestra quién tiene horas sin aprobar (ninguna hora se paga sin revisar)', () => {
        render(<PayWeekCloseBar {...base} closeResult={{
            week: { start: '2026-10-05', end: '2026-10-11' }, closed: false, reason: 'UNREVIEWED_HOURS',
            pending: [{ picker_id: 'p1', picker_name: 'Ana', dates: ['2026-10-07'], issues: [{ date: '2026-10-07', issue: 'rejected' }] }],
        }} />);
        expect(screen.getByRole('alert')).toHaveTextContent('no hour is paid without review');
        expect(screen.getByText('Ana: Wed, 7 Oct')).toBeInTheDocument();
    });

    it('reabrir exige motivo', () => {
        const onReopen = vi.fn();
        render(<PayWeekCloseBar {...base} closedInfo={{ closed_at: '2026-10-12T01:00:00Z', closed_by: 'u1' }} onReopen={onReopen} />);
        fireEvent.click(screen.getByText('Reopen week'));
        const confirm = screen.getByText('Confirm reopen');
        expect(confirm).toBeDisabled();
        fireEvent.change(screen.getByLabelText('Reason to reopen the week'), { target: { value: 'Missing shift for Ana' } });
        fireEvent.click(confirm);
        expect(onReopen).toHaveBeenCalledWith('Missing shift for Ana');
    });
});
