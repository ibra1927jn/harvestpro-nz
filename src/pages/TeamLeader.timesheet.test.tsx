/**
 * Hojas de horas del team leader sin haber podido leer su equipo: la lista de
 * personas llegaba vacía y el editor decía «No attendance records».
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('@/services/supabase', () => ({
    supabase: { auth: { getSession: vi.fn() }, from: vi.fn(), channel: vi.fn(), removeChannel: vi.fn(), getChannels: vi.fn(() => []) },
}));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser: { id: 'u1', full_name: 'T', role: 'team_leader' } }) }));
vi.mock('@/context/MessagingContext', () => ({ useMessaging: () => ({ unreadCount: 0 }) }));
vi.mock('@/components/common/DayClosedBanner', () => ({ default: () => null }));
vi.mock('@/components/PickerDrawer', () => ({ PickerDrawer: () => null }));
vi.mock('@/components/common/ResponsiveLayout', () => ({
    default: ({ children, onTabChange }: { children: React.ReactNode; onTabChange: (id: string) => void }) => (
        <><button onClick={() => onTabChange('timesheet')}>go</button>{children}</>
    ),
}));
vi.mock('@/components/views/team-leader/HomeView', () => ({ default: () => null }));
vi.mock('@/components/views/manager/TimesheetEditor', () => ({
    default: ({ pickerIds }: { pickerIds: string[] }) => <p>editor {pickerIds.join()}</p>,
}));

import TeamLeader from './TeamLeader';
import { useHarvestStore } from '@/stores/useHarvestStore';

const open = () => { render(<TeamLeader />); fireEvent.click(screen.getByText('go')); };
beforeEach(() => useHarvestStore.setState({ orchard: { id: 'o1' }, crew: [], loadState: {} }));

describe('team leader timesheets', () => {
    it('team not read: says so, not an empty list of hours', async () => {
        useHarvestStore.setState({ loadState: { team: 'failed' } });
        open();
        expect(await screen.findByRole('alert')).toHaveTextContent('Could not load this');
        expect(screen.queryByText(/editor/)).toBeNull();
    });

    it('with the team kept on the phone the hours can be asked for', async () => {
        useHarvestStore.setState({ loadState: { team: 'failed' }, crew: [{ id: 'p1', name: 'Ana', role: 'picker', status: 'active', team_leader_id: 'u1' }] as never });
        open();
        expect(await screen.findByText('editor p1')).toBeInTheDocument();
    });

    it('a leader with no team at all still sees the editor', async () => {
        useHarvestStore.setState({ loadState: { team: 'ok' } });
        open();
        expect(await screen.findByText('editor')).toBeInTheDocument();
    });
});
