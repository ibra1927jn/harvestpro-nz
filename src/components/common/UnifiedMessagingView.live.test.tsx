/**
 * Conversación abierta: qué mensajes se ven al cambiar rápido de chat y cuando el
 * canal en vivo vuelve tras un corte.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import type { DBMessage } from '@/context/messaging.types';

const ctx = vi.hoisted(() => ({ loadConversation: vi.fn() }));
const live = vi.hoisted(() => ({ onLiveAgain: undefined as ((id: string) => void) | undefined }));

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser: { id: 'me', role: 'manager' } }) }));
vi.mock('@/context/MessagingContext', () => {
  const chat = (id: string) => ({ id, name: id, members: ['me', 'u2'], isGroup: false, muted: false, createdBy: 'me' });
  const value = {
    chatGroups: [chat('ana'), chat('bea')], broadcasts: [], unreadCount: 0,
    loadConversation: ctx.loadConversation, markConversationRead: vi.fn(), refreshMessages: vi.fn(), retryMessage: vi.fn(),
  };
  return { useMessaging: () => value };
});
vi.mock('../../services/simple-messaging.service', () => ({
  simpleMessagingService: { getDirectory: vi.fn().mockResolvedValue({ contacts: [], names: {} }) },
}));
vi.mock('@/services/message-outbox.service', () => ({ messageOutbox: { subscribe: () => () => undefined, forConversation: async () => [] } }));
vi.mock('@/hooks/useConversationLive', () => ({
  useConversationLive: (p: { onLiveAgain?: (id: string) => void }) => {
    live.onLiveAgain = p.onLiveAgain;
    return { reactions: {}, toggleReaction: vi.fn(), typingUserIds: [], notifyTyping: vi.fn(), resetTyping: vi.fn() };
  },
}));
vi.mock('./messaging/MessagingSidebar', () => ({
  default: (p: { chatGroups: Array<{ id: string }>; onSelectChat: (c: { id: string }) => void }) =>
    <>{p.chatGroups.map(c => <button key={c.id} onClick={() => p.onSelectChat(c)}>{c.id}</button>)}</>,
}));
vi.mock('./messaging/ChatWindow', () => ({
  default: (p: { messages: DBMessage[] }) => <p data-testid="open">{p.messages.map(m => m.content).join('|')}</p>,
}));

import UnifiedMessagingView from './UnifiedMessagingView';

const message = (conversation_id: string, content: string) => ({ id: content, content, conversation_id, sender_id: 'u2', created_at: '2026-10-23T10:00:00+13:00' });

describe('open conversation', () => {
  beforeEach(() => { ctx.loadConversation.mockReset(); });

  it('a slow answer of the previous chat is not shown inside the new one', async () => {
    const answers: Record<string, (m: unknown[]) => void> = {};
    ctx.loadConversation.mockImplementation((id: string) => new Promise(resolve => { answers[id] = resolve; }));
    render(<UnifiedMessagingView />);
    fireEvent.click(screen.getByText('ana'));
    fireEvent.click(screen.getByText('bea'));
    await act(async () => { answers.bea([message('bea', 'for Bea')]); });
    await act(async () => { answers.ana([message('ana', 'private for Ana')]); });
    expect(screen.getByTestId('open').textContent).toBe('for Bea');
  });

  it('shows what was written while the live channel was cut', async () => {
    ctx.loadConversation.mockResolvedValueOnce([message('ana', 'one')]).mockResolvedValueOnce([message('ana', 'one'), message('ana', 'two')]);
    render(<UnifiedMessagingView />);
    await act(async () => { fireEvent.click(screen.getByText('ana')); });
    await act(async () => { live.onLiveAgain?.('ana'); });
    expect(screen.getByTestId('open').textContent).toBe('one|two');
    // Lo que ya se ve va con la petición: sin cobertura no se pierde
    expect(ctx.loadConversation).toHaveBeenLastCalledWith('ana', [expect.objectContaining({ content: 'one' })]);
  });
});
