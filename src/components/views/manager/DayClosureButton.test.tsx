/**
 * DayClosureButton.test.tsx — cierre del día (B2, auditoría 2026-10-23)
 *
 * - El estado «día cerrado» se lee de day_closures al cargar: no se puede cerrar dos veces
 * - Cerrar: resumen (calculate-payroll) → confirmación → day_closures (upsert) →
 *   auditoría por submit-audit-log (logAudit) → aviso visible y store
 * - Errores de resumen y de guardado
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DayClosureButton } from './DayClosureButton';
import type { PayrollResult } from '@/services/payroll.service';

const mockPayrollResult: PayrollResult = {
    orchard_id: 'orchard-1',
    date_range: { start: '2026-02-14', end: '2026-02-14' },
    picker_breakdown: [],
    settings: { bucket_rate: 5.00, min_wage_rate: 23.95 },
    summary: {
        total_buckets: 320,
        total_hours: 48.5,
        total_piece_rate_earnings: 1600.00,
        total_top_up: 250.00,
        total_earnings: 1850.00,
    },
    compliance: { workers_total: 12, workers_below_minimum: 3, compliance_rate: 75.0 },
};

const mockFetchGlobalData = vi.fn().mockResolvedValue(undefined);
const mockSetDayClosed = vi.fn();
let storeDayClosed = false;
// OrchardDataBootstrap lo rellena con el usuario de la sesión; antes se quedaba en null
let storeUser: { id: string; name: string } | null = { id: 'user-1', name: 'Manager' };

vi.mock('@/stores/useHarvestStore', () => ({
    useHarvestStore: (selector: (state: Record<string, unknown>) => unknown) => selector({
        orchard: { id: 'orchard-1', name: 'Te Puke Orchard' },
        currentUser: storeUser,
        fetchGlobalData: mockFetchGlobalData,
        dayClosed: storeDayClosed,
        setDayClosed: mockSetDayClosed,
    }),
}));

const mockCalculatePayroll = vi.fn();
vi.mock('@/services/payroll.service', () => ({
    payrollService: { calculatePayroll: (...args: unknown[]) => mockCalculatePayroll(...args) },
}));

const mockGetForDate = vi.fn();
const mockClose = vi.fn();
vi.mock('@/repositories/day-closure.repository', () => ({
    dayClosureRepository: {
        getForDate: (...a: unknown[]) => mockGetForDate(...a),
        close: (...a: unknown[]) => mockClose(...a),
    },
}));

const mockLogAudit = vi.fn().mockResolvedValue(undefined);
vi.mock('@/services/audit.service', () => ({
    logAudit: (...a: unknown[]) => mockLogAudit(...a),
}));

vi.mock('@/utils/nzst', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@/utils/nzst')>()),
    todayNZST: () => '2026-02-14',
    nowNZST: () => '2026-02-14T10:00:00+13:00',
}));

vi.mock('@/utils/logger', () => ({
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('@/components/ui/Toast', () => ({
    default: ({ message, type }: { message: string; type: string }) => (
        <div data-testid="toast" data-type={type}>{message}</div>
    ),
}));

describe('DayClosureButton', () => {
    const user = userEvent.setup();
    /** Espera a que el botón rojo se pueda pulsar (evita el doble toque) y lo pulsa */
    const confirmClosure = async () => {
        const btn = await screen.findByRole('button', { name: /Confirm Closure/ });
        await waitFor(() => expect(btn).toBeEnabled(), { timeout: 3000 });
        await user.click(btn);
    };

    beforeEach(() => {
        vi.clearAllMocks();
        storeDayClosed = false;
        mockCalculatePayroll.mockResolvedValue(mockPayrollResult);
        mockGetForDate.mockResolvedValue(null);
        mockClose.mockResolvedValue({ id: 'closure-1', orchard_id: 'orchard-1', date: '2026-02-14', status: 'closed' });
    });

    it('renders the closure button and reads today\'s closure from the database', async () => {
        render(<DayClosureButton />);
        const btn = screen.getByRole('button');
        expect(btn).toHaveTextContent('End & Lock Day');
        expect(btn).toBeEnabled();
        await waitFor(() => expect(mockGetForDate).toHaveBeenCalledWith('orchard-1', '2026-02-14'));
        expect(mockSetDayClosed).toHaveBeenCalledWith(false);
    });

    it('a day already closed (from day_closures) cannot be closed again', async () => {
        mockGetForDate.mockResolvedValue({ id: 'c0', status: 'closed' });
        render(<DayClosureButton />);
        await waitFor(() => expect(mockSetDayClosed).toHaveBeenCalledWith(true));
    });

    it('when the store says closed the button is disabled and says so', async () => {
        storeDayClosed = true;
        render(<DayClosureButton />);
        const btn = screen.getByRole('button');
        expect(btn).toBeDisabled();
        expect(btn).toHaveTextContent('Day closed');
        expect(screen.getByTestId('day-closed-status')).toBeInTheDocument();
        await user.click(btn);
        expect(mockCalculatePayroll).not.toHaveBeenCalled();
    });

    it('clicking the button fetches payroll and shows the confirmation modal', async () => {
        render(<DayClosureButton />);
        await user.click(screen.getByRole('button'));
        await waitFor(() => expect(mockCalculatePayroll).toHaveBeenCalledWith('orchard-1', '2026-02-14', '2026-02-14'));
        expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('End & Lock Day');
        expect(screen.getByText('320')).toBeInTheDocument();
        expect(screen.getByText('48.5h')).toBeInTheDocument();
        expect(screen.getByText('$1,850.00 NZD')).toBeInTheDocument();
        // «75% compliance rate» en verde: necesitar complemento no es incumplir, ni cobrarlo es cumplir la ley
        expect(document.body.textContent).not.toMatch(/compliance rate|immutable/i);
        expect(document.body.textContent).toMatch(/only an admin can reopen/i);
        expect(screen.getByText('3 required top-up')).toBeInTheDocument();
    });

    it('on a public holiday the lines add up to the total', async () => {
        mockCalculatePayroll.mockResolvedValue({ ...mockPayrollResult, summary: { ...mockPayrollResult.summary, total_earnings: 2650 } });
        render(<DayClosureButton />);
        await user.click(screen.getByRole('button'));
        await waitFor(() => expect(screen.getByText('Public holiday premium')).toBeInTheDocument());
        // 1.600 de cubetas + 800 de festivo + 250 de complemento = 2.650
        expect(screen.getByText('$800.00')).toBeInTheDocument();
    });

    // flex-9: el jornal de team leaders y runners salía como complemento, y ellos como quien no llega al mínimo
    it('the wages of who is paid by the hour have their own line, and the lines still add up', async () => {
        const day = { date: '2026-02-14', hours: 5, pieceEarnings: 0, topUp: 150, isPublicHoliday: false };
        mockCalculatePayroll.mockResolvedValue({ ...mockPayrollResult, picker_breakdown: [{ picker_id: 'tl', hourly: true, top_up_required: 150, days: [day] }] });
        render(<DayClosureButton />);
        await user.click(screen.getByRole('button'));
        const line = async (label: string) => (await screen.findByText(label)).parentElement!;
        // 1.600 de cubetas + 150 por horas + 100 de complemento = 1.850
        expect(await line('Paid hourly')).toHaveTextContent('$150.00');
        expect(await line('Minimum wage top-up')).toHaveTextContent('$100.00');
        expect(screen.getByText('$1,850.00 NZD')).toBeInTheDocument();
        expect(screen.queryByText('Public holiday premium')).toBeNull();
    });

    it('cancel closes the confirmation modal', async () => {
        render(<DayClosureButton />);
        await user.click(screen.getByRole('button'));
        await waitFor(() => expect(screen.getByText('Cancel')).toBeInTheDocument());
        await user.click(screen.getByText('Cancel'));
        expect(screen.queryByText('Cancel')).not.toBeInTheDocument();
    });

    it('confirming saves the closure, audits it through submit-audit-log and confirms', async () => {
        render(<DayClosureButton />);
        await user.click(screen.getByRole('button'));
        await confirmClosure();

        await waitFor(() => expect(mockClose).toHaveBeenCalledWith('orchard-1', '2026-02-14', 'user-1', {
            total_buckets: 320, total_cost: 1850, total_hours: 48.5, wage_violations: 3,
        }));
        expect(mockLogAudit).toHaveBeenCalledWith('day.closed', 'day_closed', expect.objectContaining({
            userId: 'user-1', orchardId: 'orchard-1', entityType: 'day_closures', entityId: 'closure-1', immediate: true,
            details: expect.objectContaining({ date: '2026-02-14', total_buckets: 320 }),
        }));
        await waitFor(() => expect(mockSetDayClosed).toHaveBeenCalledWith(true));
        expect(mockFetchGlobalData).toHaveBeenCalledOnce();
        const toast = screen.getByTestId('toast');
        expect(toast).toHaveTextContent('closed and locked successfully');
        expect(toast).toHaveAttribute('data-type', 'success');
    });

    it('without the session user in the store (as before the bootstrap set it) nothing is closed', async () => {
        storeUser = null;
        try {
            render(<DayClosureButton />);
            await user.click(screen.getByRole('button'));
            await confirmClosure();
            await new Promise(r => setTimeout(r, 20));
            expect(mockClose).not.toHaveBeenCalled();
        } finally {
            storeUser = { id: 'user-1', name: 'Manager' };
        }
    });

    it('shows an error toast when the payroll summary fails', async () => {
        mockCalculatePayroll.mockRejectedValue(new Error('Edge Function timeout'));
        render(<DayClosureButton />);
        await user.click(screen.getByRole('button'));
        await waitFor(() => expect(screen.getByTestId('toast')).toHaveAttribute('data-type', 'error'));
        expect(screen.queryByText('Cancel')).not.toBeInTheDocument();
    });

    it('shows an error toast when saving the closure fails, without marking the day closed', async () => {
        mockClose.mockRejectedValue(new Error('Database error'));
        render(<DayClosureButton />);
        await user.click(screen.getByRole('button'));
        await confirmClosure();
        await waitFor(() => expect(screen.getByTestId('toast')).toHaveTextContent('The day was not closed'));
        expect(mockSetDayClosed).not.toHaveBeenCalledWith(true);
        expect(mockLogAudit).not.toHaveBeenCalled();
    });

    it('says why the day was not closed in plain words, not with the text of the database', async () => {
        mockClose.mockRejectedValueOnce(new Error('new row violates row-level security policy for table "day_closures"'));
        render(<DayClosureButton />);
        await user.click(screen.getByRole('button'));
        await confirmClosure();
        const toast = await screen.findByTestId('toast');
        expect(toast.textContent).toMatch(/The day was not closed.*permission/);
        expect(toast.textContent).not.toMatch(/row-level|day_closures/);
    });

    it('the confirmation is a real dialog on the screen, with Cancel well apart from Confirm', async () => {
        const { container } = render(<DayClosureButton />);
        await user.click(screen.getByRole('button'));
        const dialog = await screen.findByRole('dialog', { name: 'End & Lock Day' });
        expect(container).not.toContainElement(dialog);
        const cancel = within(dialog).getByRole('button', { name: 'Cancel' });
        const confirm = within(dialog).getByRole('button', { name: /Confirm Closure/ });
        expect(cancel.parentElement).toBe(confirm.parentElement);
        expect(cancel.parentElement).toHaveClass('gap-3');
        expect(confirm).toHaveClass('bg-red-600');
        expect(dialog.contains(document.activeElement)).toBe(true);
    });

    it('a second tap in the same place does not confirm: the red button wakes up after a moment', async () => {
        render(<DayClosureButton />);
        await user.click(screen.getByRole('button'));
        const confirm = await screen.findByRole('button', { name: /Confirm Closure/ });
        await user.click(confirm);
        expect(mockClose).not.toHaveBeenCalled();
        await confirmClosure();
        await waitFor(() => expect(mockClose).toHaveBeenCalledTimes(1));
    });
});
