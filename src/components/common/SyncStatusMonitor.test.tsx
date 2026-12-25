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
    buckets: [] as Array<{ synced: boolean; failed?: boolean; scanned_by?: string; owner_name?: string; orchard_id?: string }>,
    isOnline: true,
    wasOffline: false,
    clearWasOffline: vi.fn(),
    getPendingCount: vi.fn().mockResolvedValue(0),
    waitingChanges: vi.fn(),
    getScansOfOtherOrchard: vi.fn(),
    role: 'team_leader',
    getLastSyncTime: vi.fn().mockResolvedValue(null),
    processQueue: vi.fn(),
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
    useHarvestStore: (selector: (s: any) => any) => selector({ buckets: mocks.buckets, crew: [{ id: 'ana', name: 'Ana Tui' }], currentUser: { id: mocks.userId, role: mocks.role, orchard_id: 'o1' } }),
}));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: mocks.signedIn }) }));
vi.mock('../../services/offline.service', () => ({
    offlineService: { getPendingCount: mocks.getPendingCount, getScansOfOtherOrchard: mocks.getScansOfOtherOrchard },
}));
vi.mock('../../services/sync.service', () => ({
    syncService: {
        processQueue: mocks.processQueue,
        getLastSyncTime: mocks.getLastSyncTime,
        getDeadLetters: mocks.getDeadLetters,
        retryDeadLetters: mocks.retryDeadLetters,
    },
}));
vi.mock('../../services/pendingWork.service', async original => ({
    ...(await original<typeof import('../../services/pendingWork.service')>()),
    waitingChanges: mocks.waitingChanges,
}));
vi.mock('../../services/sendNow', () => ({ sendEverything: vi.fn() }));
vi.mock('../../hooks/useNetworkStatus', () => ({
    useNetworkStatus: () => ({
        isOnline: mocks.isOnline,
        wasOffline: mocks.wasOffline,
        clearWasOffline: mocks.clearWasOffline,
    }),
}));

import SyncStatusMonitor from './SyncStatusMonitor';
import { subscribeAnnouncer, resetAnnouncerForTests } from '../../services/announcer';

/** Lo que contesta waitingChanges sin nada en espera */
const NOTHING = { sending: 0, fresh: 0, retries: 0, held: [] as (string | undefined)[] };
const LEADER = '11111111-1111-4111-8111-111111111111';

