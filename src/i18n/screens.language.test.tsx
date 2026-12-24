/** Textos y fechas que salían en inglés con la app en otro idioma */
import React from 'react';
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { I18nProvider, loadLocale, setCurrentLocale, type Locale } from '@/i18n';

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser: { id: 'u1', role: 'admin' } }) }));
vi.mock('@/context/MessagingContext', () => ({ useMessaging: () => ({ unreadCount: 0 }) }));
vi.mock('@/services/logistics-dept.service', () => ({}));
vi.mock('@/components/common/DesktopLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/services/admin.service', () => ({
    adminService: { getAllOrchards: vi.fn().mockResolvedValue([]), getAllUsers: vi.fn().mockResolvedValue([]) },
}));

import FleetTab from '@/components/views/logistics/FleetTab';
import RequestsTab from '@/components/views/logistics/RequestsTab';
import MessagingSidebar from '@/components/common/messaging/MessagingSidebar';
import { WeekendHolidayNotice } from '@/components/views/payroll/WeekendHolidayNotice';
import { getDateLabel } from '@/components/common/messaging/messagingHelpers';
import Admin from '@/pages/Admin';

const show = (locale: Locale, ui: React.ReactElement) => {
    setCurrentLocale(locale);
    return render(<I18nProvider>{ui}</I18nProvider>);
};

const sidebar = (n: number) => (
    <MessagingSidebar
        activeTab="chats" setActiveTab={vi.fn()} broadcasts={[]} selectedChat={null} searchQuery=""
        chatGroups={Array.from({ length: n }, (_, i) => ({ id: `c${i}`, name: `Chat ${i}`, members: ['a', 'b'], isGroup: true, lastMsg: '' }))}
        setSearchQuery={vi.fn()} unreadCounts={{}} isManager={false} onSelectChat={vi.fn()} onNewChat={vi.fn()}
        onNewBroadcast={vi.fn()} isSidebarOpen
    />
);

describe('screens in the language of the person', () => {
    beforeAll(() => Promise.all([loadLocale('es'), loadLocale('fr')]).then(() => undefined));
    beforeEach(() => vi.clearAllMocks());
    afterEach(() => setCurrentLocale('en'));

    it('logistics: search box and read-only badge', () => {
        const { unmount } = show('es', <FleetTab tractors={[]} readOnly />);
        expect(screen.getByPlaceholderText(/^Buscar/)).toBeInTheDocument();
        expect(screen.getByText('Solo lectura')).toBeInTheDocument();
        unmount();
        show('fr', <RequestsTab requests={[]} readOnly />);
        expect(screen.getByPlaceholderText(/^Rechercher/)).toBeInTheDocument();
        expect(screen.getByText('Lecture seule')).toBeInTheDocument();
    });

    it('administrator cards', async () => {
        show('es', <Admin />);
        expect(await screen.findByText('Usuarios activos')).toBeInTheDocument();
        expect(screen.getByText('Huertos')).toBeInTheDocument();
        expect(screen.queryByText('Total Users')).toBeNull();
    });

    it('one conversation is singular', () => {
        const { unmount } = show('es', sidebar(1));
        expect(screen.getByText('1 conversación')).toBeInTheDocument();
        unmount();
        show('es', sidebar(2));
        expect(screen.getByText('2 conversaciones')).toBeInTheDocument();
    });

    it('days with words', () => {
        show('fr', <WeekendHolidayNotice start="2026-12-21" end="2026-12-27" />);
        expect(document.body.textContent).toMatch(/sam\. 26 déc\./);
        setCurrentLocale('es');
        expect(getDateLabel('2026-04-14T01:00:00Z')).toMatch(/^mar/);
    });
});
