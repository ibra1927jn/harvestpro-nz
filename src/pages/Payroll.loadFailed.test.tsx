/**
 * Pantalla de Nómina sin poder leer la semana: ni 0 $, ni «todavía no hay datos», ni
 * «semana sin cerrar». Las otras pestañas siguen.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser: { id: 'u1', full_name: 'P', role: 'payroll_admin' }, signOut: vi.fn(), isAuthenticated: true }) }));
vi.mock('@/context/MessagingContext', () => ({ useMessaging: () => ({ unreadCount: 0 }) }));
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));
vi.mock('@/components/common/NotificationPanel', () => ({ default: () => null }));
vi.mock('@/components/ui/ThemeToggle', () => ({ default: () => null }));
vi.mock('@/components/common/UnclosedShiftsAlert', () => ({ UnclosedShiftsAlert: () => null }));
vi.mock('@/components/views/payroll/ExportHistoryTab', () => ({ default: () => null }));
vi.mock('@/utils/logger', () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() } }));

const pay = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('@/hooks/usePayroll', () => ({ usePayroll: () => pay.value }));

import Payroll from './Payroll';

const reload = vi.fn();
const base = {
    canExport: true, orchardOnly: false, isLoading: false, hasLoadedOnce: true, error: null, status: 'failed', reload,
    week: { start: '2026-10-05', end: '2026-10-11', closesOn: '2026-10-12' }, goToWeek: vi.fn(), orchardId: 'o1',
    summary: { total_buckets: 0, total_hours: 0, total_piece_rate_earnings: 0, total_top_up: 0, total_earnings: 0 },
    compliance: { workers_below_minimum: 0, workers_total: 0, compliance_rate: 100 },
    pickers: [], settings: { bucket_rate: 0, min_wage_rate: 23.95 }, weekFinished: true, canManageWeek: true,
    closedInfo: null, closing: false, closeResult: null, closeWeek: vi.fn(), reopenWeek: vi.fn(),
};
beforeEach(() => { reload.mockReset(); pay.value = { ...base }; });

describe('Payroll page, week not read', () => {
    it('dashes, no "No payroll data yet" and no close button; Retry asks again', () => {
        render(<Payroll />);
        expect(screen.getAllByText('—')).toHaveLength(5);
        expect(screen.queryByText('No payroll data yet')).toBeNull();
        expect(screen.queryByTestId('pay-week-ready')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
        expect(reload).toHaveBeenCalled();
    });

    it('export and calculator: could not load, not an empty week nor $0.00 a bucket', () => {
        render(<Payroll />);
        fireEvent.click(screen.getAllByText('Export')[0]);
        expect(screen.getByTestId('could-not-load')).toBeInTheDocument();
        expect(screen.queryByText(/No hours or buckets recorded/)).toBeNull();
        fireEvent.click(screen.getAllByText('Wage Calculator')[0]);
        expect(screen.getByTestId('could-not-load')).toBeInTheDocument();
    });

    it('loading another week: no figures and no failure', () => {
        pay.value = { ...base, status: 'loading', isLoading: true };
        render(<Payroll />);
        expect(screen.getAllByText('—')).toHaveLength(5);
        expect(screen.queryByTestId('could-not-load')).toBeNull();
        expect(screen.queryByText('No payroll data yet')).toBeNull();
    });

    it('a refresh that failed keeps the figures with the saved-copy notice', () => {
        pay.value = { ...base, status: 'stale', summary: { ...base.summary, total_earnings: 700 } };
        render(<Payroll />);
        expect(screen.getByText('$700')).toBeInTheDocument();
        expect(screen.getByTestId('saved-copy')).toBeInTheDocument();
    });

    it('those figures are not exported: the file is what gets paid', () => {
        const picker = { picker_id: 'p1', picker_name: 'Ana', buckets: 10, hours_worked: 8, piece_rate_earnings: 65, minimum_required: 190, top_up_required: 125, total_earnings: 190, is_below_minimum: true };
        pay.value = { ...base, status: 'stale', pickers: [picker] };
        render(<Payroll />);
        fireEvent.click(screen.getAllByText('Export')[0]);
        expect(screen.getByTestId('could-not-load')).toBeInTheDocument();
        expect(screen.queryByText(/CSV/)).toBeNull();
        expect(screen.getAllByRole('button', { name: /Retry/ }).length).toBeGreaterThan(0);
    });
});