describe('SyncStatusMonitor', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.isOnline = true;
        mocks.wasOffline = false;
        mocks.signedIn = true;
        mocks.buckets = [];
        mocks.getPendingCount.mockResolvedValue(0);
        mocks.waitingChanges.mockResolvedValue(NOTHING);
        mocks.getDeadLetters.mockResolvedValue([]);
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
        mocks.waitingChanges.mockResolvedValue({ ...NOTHING, sending: 3, retries: 12 });
        resetAnnouncerForTests();
        const heard: string[] = [];
        const off = subscribeAnnouncer(m => heard.push(m));
        render(<SyncStatusMonitor />);
        expect(await screen.findByText('Changes not sent yet: 3. They stay on this phone')).toBeInTheDocument();
        await waitFor(() => expect(heard).toContain('Changes not sent yet: 3. They stay on this phone'));
        off();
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

    // El servidor apuntó esas cubetas a quien tiene el ID: el manager las pasa, y nómina no las paga otra vez a mano
    it('a person who could not be added: says where to put their shift and who takes their buckets', async () => {
        mocks.getDeadLetters.mockResolvedValue([
            { id: 'p1', type: 'PICKER', failureReason: 'BADGE_TAKEN: ID P001 is already used by another person (TEST was not added)', movedAt: 1, personName: 'TEST New' },
        ]);
        render(<SyncStatusMonitor />);
        fireEvent.click(await screen.findByRole('button', { name: /could not be sent/ }));
        expect(screen.getByRole('listitem')).toHaveTextContent(/add their shift in Timesheet\. Buckets.*went to the other person: tell the manager.*Fix buckets/);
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
        expect(container.textContent).not.toMatch(/pending|sending|syncing|queued/i);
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

    // Solo contaba cubetas: quien ficha, inspecciona o mueve bins sin señal no veía nada pendiente
    describe('check-ins, inspections and bins waiting to be sent', () => {
        beforeEach(() => mocks.waitingChanges.mockResolvedValue({ ...NOTHING, sending: 2 }));

        it('are counted without signal', async () => {
            mocks.isOnline = false;
            render(<SyncStatusMonitor />);
            expect(await screen.findByText('2 queued')).toBeInTheDocument();
        });

        it('are shown while they are being sent, together with the buckets', async () => {
            mocks.getPendingCount.mockResolvedValue(3);
            render(<SyncStatusMonitor />);
            expect(await screen.findByText(/Sending \(5\)/)).toBeInTheDocument();
        });

        it('the phone says so when they keep failing', async () => {
            mocks.waitingChanges.mockResolvedValue({ ...NOTHING, sending: 2, retries: 12 });
            render(<SyncStatusMonitor />);
            expect(await screen.findByText('Sync Error')).toBeInTheDocument();
        });

        it('one that is taking long to go out shows up although nothing else changes on the phone', async () => {
            vi.useFakeTimers();
            try {
                mocks.waitingChanges.mockResolvedValue({ ...NOTHING, fresh: 1 });
                render(<SyncStatusMonitor />);
                await act(() => vi.advanceTimersByTimeAsync(1_000));
                expect(screen.queryByText(/sending|syncing/i)).toBeNull();
                mocks.waitingChanges.mockResolvedValue({ ...NOTHING, sending: 1 });
                await act(() => vi.advanceTimersByTimeAsync(10_000));
                expect(screen.getByText(/Sending \(1\)/)).toBeInTheDocument();
            } finally {
                vi.useRealTimers();
            }
        });
    });

    describe('on the sign-in screen', () => {
        beforeEach(() => {
            mocks.signedIn = false;
            mocks.getPendingCount.mockResolvedValue(1);
        });

        it('it does not say that it is sending: nothing goes out until somebody signs in', async () => {
            render(<SyncStatusMonitor />);
            expect(await screen.findByText('Not sent yet: 1. It stays on this phone and is sent after signing in.')).toBeInTheDocument();
            expect(screen.queryByText(/sending|syncing/i)).toBeNull();
            expect(screen.queryByRole('button')).toBeNull();
        });

        it('the screen reader does not hear of a sync error that the screen does not show', async () => {
            resetAnnouncerForTests();
            const heard: string[] = [];
            const off = subscribeAnnouncer(m => heard.push(m));
            mocks.waitingChanges.mockResolvedValue({ ...NOTHING, sending: 1, retries: 12 });
            render(<SyncStatusMonitor />);
            expect(await screen.findByText(/Not sent yet: 2/)).toBeInTheDocument();
            off();
            expect(heard).toEqual([]);
        });

        it('no «Sync Now» that cannot do anything, however old the last sync is', async () => {
            mocks.getPendingCount.mockResolvedValue(0);
            mocks.getLastSyncTime.mockResolvedValue(Date.now() - 3 * 3_600_000);
            const { container } = render(<SyncStatusMonitor />);
            await waitFor(() => expect(mocks.getLastSyncTime).toHaveBeenCalled());
            await act(() => new Promise(resolve => setTimeout(resolve, 50)));
            expect(container).toBeEmptyDOMElement();
        });
    });

    describe('what another person left on this phone', () => {
        const bucketOfLeader = { synced: false, scanned_by: LEADER, owner_name: 'TEST Leader', orchard_id: 'o1' };

        it('says whose it is instead of "syncing" for ever', async () => {
            mocks.waitingChanges.mockResolvedValue({ ...NOTHING, held: ['TEST Leader', 'TEST Leader'] });
            render(<SyncStatusMonitor />);
            const banner = await screen.findByTestId('held-banner');
            expect(banner.textContent).toContain('Changes made by TEST Leader waiting on this phone: 2');
            expect(screen.queryByText(/sending|syncing/i)).toBeNull();
        });

        it('counts the buckets too, if this account cannot send them', async () => {
            // Control de calidad no escanea: el servidor no se las acepta
            mocks.role = 'qc_inspector';
            mocks.buckets = [bucketOfLeader];
            mocks.getPendingCount.mockResolvedValue(1);
            mocks.waitingChanges.mockResolvedValue({ ...NOTHING, held: ['TEST Leader'] });
            render(<SyncStatusMonitor />);
            await waitFor(() => expect(screen.getByTestId('held-banner').textContent).toContain('Changes made by TEST Leader waiting on this phone: 2'));
        });

        it('buckets that this account can send are just being sent', async () => {
            mocks.buckets = [bucketOfLeader];
            mocks.getPendingCount.mockResolvedValue(1);
            render(<SyncStatusMonitor />);
            expect(await screen.findByText(/Sending \(1\)/)).toBeInTheDocument();
        });

        it('several people, or a message without a name: says so without inventing one', async () => {
            mocks.waitingChanges.mockResolvedValue({ ...NOTHING, held: ['TEST Leader', undefined] });
            render(<SyncStatusMonitor />);
            const banner = await screen.findByTestId('held-banner');
            expect(banner.textContent).toContain('Not sent yet: 2. Other people made them on this phone');
            expect(banner.textContent).not.toContain('TEST Leader');
        });

        it('does not hide what the person in use has waiting', async () => {
            mocks.waitingChanges.mockResolvedValue({ ...NOTHING, sending: 1, held: ['TEST Leader'] });
            render(<SyncStatusMonitor />);
            expect(await screen.findByText(/Sending \(1\)/)).toBeInTheDocument();
        });

        it('is said even if the last sync is old', async () => {
            mocks.getLastSyncTime.mockResolvedValue(Date.now() - 3 * 3_600_000);
            mocks.waitingChanges.mockResolvedValue({ ...NOTHING, held: ['TEST Leader'] });
            render(<SyncStatusMonitor />);
            expect(await screen.findByTestId('held-banner')).toBeInTheDocument();
            await act(() => new Promise(resolve => setTimeout(resolve, 50)));
            expect(screen.queryByText('No changes waiting')).toBeNull();
        });

        it('starting to wait for its owner is not «all synced»', async () => {
            mocks.buckets = [bucketOfLeader];
            const { rerender } = render(<SyncStatusMonitor />);
            expect(await screen.findByText(/Sending \(1\)/)).toBeInTheDocument();
            mocks.role = 'qc_inspector';
            rerender(<SyncStatusMonitor />);
            expect(screen.getByTestId('held-banner')).toBeInTheDocument();
            expect(screen.queryByText('All Synced')).toBeNull();
        });
    });

    it('a bucket scanned while «all synced» is on screen: it is not all synced any more', async () => {
        mocks.buckets = [{ synced: false, orchard_id: 'o1' }];
        const { rerender } = render(<SyncStatusMonitor />);
        mocks.buckets = [{ synced: true, orchard_id: 'o1' }];
        rerender(<SyncStatusMonitor />);
        expect(screen.getByText('All Synced')).toBeInTheDocument();
        mocks.buckets = [{ synced: true, orchard_id: 'o1' }, { synced: false, orchard_id: 'o1' }];
        rerender(<SyncStatusMonitor />);
        expect(screen.queryByText('All Synced')).toBeNull();
        expect(screen.getByText(/Sending \(1\)/)).toBeInTheDocument();
    });
});
