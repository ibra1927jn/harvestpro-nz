/**
 * Tests for SyncStatusMonitor — Offline/sync status indicator
 * 
 * Shows different states: offline warning, syncing, success toast, idle
 * @module components/common/SyncStatusMonitor.test
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
    buckets: [] as Array<{ synced: boolean; failed?: boolean }>,
    isOnline: true,
    wasOffline: false,
    clearWasOffline: vi.fn(),
    getPendingCount: vi.fn().mockResolvedValue(0),
    getScansOfOtherOrchard: vi.fn(),
    role: 'team_leader',
    getMaxRetryCount: vi.fn().mockResolvedValue(0),
    getLastSyncTime: vi.fn().mockResolvedValue(null),
    processQueue: vi.fn(),
    getHeldForOthers: vi.fn(),
    getDeadLetters: vi.fn().mockResolvedValue([]),
    retryDeadLetters: vi.fn(),
    userId: 'u-lead',
    signedIn: true,
}));

vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() } }));
vi.mock('@/services/config.service', () => ({
    getConfig: () => ({ SUPABASE_URL: 'x', SUPABASE_ANON_KEY: 'k' }),
}));
vi.mock('../../stores/useHarvestStore', () => ({
    useHarvestStore: (selector: (s: any) => any) => selector({ buckets: mocks.buckets, crew: [{ id: 'ana', name: 'Ana Tui' }], currentUser: { id: mocks.userId, role: mocks.role } }),
}));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: mocks.signedIn }) }));
vi.mock('../../services/offline.service', () => ({
    offlineService: { getPendingCount: mocks.getPendingCount, getScansOfOtherOrchard: mocks.getScansOfOtherOrchard },
}));
vi.mock('../../services/sync.service', () => ({
    syncService: {
        processQueue: mocks.processQueue,
        getMaxRetryCount: mocks.getMaxRetryCount,
        getLastSyncTime: mocks.getLastSyncTime,
        getDeadLetters: mocks.getDeadLetters,
        retryDeadLetters: mocks.retryDeadLetters,
        getHeldForOthers: mocks.getHeldForOthers,
    },
}));
vi.mock('../../hooks/useNetworkStatus', () => ({
    useNetworkStatus: () => ({
        isOnline: mocks.isOnline,
        wasOffline: mocks.wasOffline,
        clearWasOffline: mocks.clearWasOffline,
    }),
}));

import SyncStatusMonitor from './SyncStatusMonitor';
import { subscribeAnnouncer, resetAnnouncerForTests } from '../../services/announcer';

describe('SyncStatusMonitor', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.isOnline = true;
        mocks.wasOffline = false;
        mocks.signedIn = true;
        mocks.buckets = [];
        mocks.getPendingCount.mockResolvedValue(0);
        mocks.getDeadLetters.mockResolvedValue([]);
        mocks.getHeldForOthers.mockResolvedValue(null);
        mocks.getScansOfOtherOrchard.mockResolvedValue([]);
        mocks.role = 'team_leader';
    });

    it('moved to another orchard and role: the buckets of the previous orchard are shown, not "all synced"', async () => {
        mocks.getScansOfOtherOrchard.mockResolvedValue([{ id: 'b1', timestamp: '2026-10-13T14:00:00+13:00' }]);
        const { unmount } = render(<SyncStatusMonitor />);
        expect(await screen.findByText(/1 change could not be sent and stays on this phone/)).toBeInTheDocument();
        act(() => { screen.getByRole('button').click(); });
        expect(screen.getByText(/Bucket scan — it is from your previous orchard/)).toBeInTheDocument();
        // Se ven, pero no se vuelven a enviar: el manager de aquel huerto pudo apuntarlas a mano
        expect(screen.queryByRole('button', { name: /try again/i })).toBeNull();
        unmount();
        // El runner ya las ve en su pantalla de Logística
        mocks.role = 'runner';
        render(<SyncStatusMonitor />);
        await act(() => new Promise(resolve => setTimeout(resolve, 50)));
        expect(screen.queryByTestId('dead-letter-banner')).toBeNull();
    });

    it('shows changes that could not be sent (dead letter queue) with type and reason', async () => {
        // Antes la cola de errores no se enseñaba en ninguna pantalla
        mocks.getDeadLetters.mockResolvedValue([
            { id: 'q1', type: 'UNLINK', failureReason: 'validation: max retries exceeded', movedAt: Date.parse('2026-10-13T01:00:00Z') },
            { id: 'q2', type: 'BREAK_LOG', failureReason: 'unknown_type: BREAK_LOG', movedAt: Date.parse('2026-10-13T00:00:00Z') },
        ]);
        render(<SyncStatusMonitor />);
        expect(await screen.findByText(/2 changes could not be sent and stay on this phone/)).toBeInTheDocument();
        act(() => { screen.getByRole('button').click(); });
        expect(screen.getByText(/Team unlink — the server did not accept it/)).toBeInTheDocument();
        expect(screen.getByText(/^Change — the server did not accept it/)).toBeInTheDocument();
    });

    it('many failed attempts: says the work is still on the phone, on screen and to a screen reader', async () => {
        mocks.getMaxRetryCount.mockResolvedValue(12);
        mocks.getPendingCount.mockResolvedValue(3);
        resetAnnouncerForTests();
        const heard: string[] = [];
        const off = subscribeAnnouncer(m => heard.push(m));
        render(<SyncStatusMonitor />);
        expect(await screen.findByText('Changes not sent yet: 3. They stay on this phone')).toBeInTheDocument();
        await waitFor(() => expect(heard).toContain('Changes not sent yet: 3. They stay on this phone'));
        off();
        mocks.getMaxRetryCount.mockResolvedValue(0);
    });

    // «Sync Stale» sale cuando no hay nada por enviar: sonaba a avería
    it('nothing sent for a while: says that nothing is waiting', async () => {
        mocks.getLastSyncTime.mockResolvedValue(Date.now() - 45 * 60_000);
        render(<SyncStatusMonitor />);
        expect(await screen.findByText('No changes waiting')).toBeInTheDocument();
        expect(screen.getByText('Last synced 45m ago')).toBeInTheDocument();
        mocks.getLastSyncTime.mockResolvedValue(null);
    });

    it('a roll call queued before the day was closed and sent after says so clearly', async () => {
        mocks.getDeadLetters.mockResolvedValue([
            { id: 'q3', type: 'ATTENDANCE', failureReason: 'DAY_CLOSED: this day is closed. Only an admin can change its timesheets.', movedAt: Date.parse('2026-10-13T01:00:00Z') },
        ]);
        render(<SyncStatusMonitor />);
        expect(await screen.findByText(/1 change could not be sent/)).toBeInTheDocument();
        act(() => { screen.getByRole('button').click(); });
        expect(screen.getByText(/the day was already closed when it was sent/)).toBeInTheDocument();
    });

    // No existe pantalla para «apuntar a mano las cubetas»: la hoja de horas y nómina sí
    it('a person who could not be added: says where to put their shift and who takes their buckets', async () => {
        mocks.getDeadLetters.mockResolvedValue([
            { id: 'p1', type: 'PICKER', failureReason: 'BADGE_TAKEN: ID P001 is already used by another person (TEST was not added)', movedAt: 1, personName: 'TEST New' },
        ]);
        render(<SyncStatusMonitor />);
        fireEvent.click(await screen.findByRole('button', { name: /could not be sent/ }));
        expect(screen.getByRole('listitem')).toHaveTextContent(/add their shift in Timesheet and give the manager the day and how many buckets, for payroll/);
    });

    describe('try again (nothing else on screen could send them again)', () => {
        const madeAt = Date.parse('2026-12-17T18:30:00Z');
        const failed = (id: string, extra = {}) => ({
            id, type: 'ATTENDANCE', failureReason: 'DAY_CLOSED: this day is closed.', madeAt, movedAt: madeAt + 60_000, personId: 'ana', ...extra,
        });
        const open = async (rows: unknown[]) => {
            mocks.getDeadLetters.mockResolvedValue(rows);
            render(<SyncStatusMonitor />);
            fireEvent.click(await screen.findByRole('button', { name: /could not be sent/ }));
        };

        it('says who it was about and when, and sends that one again', async () => {
            await open([failed('a1'), failed('a2', { personId: 'gone' })]);
            const row = screen.getAllByRole('listitem')[0];
            expect(row).toHaveTextContent(/Check-in\/out — Ana Tui/);
            expect(row).toHaveTextContent('18/12/2026, 07:30');
            mocks.retryDeadLetters.mockImplementation(async () => { mocks.getDeadLetters.mockResolvedValue([failed('a2')]); return 1; });
            fireEvent.click(within(row).getByRole('button', { name: /Try again/ }));
            await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(1));
            expect(mocks.retryDeadLetters).toHaveBeenCalledWith('u-lead', ['a1']);
            expect(screen.queryByText(/Still not accepted/)).toBeNull();
        });

        it('stays on screen while it is being sent, and says so when it is refused again', async () => {
            await open([failed('a1'), failed('a2')]);
            let finish: (n: number) => void = () => {};
            mocks.retryDeadLetters.mockReturnValue(new Promise<number>(resolve => { finish = resolve; }));
            fireEvent.click(screen.getByRole('button', { name: 'Try all again (2)' }));
            for (const b of screen.getAllByRole('button', { name: /again|Retrying/ })) expect(b).toBeDisabled();
            mocks.getDeadLetters.mockResolvedValue([failed('a1', { movedAt: madeAt + 120_000, failureReason: 'PAY_WEEK_CLOSED' })]);
            await act(async () => { finish(2); });
            expect(await screen.findByText(/Still not accepted/)).toBeInTheDocument();
            expect(mocks.retryDeadLetters).toHaveBeenCalledWith('u-lead', undefined);
            expect(screen.getAllByRole('listitem')).toHaveLength(1);
            expect(screen.getByRole('button', { name: /Try again/ })).toBeEnabled();
        });

        it('what another person did cannot be sent from this account: it says whose it is', async () => {
            await open([failed('a1', { heldFor: 'Lena Lead' })]);
            // Todos: con 50 decía «50 cambios» habiendo más
            expect(mocks.getDeadLetters).toHaveBeenCalledWith(Infinity, 'u-lead');
            expect(screen.getByRole('listitem')).toHaveTextContent('Lena Lead');
            expect(screen.queryByRole('button', { name: /again/ })).toBeNull();
        });

        it('on the sign-in screen (session lost) nobody\'s name is shown and nothing can be sent', async () => {
            // El store aún recuerda a quien entró, y el aviso está por encima de todas las pantallas
            mocks.signedIn = false;
            await open([failed('a1'), failed('a2', { heldFor: 'Lena Lead' })]);
            expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('Check-in/out — the day was already closed');
            expect(screen.getByRole('list')).not.toHaveTextContent(/Ana Tui|Lena Lead/);
            expect(screen.queryByRole('button', { name: /again/ })).toBeNull();
        });
    });

    it('renders nothing when online and no pending items', () => {
        const { container } = render(<SyncStatusMonitor />);
        // Should return null when all synced and online
        expect(container.textContent).toBe('');
    });

    it('a scan rejected by the server is not shown as pending forever', async () => {
        mocks.buckets = [{ synced: true }, { synced: false, failed: true }];
        const { container } = render(<SyncStatusMonitor />);
        await act(async () => { await Promise.resolve(); });
        expect(container.textContent).not.toMatch(/pending|syncing|queued/i);
    });

    it('shows offline warning when not online', () => {
        mocks.isOnline = false;
        render(<SyncStatusMonitor />);
        expect(screen.getByText(/You are Offline/i)).toBeTruthy();
    });

    it('shows "queued" count when offline with pending items', () => {
        mocks.isOnline = false;
        mocks.buckets = [{ synced: false }, { synced: false }];
        render(<SyncStatusMonitor />);
        expect(screen.getByText(/2 queued/)).toBeTruthy();
    });

    it('shows offline warning with wifi_off icon', () => {
        mocks.isOnline = false;
        const { container } = render(<SyncStatusMonitor />);
        const icon = container.querySelector('.material-symbols-outlined');
        expect(icon?.textContent).toBe('wifi_off');
    });

    it('tells a screen reader user when the signal drops and comes back', () => {
        resetAnnouncerForTests();
        const heard: string[] = [];
        const off = subscribeAnnouncer(m => heard.push(m));
        const { rerender } = render(<SyncStatusMonitor />);
        expect(heard).toEqual([]);
        mocks.isOnline = false;
        rerender(<SyncStatusMonitor />);
        expect(heard[0]).toMatch(/^No signal\. Scans are saved on this phone/);
        mocks.isOnline = true;
        rerender(<SyncStatusMonitor />);
        off();
        expect(heard[1]).toMatch(/^Back online/);
    });

    it('speaks the connection change in the app language (French user hears French)', async () => {
        const { setCurrentLocale } = await import('@/i18n');
        const { translations } = await import('@/i18n/locales/all');
        resetAnnouncerForTests();
        setCurrentLocale('fr');
        const heard: string[] = [];
        const off = subscribeAnnouncer(m => heard.push(m));
        try {
            const { rerender } = render(<SyncStatusMonitor />);
            mocks.isOnline = false;
            rerender(<SyncStatusMonitor />);
            expect(heard[0]).toBe(translations.fr['sync.sr_offline']);
            expect(heard[0]).not.toMatch(/No signal/);
            expect(screen.getByText(translations.fr['sync.offline'])).toBeTruthy();
        } finally {
            off();
            setCurrentLocale('en');
        }
    });

    it('says whose changes are waiting on this phone instead of "syncing" for ever', async () => {
        mocks.getPendingCount.mockResolvedValue(2);
        mocks.getHeldForOthers.mockResolvedValue({ count: 2, name: 'TEST Leader' });
        render(<SyncStatusMonitor />);
        const banner = await screen.findByTestId('held-banner');
        expect(banner.textContent).toContain('Changes made by TEST Leader waiting on this phone: 2');
        expect(screen.queryByText(/syncing/i)).toBeNull();
    });
});
