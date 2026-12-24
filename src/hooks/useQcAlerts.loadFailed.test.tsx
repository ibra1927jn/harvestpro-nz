/**
 * Avisos de calidad que no se han podido leer: la campana decía «todo listo» y la
 * tarjeta del team leader «sin controles hoy», y no se volvía a pedir en 5 min.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';

const repo = vi.hoisted(() => ({ range: vi.fn() }));
const chat = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('@/repositories/qc.repository', () => ({ qcRepository: { getByOrchardAndDateRange: repo.range } }));
vi.mock('@/services/supabase', () => ({
    supabase: { auth: { getSession: vi.fn() }, from: vi.fn(), channel: vi.fn(), removeChannel: vi.fn(), getChannels: vi.fn(() => []) },
}));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser: { id: 'tl1', role: 'team_leader' } }) }));
vi.mock('@/context/MessagingContext', () => ({ useMessaging: () => chat.value }));

import { TeamQualityTodayCard } from '@/components/views/team-leader/TeamQualityTodayCard';
import NotificationPanel from '@/components/common/NotificationPanel';
import { __resetQcTodayCache } from './useQcAlerts';
import { useHarvestStore } from '@/stores/useHarvestStore';

const refreshMessages = vi.fn().mockResolvedValue(undefined);
const NO_BROADCASTS: never[] = [];
const reject = { id: 'q1', picker_id: 'p1', grade: 'reject', criteria: null, created_at: new Date().toISOString() };

beforeEach(() => {
    __resetQcTodayCache();
    localStorage.clear();
    refreshMessages.mockClear();
    chat.value = { broadcasts: NO_BROADCASTS, unreadCount: 0, acknowledgeBroadcast: vi.fn(), refreshMessages, loadFailed: { chats: false, alerts: false } };
    repo.range.mockReset().mockResolvedValue([]);
    useHarvestStore.setState({
        orchard: { id: 'o1' }, recentQcInspections: [],
        crew: [{ id: 'p1', name: 'Aroha Walker', team_leader_id: 'tl1' }] as never,
    });
});

describe('quality of my team today', () => {
    it('not read: could not load, and trying again reads it', async () => {
        repo.range.mockRejectedValueOnce(new Error('500'));
        render(<TeamQualityTodayCard />);
        expect(await screen.findByTestId('could-not-load')).toBeInTheDocument();
        expect(screen.queryByText(/No quality checks/)).toBeNull();
        expect(screen.queryByText(/0 checks/)).toBeNull();
        repo.range.mockResolvedValue([reject]);
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Retry/ })); });
        expect(await screen.findByText('Aroha Walker')).toBeInTheDocument();
        expect(screen.queryByTestId('could-not-load')).toBeNull();
    });

    it('read and empty: no quality checks', async () => {
        await act(async () => { render(<TeamQualityTodayCard />); });
        expect(screen.getByText(/No quality checks/)).toBeInTheDocument();
        expect(screen.queryByTestId('could-not-load')).toBeNull();
    });
});

describe('the bell', () => {
    it('alerts not read: does not say "all set"', async () => {
        chat.value = { ...chat.value, loadFailed: { chats: true, alerts: true } };
        await act(async () => { render(<NotificationPanel onClose={vi.fn()} />); });
        expect(screen.queryByText(/Welcome/)).toBeNull();
        expect(screen.getByTestId('could-not-load')).toBeInTheDocument();
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Retry/ })); });
        expect(refreshMessages).toHaveBeenCalled();
    });

    it('quality alerts not read: says so too', async () => {
        repo.range.mockRejectedValue(new Error('500'));
        await act(async () => { render(<NotificationPanel onClose={vi.fn()} />); });
        expect(await screen.findByTestId('could-not-load')).toBeInTheDocument();
        expect(screen.queryByText(/Welcome/)).toBeNull();
    });

    it('all read and nothing new: the welcome', async () => {
        await act(async () => { render(<NotificationPanel onClose={vi.fn()} />); });
        expect(screen.getByText(/Welcome/)).toBeInTheDocument();
        expect(screen.queryByTestId('could-not-load')).toBeNull();
    });
});
