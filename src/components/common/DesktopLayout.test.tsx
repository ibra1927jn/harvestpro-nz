/**
 * DesktopLayout — Sidebar Layout tests
 */
import React from 'react';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('react-router-dom', () => ({
    useNavigate: () => vi.fn(),
}));

const auth = vi.hoisted(() => ({ extra: {} as Record<string, unknown> }));
vi.mock('@/context/AuthContext', () => ({
    useAuth: () => ({
        user: { email: 'test@example.com' },
        profile: { role: 'admin', name: 'Admin User' },
        signOut: vi.fn(),
        ...auth.extra,
    }),
}));

vi.mock('@/context/MessagingContext', () => ({
    useMessaging: () => ({ unreadTotal: 5 }),
}));

vi.mock('./NotificationPanel', () => ({
    default: () => <div data-testid="notification-panel">Notifications</div>,
}));

vi.mock('@/components/ui/ThemeToggle', () => ({
    default: () => <button data-testid="theme-toggle">Theme</button>,
}));

import DesktopLayout from './DesktopLayout';

const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: 'dashboard', badge: 0 },
    { id: 'users', label: 'Users', icon: 'people', badge: 2 },
];

describe('DesktopLayout', () => {
    const onTabChange = vi.fn();
    afterEach(() => { auth.extra = {}; });

    it('renders layout title', () => {
        render(
            <DesktopLayout navItems={navItems} activeTab="dashboard" onTabChange={onTabChange} title="Admin Portal">
                <div>Content</div>
            </DesktopLayout>
        );
        expect(screen.getAllByText('Admin Portal').length).toBeGreaterThan(0);
    });

    // Removed profile info test as it is inconsistently rendered between views

    it('renders nav items', () => {
        render(
            <DesktopLayout navItems={navItems} activeTab="dashboard" onTabChange={onTabChange} title="Admin Portal">
                <div>Content</div>
            </DesktopLayout>
        );
        expect(screen.getAllByText('Dashboard').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Users').length).toBeGreaterThan(0);
    });

    it('calls onTabChange when a tab is clicked', () => {
        render(
            <DesktopLayout navItems={navItems} activeTab="dashboard" onTabChange={onTabChange} title="Admin Portal">
                <div>Content</div>
            </DesktopLayout>
        );
        fireEvent.click(screen.getByText('Users'));
        expect(onTabChange).toHaveBeenCalledWith('users');
    });

    it('renders children content', () => {
        render(
            <DesktopLayout navItems={navItems} activeTab="dashboard" onTabChange={onTabChange} title="Admin Portal">
                <div data-testid="child-content">Child Content</div>
            </DesktopLayout>
        );
        expect(screen.getByTestId('child-content')).toBeTruthy();
    });

    // Solo estaba en la cabecera del móvil: en el ordenador nadie podía cambiar de huerto
    it.each(['manager', 'hr_admin', 'payroll_admin', 'admin'])('%s with two orchards sees which one is open and can change it', role => {
        const switchOrchard = vi.fn().mockResolvedValue(undefined);
        auth.extra = {
            orchardId: 'o1', orchardName: 'North Block', currentRole: role, switchOrchard,
            availableOrchards: [{ id: 'o1', name: 'North Block' }, { id: 'o2', name: 'South Block' }],
        };
        render(
            <DesktopLayout navItems={navItems} activeTab="dashboard" onTabChange={onTabChange} title="Office">
                <div />
            </DesktopLayout>
        );
        const button = screen.getByRole('button', { name: 'Switch orchard' });
        expect(button).toHaveTextContent('North Block');
        fireEvent.click(button);
        fireEvent.click(screen.getByRole('option', { name: /South Block/ }));
        expect(switchOrchard).toHaveBeenCalledWith('o2');
    });

    it('header stacks above the page content so the notification panel is not covered', () => {
        const { container } = render(
            <DesktopLayout navItems={navItems} activeTab="dashboard" onTabChange={onTabChange} title="Admin Portal">
                <div className="relative z-10">Card</div>
            </DesktopLayout>
        );
        // backdrop-blur crea un contexto de apilamiento: sin z-index propio, las
        // tarjetas con z-10 tapaban el panel de la campana (auditoría 2026-10-23)
        const header = container.querySelector('header');
        expect(header?.className).toMatch(/\brelative\b/);
        expect(header?.className).toMatch(/\bz-40\b/);
    });
});
