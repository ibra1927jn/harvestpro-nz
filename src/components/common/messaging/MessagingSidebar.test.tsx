/**
 * MessagingSidebar — Chat list and broadcast panel tests
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import MessagingSidebar from './MessagingSidebar';

const defaultProps = {
    activeTab: 'chats' as const,
    setActiveTab: vi.fn(),
    chatGroups: [
        { id: 'c1', name: 'Team Alpha', type: 'group', members: ['u1', 'u2'], lastMessage: 'Hello!', lastMessageAt: new Date().toISOString() },
    ] as any[],
    broadcasts: [] as any[],
    selectedChat: null,
    searchQuery: '',
    setSearchQuery: vi.fn(),
    unreadCounts: { c1: 3 } as Record<string, number>,
    isManager: true,
    onSelectChat: vi.fn(),
    onNewChat: vi.fn(),
    onNewBroadcast: vi.fn(),
    isSidebarOpen: true,
};

describe('MessagingSidebar', () => {
    it('renders chat group name', () => {
        render(<MessagingSidebar {...defaultProps} />);
        expect(screen.getByText('Team Alpha')).toBeTruthy();
    });

    it('renders search input', () => {
        render(<MessagingSidebar {...defaultProps} />);
        const input = screen.getByPlaceholderText(/search/i);
        expect(input).toBeTruthy();
    });

    it('calls onSelectChat when group clicked', () => {
        render(<MessagingSidebar {...defaultProps} />);
        fireEvent.click(screen.getByText('Team Alpha'));
        expect(defaultProps.onSelectChat).toHaveBeenCalled();
    });

    it('calls setSearchQuery on input change', () => {
        render(<MessagingSidebar {...defaultProps} />);
        const input = screen.getByPlaceholderText(/search/i);
        fireEvent.change(input, { target: { value: 'test' } });
        expect(defaultProps.setSearchQuery).toHaveBeenCalledWith('test');
    });

    it('renders tab buttons', () => {
        render(<MessagingSidebar {...defaultProps} />);
        // Should have Chats and Alerts/Broadcasts tabs
        const buttons = screen.getAllByRole('button');
        expect(buttons.length).toBeGreaterThan(0);
    });

    const chats = [{ id: 'c1', name: 'Ana', members: ['me', 'u2'], isGroup: false, lastMsg: '' }];

    it('does not mark a person as online: the app does not know it', () => {
        const { container } = render(<MessagingSidebar {...defaultProps} chatGroups={chats} />);
        expect(container.querySelector('.online-dot')).toBeNull();
        expect(screen.queryByTitle('Online')).toBeNull();
    });

    it('while it has not read anything yet it does not say there are no conversations', () => {
        render(<MessagingSidebar {...defaultProps} chatGroups={[]} loadFailed={undefined} />);
        expect(screen.queryByText('No conversations yet')).toBeNull();
        expect(screen.queryByText('0 conversations')).toBeNull();
    });

    it('conversations that could not be read are not "no conversations": it says so and tries again', () => {
        const onRetry = vi.fn();
        render(<MessagingSidebar {...defaultProps} chatGroups={[]} loadFailed={{ chats: true, alerts: true }} onRetry={onRetry} />);
        expect(screen.queryByText('No conversations yet')).toBeNull();
        expect(screen.queryByText('0 conversations')).toBeNull();
        expect(screen.getByText('Could not load this')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
        expect(onRetry).toHaveBeenCalled();
    });

    it('with an earlier list it stays, marked as the last one read', () => {
        render(<MessagingSidebar {...defaultProps} chatGroups={chats} loadFailed={{ chats: true, alerts: false }} />);
        expect(screen.getByText('Ana')).toBeTruthy();
        expect(screen.getByRole('status')).toHaveTextContent('Showing the last data loaded');
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('a truly empty list still offers to start a chat', () => {
        render(<MessagingSidebar {...defaultProps} chatGroups={[]} loadFailed={{ chats: false, alerts: false }} />);
        expect(screen.getByText('No conversations yet')).toBeTruthy();
        expect(screen.getByText('0 conversations')).toBeTruthy();
    });

    it('a last message that could not be read is not "no messages yet"', () => {
        const { rerender } = render(<MessagingSidebar {...defaultProps} chatGroups={[{ ...chats[0], lastMsg: undefined }]} loadFailed={{ chats: true, alerts: false }} />);
        expect(screen.queryByText('No messages yet')).toBeNull();
        rerender(<MessagingSidebar {...defaultProps} chatGroups={chats} loadFailed={{ chats: false, alerts: false }} />);
        expect(screen.getByText('No messages yet')).toBeTruthy();
    });

    it('alerts: could not load, and truly none', () => {
        const { rerender } = render(<MessagingSidebar {...defaultProps} activeTab="alerts" loadFailed={{ chats: false, alerts: true }} />);
        expect(screen.queryByText('No alerts yet')).toBeNull();
        expect(screen.getByText('Could not load this')).toBeTruthy();
        rerender(<MessagingSidebar {...defaultProps} activeTab="alerts" loadFailed={{ chats: false, alerts: false }} />);
        expect(screen.getByText('No alerts yet')).toBeTruthy();
    });
});
