/**
 * ChatWindow — Messaging chat tests
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const selectedChat = {
  id: 'c1',
  name: 'Team Alpha',
  type: 'group' as const,
  members: ['u1', 'u2'],
  lastMessage: 'Hello',
  lastMessageAt: new Date().toISOString(),
};

const messages: any[] = [
  {
    id: 'm1',
    chat_id: 'c1',
    sender_id: 'u1',
    content: 'Hello everyone!',
    created_at: new Date().toISOString(),
    type: 'text',
    priority: 'normal',
    read_by: [],
  },
  {
    id: 'm2',
    chat_id: 'c1',
    sender_id: 'u2',
    content: 'Hi there!',
    created_at: new Date().toISOString(),
    type: 'text',
    priority: 'normal',
    read_by: [],
  },
];

const userNameMap = { u1: 'Alice', u2: 'Bob' };

import ChatWindow from './ChatWindow';

describe('ChatWindow', () => {
  const onSend = vi.fn();
  const onBack = vi.fn();

  beforeEach(() => {
    window.HTMLElement.prototype.scrollIntoView = function () {};
  });

  it('renders chat name', () => {
    render(
      <ChatWindow
        selectedChat={selectedChat}
        messages={messages}
        appUserId="u1"
        userNameMap={userNameMap}
        isSending={false}
        onSend={onSend}
        onBack={onBack}
        isManager={true}
      />
    );
    expect(screen.getByText('Team Alpha')).toBeTruthy();
  });

  it('renders messages', () => {
    render(
      <ChatWindow
        selectedChat={selectedChat}
        messages={messages}
        appUserId="u1"
        userNameMap={userNameMap}
        isSending={false}
        onSend={onSend}
        onBack={onBack}
        isManager={true}
      />
    );
    expect(screen.getByText('Hello everyone!')).toBeTruthy();
    expect(screen.getByText('Hi there!')).toBeTruthy();
  });

  it('renders send input and calls onSend', () => {
    render(
      <ChatWindow
        selectedChat={selectedChat}
        messages={messages}
        appUserId="u1"
        userNameMap={userNameMap}
        isSending={false}
        onSend={onSend}
        onBack={onBack}
        isManager={true}
      />
    );
    const input = screen.getByPlaceholderText(/Type a message/i);
    fireEvent.change(input, { target: { value: 'New message' } });

    const _sendButton = screen.getByRole('button', { name: /send|submit/i }); // Usually an icon button
    // Just trigger form submit if possible, or looking for the send icon button
    // For simplicity, we can fire a keydown event for Enter
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
    expect(onSend).toHaveBeenCalledWith('New message');
  });

  it('calls onBack when back button is clicked', () => {
    render(
      <ChatWindow
        selectedChat={selectedChat}
        messages={messages}
        appUserId="u1"
        userNameMap={userNameMap}
        isSending={false}
        onSend={onSend}
        onBack={onBack}
        isManager={true}
      />
    );
    const backButton = screen.getByText('arrow_back');
    fireEvent.click(backButton);
    expect(onBack).toHaveBeenCalled();
  });

  it('marks own messages that did not reach the server: pending, or "Not sent" with Retry', () => {
    const onRetry = vi.fn();
    const now = new Date().toISOString();
    render(
      <ChatWindow
        selectedChat={selectedChat}
        messages={[
          { id: 'ok', sender_id: 'u1', content: 'sent one', created_at: now, priority: 'normal', read_by: [] },
          { id: 'wait', sender_id: 'u1', content: 'no signal', created_at: now, priority: 'normal', read_by: [], delivery: 'pending' },
          { id: 'bad', sender_id: 'u1', content: 'rejected one', created_at: now, priority: 'normal', read_by: [], delivery: 'failed', failure_reason: 'row-level security' },
        ]}
        appUserId="u1"
        userNameMap={userNameMap}
        isSending={false}
        onSend={onSend}
        onRetry={onRetry}
        onBack={onBack}
        isManager={true}
      />
    );
    // Antes los tres se veían igual ("done_all", como entregados)
    expect(screen.getAllByText('done_all')).toHaveLength(1);
    expect(screen.getByLabelText('Waiting to send')).toBeTruthy();
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Not sent');
    expect(alert.getAttribute('title')).toBe('You do not have permission for this, or it no longer exists.');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledWith('bad');
  });

  it('a message that could not be sent can be deleted, after asking', () => {
    const onDiscard = vi.fn();
    const ask = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
    render(
      <ChatWindow
        selectedChat={selectedChat}
        messages={[{ id: 'bad', sender_id: 'u1', content: 'TEST refused', created_at: new Date().toISOString(), priority: 'normal', read_by: [], delivery: 'failed' }]}
        appUserId="u1" userNameMap={userNameMap} isSending={false} onSend={onSend} onDiscard={onDiscard} onBack={onBack} isManager={true}
      />
    );
    const button = screen.getByRole('button', { name: 'Delete' });
    fireEvent.click(button);
    expect(ask.mock.calls[0][0]).toContain('TEST refused');
    expect(onDiscard).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(onDiscard).toHaveBeenCalledWith('bad');
    ask.mockRestore();
  });

  it('does not say that a person is online: the app does not know it', () => {
    const { container } = render(
      <ChatWindow selectedChat={{ id: 'c2', name: 'TEST Ana', members: ['u1', 'u2'], isGroup: false }} messages={[]}
        appUserId="u1" isManager={false} userNameMap={userNameMap} isSending={false} onSend={onSend} onBack={onBack} />
    );
    expect(screen.queryByText('Online')).toBeNull();
    expect(container.querySelector('.online-dot')).toBeNull();
  });

  describe('messages that are not there yet or could not be read', () => {
    const open = (extra: Partial<React.ComponentProps<typeof ChatWindow>>) => render(
      <ChatWindow selectedChat={selectedChat} messages={[]} appUserId="u1" isManager={false} userNameMap={userNameMap}
        isSending={false} onSend={onSend} onBack={onBack} {...extra} />
    );

    it('while they load it does not invite to start the conversation', () => {
      open({ history: 'loading' });
      expect(screen.queryByText('Start the conversation')).toBeNull();
      expect(screen.getByRole('status')).toHaveTextContent('Loading');
    });

    it('says they could not be loaded and tries again', () => {
      const onReload = vi.fn();
      open({ history: 'failed', onReload });
      expect(screen.queryByText('Start the conversation')).toBeNull();
      expect(screen.getByRole('alert')).toHaveTextContent('Could not load this');
      fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
      expect(onReload).toHaveBeenCalled();
    });

    it('the messages already seen stay, marked as the last ones read', () => {
      open({ history: 'failed', messages });
      expect(screen.getByText('Hello everyone!')).toBeTruthy();
      expect(screen.getByText(/Showing the last data loaded/)).toBeTruthy();
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('a conversation with no messages invites to start it', () => {
      open({});
      expect(screen.getByText('Start the conversation')).toBeTruthy();
    });
  });
});
