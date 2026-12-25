/**
 * HHRR Page Tests
 *
 * Verifies: renders DesktopLayout with HR nav, loading state, summary cards after load
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

// ── Mocks ────────────────────────────────────────────
vi.mock('@/context/AuthContext', () => ({
    useAuth: () => ({
        appUser: { id: 'u1', full_name: 'HR Admin', role: 'hr_admin' },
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

vi.mock('@/services/hhrr.service', () => ({
    loadHRDashboard: vi.fn().mockResolvedValue({
        summary: {
            activeWorkers: 42,
            pendingContracts: 3,
            payrollThisWeek: 15000,
            complianceAlerts: 1,
        },
        employees: [{ id: 'e1', name: 'Worker A', role: 'picker', status: 'active' }],
        payroll: [],
        alerts: [],
    }),
    correctEmployee: vi.fn(),
}));

vi.mock('@/components/views/hhrr/EmployeesTab', () => {
    const EmployeesTab = ({ employees, onUpdateEmployee }: { employees: Employee[]; onUpdateEmployee: (e: Employee, c: Partial<Employee>) => Promise<string | null> }) => {
        const [said, setSaid] = React.useState<string | null>('');
        return (
            <div data-testid="employees-tab">Employees Tab
                <button onClick={async () => setSaid(await onUpdateEmployee(employees[0], { full_name: 'Ana Tui', code: 'P9' }))}>correct</button>
                <output>{said ?? 'saved'}</output>
            </div>
        );
    };
    return { default: EmployeesTab };
});
vi.mock('@/components/views/hhrr/ContractsTab', () => ({
    default: () => <div>Contracts Tab</div>,
}));
vi.mock('@/components/views/hhrr/PayrollTab', () => ({
    default: () => <div>Payroll Tab</div>,
}));
vi.mock('@/components/views/hhrr/DocumentsTab', () => ({
    default: () => <div>Documents Tab</div>,
}));
vi.mock('@/components/views/hhrr/CalendarTab', () => ({
    default: () => <div>Calendar Tab</div>,
}));
vi.mock('@/components/views/hhrr/SeasonalPlanningTab', () => ({
    default: () => <div>Planning Tab</div>,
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

import HHRR from './HHRR';
import { correctEmployee, loadHRDashboard, type Employee } from '@/services/hhrr.service';
import { useHarvestStore } from '@/stores/useHarvestStore';
import type { Picker } from '@/types';

describe('HHRR Page', () => {
    it('shows loading skeleton initially', () => {
        render(<HHRR />);
        expect(screen.getAllByTestId('loading-skeleton').length).toBeGreaterThan(0);
    });

    it('renders the Human Resources title after load', async () => {
        render(<HHRR />);
        const title = await screen.findAllByText('Human Resources');
        expect(title.length).toBeGreaterThan(0);
    });

    it('shows summary cards with data after load', async () => {
        render(<HHRR />);
        // Wait for data to load
        const activeWorkers = await screen.findByText('42');
        expect(activeWorkers).toBeTruthy();
        expect(screen.getByText('Active Workers')).toBeTruthy();
        expect(screen.getByText('3')).toBeTruthy(); // Pending contracts
    });

    it('renders navigation items', async () => {
        render(<HHRR />);
        const employees = await screen.findAllByText('Employees');
        expect(employees.length).toBeGreaterThan(0);
        expect(screen.getAllByText('Contracts').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Payroll').length).toBeGreaterThan(0);
    });

    // Sin red salía «0 personas» y «sin visados por caducar» como si fuera verdad
    it('if the data could not be read it says so instead of showing zeros, and retries', async () => {
        vi.mocked(loadHRDashboard).mockRejectedValueOnce(new Error('Failed to fetch'));
        render(<HHRR />);
        expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the HR data. Check the connection and try again.');
        expect(screen.queryByText('Active Workers')).toBeNull();
        expect(screen.queryByTestId('employees-tab')).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        expect(await screen.findByText('42')).toBeInTheDocument();
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('only a part could not be read: that figure is «—», the rest stays, and it can be read again', async () => {
        vi.mocked(loadHRDashboard).mockResolvedValueOnce({
            summary: { activeWorkers: 42, pendingContracts: null, payrollThisWeek: null, complianceAlerts: null },
            employees: [], payroll: null, alerts: [], incomplete: true,
        });
        render(<HHRR />);
        expect(await screen.findByText('42')).toBeInTheDocument();
        expect(screen.getAllByText('—')).toHaveLength(3);
        expect(screen.getByTestId('hr-incomplete')).toBeInTheDocument();
        fireEvent.click(screen.getAllByText('Payroll')[0]);
        expect(await screen.findByTestId('could-not-load')).toBeInTheDocument();
        fireEvent.click(screen.getAllByRole('button', { name: /Retry/ })[0]);
        expect(await screen.findByText('3')).toBeInTheDocument();
        expect(screen.queryByTestId('hr-incomplete')).toBeNull();
    });

    it('on a phone the totals are only on the first tab: the others open on what was tapped', async () => {
        render(<HHRR />);
        expect(await screen.findByTestId('hr-totals')).toHaveClass('grid');
        fireEvent.click(screen.getAllByText('Contracts')[0]);
        expect(screen.getByTestId('hr-totals')).toHaveClass('hidden', 'md:grid');
    });

    it('shows employees tab as default', async () => {
        render(<HHRR />);
        const employeesTab = await screen.findByTestId('employees-tab');
        expect(employeesTab).toBeTruthy();
    });

    // Medido en Chromium a 360x740: con el transform que deja la animación, el aviso «lo cambió otra
    // persona» de Contratos salía a -264 px (encima de la lista ya desplazada) y nadie lo veía
    it('the tab does not keep the transform of its animation: a fixed notice stays on the screen', async () => {
        render(<HHRR />);
        const tab = (await screen.findByTestId('employees-tab')).closest<HTMLElement>('.animate-fade-in');
        expect(tab?.style.animationFillMode).toBe('backwards');
    });

    it('a corrected name or ID is saved and the list read again; an ID somebody just took is said', async () => {
        useHarvestStore.setState({ crew: [{ id: 'e1', name: 'Ana Tiu', picker_id: 'P1' } as Picker] });
        render(<HHRR />);
        fireEvent.click(await screen.findByRole('button', { name: 'correct' }));
        expect(await screen.findByText('saved')).toBeInTheDocument();
        expect(correctEmployee).toHaveBeenCalledWith('e1', { full_name: 'Ana Tui', code: 'P9' });
        // El alta mira los ID en esta lista: decía que el que se acababa de liberar seguía cogido
        expect(useHarvestStore.getState().crew[0]).toMatchObject({ name: 'Ana Tui', picker_id: 'P9' });
        const reads = vi.mocked(loadHRDashboard).mock.calls.length;

        vi.mocked(correctEmployee).mockRejectedValueOnce({ code: '23505', message: 'duplicate key value violates unique constraint "pickers_picker_id_key"' });
        fireEvent.click(screen.getByRole('button', { name: 'correct' }));
        expect(await screen.findByText('P9: It already exists.')).toBeInTheDocument();
        expect(vi.mocked(loadHRDashboard).mock.calls.length).toBe(reads);
    });
});
