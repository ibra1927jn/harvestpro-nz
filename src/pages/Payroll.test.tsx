/**
 * Payroll Page Tests
 *
 * Verifies: renders DesktopLayout with payroll nav, loading state, summary cards, compliance banner
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

// ── Mocks ────────────────────────────────────────────
vi.mock('@/context/AuthContext', () => ({
    useAuth: () => ({
        appUser: { id: 'u1', full_name: 'Payroll Admin', role: 'payroll_admin' },
        signOut: vi.fn(),
        isAuthenticated: true,
    }),
}));

vi.mock('@/context/MessagingContext', () => ({
    useMessaging: () => ({ unreadCount: 0 }),
}));

vi.mock('react-router-dom', () => ({
    useNavigate: () => vi.fn(),
}));

vi.mock('@/services/offline.service', () => ({
    offlineService: { getPendingCount: vi.fn().mockResolvedValue(0) },
}));

// Rol de quien abre la pantalla: nómina (empresa, exporta) o manager (su huerto)
const scope = vi.hoisted(() => ({ canExport: true, orchardOnly: false, closedInfo: null as { closed_at: string; closed_by: string } | null }));
const people = vi.hoisted(() => ({ list: [] as unknown[] }));

vi.mock('@/components/views/payroll/PayWeekChanges', () => ({
    PayWeekChanges: ({ weekStart }: { weekStart: string }) => <div data-testid="pay-week-changes">{weekStart}</div>,
}));

vi.mock('@/hooks/usePayroll', () => ({
    usePayroll: () => ({
        ...scope,
        isLoading: false,
        hasLoadedOnce: true,
        error: null,
        week: { start: '2026-10-05', end: '2026-10-11', closesOn: '2026-10-12' },
        goToWeek: vi.fn(),
        orchardId: 'orch-1',
        summary: {
            total_buckets: 1500,
            total_hours: 320.5,
            total_piece_rate_earnings: 5250,
            total_top_up: 420,
            total_earnings: 5670,
        },
        compliance: {
            workers_below_minimum: 2,
            workers_total: 15,
            compliance_rate: 86.7,
        },
        pickers: people.list,
        settings: { bucket_rate: 3.5, min_wage_rate: 23.95 },
    }),
}));

vi.mock('@/components/views/payroll/PayrollTabs', () => ({
    SummaryCard: ({ label, value }: { label: string; value: string }) => (
        <div data-testid={`summary-${label}`}>{label}: {value}</div>
    ),
    PayrollDashboard: () => <div data-testid="payroll-dashboard">Dashboard</div>,
    TimesheetsTab: () => <div>Timesheets</div>,
    WageCalculatorTab: () => <div>Calculator</div>,
    ExportTab: () => <div>Export</div>,
}));

vi.mock('@/components/views/payroll/ExportHistoryTab', () => ({
    default: () => <div>Export History</div>,
}));

vi.mock('@/components/ui/LoadingSkeleton', () => ({
    default: () => <div data-testid="loading-skeleton">Loading...</div>,
}));

vi.mock('@/components/ui/ComponentErrorBoundary', () => ({
    default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('@/components/common/NotificationPanel', () => ({
    default: () => <div>Notifications</div>,
}));

vi.mock('@/components/ui/ThemeToggle', () => ({
    default: () => <div>Theme</div>,
}));

import Payroll from './Payroll';

describe('Payroll Page', () => {
    it('renders without crashing', () => {
        const { container } = render(<Payroll />);
        expect(container).toBeTruthy();
    });

    it('renders the Payroll Admin title', () => {
        render(<Payroll />);
        expect(screen.getAllByText('Payroll Admin').length).toBeGreaterThan(0);
    });

    it('renders summary cards with data', () => {
        render(<Payroll />);
        expect(screen.getByText(/Total Buckets/)).toBeTruthy();
        expect(screen.getByText(/Total Hours/)).toBeTruthy();
        expect(screen.getByText(/Piece Rate/)).toBeTruthy();
        expect(screen.getByText(/Total Payroll/)).toBeTruthy();
    });

    it('shows Wage Shield compliance banner when workers below minimum', () => {
        render(<Payroll />);
        expect(screen.getByText(/Wage Shield Active/)).toBeTruthy();
        expect(screen.getByText(/2 of 15 workers/)).toBeTruthy();
    });

    // flex-9: con 420 $ de «complemento», 300 eran el jornal de la team leader
    it('the wages of who is paid by the hour have their own card, apart from the top-up', () => {
        const day = { date: '2026-10-05', hours: 10, pieceEarnings: 0, topUp: 300, isPublicHoliday: false };
        people.list = [{ picker_id: 'tl', hourly: true, top_up_required: 300, days: [day] }, { picker_id: 'p1', top_up_required: 120, days: [] }];
        render(<Payroll />);
        expect(screen.getByTestId('summary-Top-Up Required')).toHaveTextContent('$120');
        expect(screen.getByTestId('summary-Paid hourly')).toHaveTextContent('$300');
        people.list = [];
    });

    it('without anybody paid by the hour there is no such card', () => {
        render(<Payroll />);
        expect(screen.getByTestId('summary-Top-Up Required')).toHaveTextContent('$420');
        expect(screen.queryByTestId('summary-Paid hourly')).toBeNull();
    });

    it('renders navigation items', () => {
        render(<Payroll />);
        expect(screen.getAllByText('Dashboard').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Timesheets').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Wage Calculator').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Export').length).toBeGreaterThan(0);
    });

    it('shows payroll dashboard as default', () => {
        render(<Payroll />);
        expect(screen.getByTestId('payroll-dashboard')).toBeTruthy();
    });

    it('on a phone the totals and notices are only on the first tab: the others open on what was tapped', () => {
        render(<Payroll />);
        const cards = screen.getByTestId('summary-Total Payroll').parentElement!;
        const shield = screen.getByText(/Wage Shield Active/).closest('.rounded-2xl')!;
        expect(cards).toHaveClass('grid');
        expect(shield).toHaveClass('flex');
        fireEvent.click(screen.getAllByText('Timesheets')[0]);
        expect(cards).toHaveClass('hidden', 'md:grid');
        expect(shield).toHaveClass('hidden', 'md:flex');
    });

    it('payroll: company view, no orchard notice', () => {
        render(<Payroll />);
        expect(screen.queryByTestId('payroll-orchard-scope')).toBeNull();
    });

    it('a closed week shows what changed since it was closed before; not to a manager, who cannot read it', () => {
        const closed = { closed_at: '2026-10-12T01:00:00Z', closed_by: 'u1' };
        const page = render(<Payroll />);
        expect(screen.queryByTestId('pay-week-changes')).toBeNull();
        page.unmount();
        scope.closedInfo = closed;
        const again = render(<Payroll />);
        expect(screen.getByTestId('pay-week-changes')).toHaveTextContent('2026-10-05');
        again.unmount();
        scope.orchardOnly = true;
        render(<Payroll />);
        expect(screen.queryByTestId('pay-week-changes')).toBeNull();
        Object.assign(scope, { orchardOnly: false, closedInfo: null });
    });

    describe('manager (own orchard only, decisión del dueño 27-10)', () => {
        beforeEach(() => { scope.canExport = false; scope.orchardOnly = true; });
        afterEach(() => { scope.canExport = true; scope.orchardOnly = false; });

        it('says it is only this orchard\'s share and has no Export / History tabs', () => {
            render(<Payroll />);
            expect(screen.getByTestId('payroll-orchard-scope').textContent).toMatch(/Only this orchard's share/);
            expect(screen.getAllByText('Timesheets').length).toBeGreaterThan(0);
            expect(screen.queryByText('Export')).toBeNull();
            expect(screen.queryByText('History')).toBeNull();
        });
    });
});
