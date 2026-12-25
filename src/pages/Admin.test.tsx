/**
 * Admin Page Tests
 *
 * Verifies: renders DesktopLayout with admin nav, loading state, content rendering
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

// ── Mocks ────────────────────────────────────────────
vi.mock('@/services/admin.service', () => ({
    adminService: {
        getAllOrchards: vi.fn().mockResolvedValue([]),
        getAllUsers: vi.fn().mockResolvedValue([]),
    },
    OrchardOverview: {},
    UserRecord: {},
}));

vi.mock('@/context/AuthContext', () => ({
    useAuth: () => ({
        appUser: { id: 'u1', full_name: 'Admin User', role: 'admin' },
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

vi.mock('@/components/ui/LoadingSkeleton', () => ({
    default: () => <div data-testid="loading-skeleton">Loading...</div>,
}));

vi.mock('@/components/common/SetupWizard', () => ({
    default: () => <div>Setup Wizard</div>,
}));

vi.mock('@/components/ui/ComponentErrorBoundary', () => ({
    default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('@/components/ui/EmptyState', () => ({
    default: ({ title }: { title: string }) => <div>{title}</div>,
}));

vi.mock('@/components/AuditLogViewer', () => ({
    AuditLogViewer: () => <div>Audit Log</div>,
}));

vi.mock('@/components/views/bucket-fix/BucketFixView', () => ({
    default: ({ orchardId }: { orchardId: string }) => <div>Buckets of {orchardId}</div>,
}));

vi.mock('@/components/common/NotificationPanel', () => ({
    default: () => <div>Notifications</div>,
}));

vi.mock('./admin/AdminTimesheetsTab', () => ({
    default: ({ orchardId }: { orchardId?: string }) => <div>Hours of {orchardId}</div>,
}));

vi.mock('@/components/ui/ThemeToggle', () => ({
    default: () => <div>Theme</div>,
}));

import Admin from './Admin';
import { adminService } from '@/services/admin.service';

describe('Admin Page', () => {
    it('shows loading skeleton initially', () => {
        render(<Admin />);
        expect(screen.getAllByTestId('loading-skeleton').length).toBeGreaterThan(0);
    });

    it('renders the HarvestPro Admin title after load', async () => {
        render(<Admin />);
        const title = await screen.findAllByText('HarvestPro Admin');
        expect(title.length).toBeGreaterThan(0);
    });

    it('renders navigation items after load', async () => {
        render(<Admin />);
        const orchards = await screen.findAllByText('Orchards');
        expect(orchards.length).toBeGreaterThan(0);
        expect(screen.getAllByText('Users').length).toBeGreaterThan(0);
    });

    it('shows real figures per orchard and no compliance percentage', async () => {
        vi.mocked(adminService.getAllOrchards).mockResolvedValueOnce([
            { id: 'o1', name: 'North Block', total_rows: 40, checked_in_today: 37, buckets_today: 1240 },
        ]);
        const { container } = render(<Admin />);
        expect((await screen.findByTestId('checked-in-o1')).textContent).toContain('37');
        expect(screen.getByTestId('buckets-o1').textContent).toContain('1,240');
        expect(container.querySelector('main')?.textContent ?? container.textContent).not.toMatch(/%/);
    });

    it('a failed read says so with retry, not «no orchards»', async () => {
        vi.mocked(adminService.getAllOrchards).mockRejectedValueOnce(new Error('500'));
        vi.mocked(adminService.getAllUsers).mockRejectedValueOnce(new Error('500'));
        render(<Admin />);
        expect((await screen.findByRole('alert')).textContent).toMatch(/Could not be read/);
        expect(screen.queryByText('No orchards found')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        expect(await screen.findByText('No orchards found')).toBeTruthy();
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('corrects the buckets of the orchard it chooses', async () => {
        const orchard = (id: string, name: string) => ({ id, name, total_rows: 40, checked_in_today: 0, buckets_today: 0 });
        vi.mocked(adminService.getAllOrchards).mockResolvedValueOnce([orchard('o1', 'North'), orchard('o2', 'South')]);
        render(<Admin />);
        fireEvent.click((await screen.findAllByRole('button', { name: /Fix buckets/ }))[0]);
        expect(await screen.findByText('Buckets of o1')).toBeTruthy();
        fireEvent.change(screen.getByLabelText('Orchard'), { target: { value: 'o2' } });
        expect(await screen.findByText('Buckets of o2')).toBeTruthy();
    });

    it('has the hours of every orchard: an admin only opens this page', async () => {
        vi.mocked(adminService.getAllOrchards).mockResolvedValueOnce([
            { id: 'o1', name: 'North Block', total_rows: 40, checked_in_today: 37, buckets_today: 1240 },
        ]);
        render(<Admin />);
        fireEvent.click((await screen.findAllByRole('button', { name: /^Timesheets/ }))[0]);
        expect(await screen.findByText('Hours of o1')).toBeTruthy();
    });

    // «Corregir cubetas» del huerto Sur mandaba a reabrir su día, y las horas se abrían en el Norte
    it('goes from the buckets to the hours, and back, without changing orchard', async () => {
        const orchard = (id: string, name: string) => ({ id, name, total_rows: 40, checked_in_today: 0, buckets_today: 0 });
        vi.mocked(adminService.getAllOrchards).mockResolvedValueOnce([orchard('o1', 'North'), orchard('o2', 'South')]);
        const open = async (tab: RegExp) => fireEvent.click((await screen.findAllByRole('button', { name: tab }))[0]);
        render(<Admin />);
        await open(/^Fix buckets/);
        fireEvent.change(await screen.findByLabelText('Orchard'), { target: { value: 'o2' } });
        await open(/^Timesheets/);
        expect(await screen.findByText('Hours of o2')).toBeTruthy();
        fireEvent.change(screen.getByLabelText('Orchard'), { target: { value: 'o1' } });
        expect(await screen.findByText('Hours of o1')).toBeTruthy();
        await open(/^Fix buckets/);
        expect(await screen.findByText('Buckets of o1')).toBeTruthy();
    });
});
