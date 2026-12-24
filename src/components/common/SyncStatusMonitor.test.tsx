/**
 * Tests for SyncStatusMonitor — Offline/sync status indicator
 * 
 * Shows different states: offline warning, syncing, success toast, idle
 * @module components/common/SyncStatusMonitor.test
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';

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
}));

vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() } }));
vi.mock('@/services/config.service', () => ({
    getConfig: () => ({ SUPABASE_URL: 'x', SUPABASE_ANON_KEY: 'k' }),
}));
vi.mock('../../stores/useHarvestStore', () => ({
    useHarvestStore: (selector: (s: any) => any) => selector({ buckets: mocks.buckets, currentUser: { id: 'u1', role: mocks.role } }),
}));
vi.mock('../../services/offline.service', () => ({
    offlineService: { getPendingCount: mocks.getPendingCount, getScansOfOtherOrchard: mocks.getScansOfOtherOrchard },
}));
vi.mock('../../services/sync.service', () => ({
    syncService: {
        processQueue: mocks.processQueue,
        getMaxRetryCount: mocks.getMaxRetryCount,
        getLastSyncTime: mocks.getLastSyncTime,
        getDeadLetters: mocks.getDeadLetters,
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
        expect(await screen.findByText(/1 change could not be sent — kept on this device/)).toBeInTheDocument();
        act(() => { screen.getByRole('button').click(); });
        expect(screen.getByText(/Bucket scan — it was recorded for your previous orchard/)).toBeInTheDocument();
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
        expect(await screen.findByText(/2 changes could not be sent — kept on this device/)).toBeInTheDocument();
        act(() => { screen.getByRole('button').click(); });
        expect(screen.getByText(/Team unlink — validation: max retries exceeded/)).toBeInTheDocument();
        expect(screen.getByText(/BREAK_LOG — unknown_type: BREAK_LOG/)).toBeInTheDocument();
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
        expect(banner.textContent).toContain('2 change(s) made by TEST Leader');
        expect(screen.queryByText(/syncing/i)).toBeNull();
    });
});
