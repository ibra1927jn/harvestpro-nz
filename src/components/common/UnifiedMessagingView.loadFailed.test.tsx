/**
 * Chat sin poder leer del servidor: la pantalla lo dice (mensajes, personas, abrir
 * una conversación) en vez de enseñar una conversación vacía o no hacer nada.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import type { DBMessage, MessagingState } from '@/context/messaging.types';

const ctx = vi.hoisted(() => ({
  state: { loadFailed: { chats: false, alerts: false }, historyFailedId: null } as Partial<MessagingState>,
  loadConversation: vi.fn(),
  getOrCreateConversation: vi.fn(),
  createChatGroup: vi.fn(),
  getDirectory: vi.fn(),
}));

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser: { id: 'me', role: 'team_leader' } }) }));
vi.mock('@/context/MessagingContext', () => {
  const chat = (id: string) => ({ id, name: id, members: ['me', 'u2'], isGroup: false, muted: false, createdBy: 'me', lastMsg: '' });
  const value = {
    chatGroups: [chat('ana'), chat('bea')], broadcasts: [], unreadCount: 0,
    loadConversation: ctx.loadConversation, getOrCreateConversation: ctx.getOrCreateConversation, createChatGroup: ctx.createChatGroup,
    markConversationRead: vi.fn(), refreshMessages: vi.fn(), retryMessage: vi.fn(),
  };
  return { useMessaging: () => Object.assign(value, ctx.state) };
});
vi.mock('../../services/simple-messaging.service', () => ({
  simpleMessagingService: { getDirectory: () => ctx.getDirectory() },
}));
vi.mock('@/services/message-outbox.service', () => ({ messageOutbox: { subscribe: () => () => undefined, forConversation: async () => [] } }));
vi.mock('@/hooks/useConversationLive', () => ({
  useConversationLive: () => ({ reactions: {}, toggleReaction: vi.fn(), typingUserIds: [], notifyTyping: vi.fn(), resetTyping: vi.fn() }),
}));
vi.mock('./messaging/ChatWindow', () => ({
  default: (p: { messages: DBMessage[]; history?: string }) =>
    <p data-testid="open">{`${p.history ?? 'read'}: ${p.messages.map(m => m.content).join('|')}`}</p>,
}));

import UnifiedMessagingView from './UnifiedMessagingView';

const message = (conversation_id: string, content: string) => ({ id: content, content, conversation_id, sender_id: 'u2', created_at: '2026-10-23T10:00:00+13:00' });
const openShows = () => screen.getByTestId('open').textContent;

describe('chat that cannot be read', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ctx.state = { loadFailed: { chats: false, alerts: false }, historyFailedId: null };
    ctx.getDirectory.mockResolvedValue({ contacts: [{ id: 'u2', name: 'Carla', role: 'manager' }], names: { u2: 'Carla' } });
  });

  it('while a conversation loads it is loading, and the previous one is not shown under its name', async () => {
    ctx.loadConversation.mockResolvedValueOnce([message('ana', 'for Ana')]).mockReturnValueOnce(new Promise(() => undefined));
    render(<UnifiedMessagingView />);
    fireEvent.click(screen.getByText('ana'));
    expect(openShows()).toBe('loading: ');
    await act(async () => undefined);
    expect(openShows()).toBe('read: for Ana');
    fireEvent.click(screen.getByText('bea'));
    expect(openShows()).toBe('loading: ');
  });

  it('a conversation that could not be read is failed, not empty', async () => {
    ctx.loadConversation.mockResolvedValue([]);
    ctx.state = { ...ctx.state, historyFailedId: 'ana' };
    render(<UnifiedMessagingView />);
    await act(async () => { fireEvent.click(screen.getByText('ana')); });
    expect(openShows()).toBe('failed: ');
  });

  it('people that could not be loaded can be asked for again from the new chat window', async () => {
    ctx.getDirectory.mockRejectedValueOnce(new Error('500'));
    render(<UnifiedMessagingView />);
    await act(async () => undefined);
    fireEvent.click(screen.getAllByRole('button', { name: /New Chat/ })[0]);
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load this');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Retry/ })); });
    expect(screen.getByText('Carla')).toBeTruthy();
  });

  it('a group that is not created says why, without the text of the server', async () => {
    ctx.createChatGroup.mockRejectedValue(Object.assign(new Error('new row violates row-level security policy for table "conversations"'), { code: '42501' }));
    render(<UnifiedMessagingView />);
    await act(async () => undefined);
    fireEvent.click(screen.getAllByRole('button', { name: /New Chat/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Group' }));
    fireEvent.change(screen.getByPlaceholderText(/^e\.g\./), { target: { value: 'Pickers' } });
    fireEvent.click(screen.getByText('Carla'));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Create Group/ })); });
    expect(screen.getByRole('alert')).toHaveTextContent('Group not created: You do not have permission for this');
    expect(screen.getByRole('alert')).not.toHaveTextContent('row-level');
  });

  it('a chat that could not be opened says so instead of doing nothing', async () => {
    ctx.getOrCreateConversation.mockResolvedValue(null);
    render(<UnifiedMessagingView />);
    await act(async () => undefined);
    fireEvent.click(screen.getAllByRole('button', { name: /New Chat/ })[0]);
    await act(async () => { fireEvent.click(screen.getByText('Carla')); });
    expect(screen.getByRole('alert')).toHaveTextContent('Could not open the chat');
    expect(screen.queryByTestId('open')).toBeNull();
  });
});
