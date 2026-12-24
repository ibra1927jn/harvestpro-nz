/** Un texto que manda a una pantalla la nombra como sale en el menú de quien lo lee: había textos que mandaban a una que no existe */
import React from 'react';
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { I18nProvider, loadLocale, setCurrentLocale, translate, type Locale } from '@/i18n';

vi.mock('@/services/supabase', () => ({
    supabase: { auth: { getSession: vi.fn() }, from: vi.fn(), channel: vi.fn(), removeChannel: vi.fn(), getChannels: vi.fn(() => []) },
}));
vi.mock('@/context/AuthContext', () => ({
    useAuth: () => ({ appUser: { id: 'tl1', full_name: 'Maria Garcia', role: 'team_leader', orchard_id: 'o1' } }),
}));
vi.mock('@/context/MessagingContext', () => ({ useMessaging: () => ({ broadcasts: [], unreadCount: 0 }) }));
vi.mock('@/components/views/team-leader/TeamQualityTodayCard', () => ({ TeamQualityTodayCard: () => null }));
vi.mock('@/repositories/attendance.repository', () => ({
    attendanceRepository: {
        getUnclosedPastShifts: vi.fn().mockResolvedValue([
            { id: 'a', pickerId: 'p1', pickerName: 'Ana', orchardName: 'A', date: '2026-10-10', checkIn: '2026-10-09T18:00:00Z' },
        ]),
    },
}));

import HomeView from '@/components/views/team-leader/HomeView';
import { UnclosedShiftsAlert } from '@/components/common/UnclosedShiftsAlert';
import { useHarvestStore } from '@/stores/useHarvestStore';

/** Lo que dice el aviso de turnos sin salida al abrirlo */
const openedAlert = async (locale: Locale, ui: React.ReactElement) => {
    setCurrentLocale(locale);
    render(<I18nProvider>{ui}</I18nProvider>);
    const box = await screen.findByTestId('unclosed-shifts-alert');
    fireEvent.click(within(box).getByRole('button'));
    return box;
};

describe.each(['en', 'es', 'fr'] as const)('shifts with no check-out, in %s', locale => {
    beforeAll(() => loadLocale(locale));
    afterEach(() => setCurrentLocale('en'));

    it('the team leader is sent to the tab where a past day can be corrected', async () => {
        useHarvestStore.setState({ crew: [{ id: 'p1', name: 'Ana', role: 'picker', status: 'active', team_leader_id: 'tl1', picker_id: 'P-1' }], loadState: { team: 'ready' } } as never);
        expect(await openedAlert(locale, <HomeView />)).toHaveTextContent(translate('nav.timesheet'));
    });

    it('the manager is sent to theirs', async () => {
        expect(await openedAlert(locale, <UnclosedShiftsAlert orchardId="o1" onOpenDay={vi.fn()} />)).toHaveTextContent(translate('nav.timesheets'));
    });
});
