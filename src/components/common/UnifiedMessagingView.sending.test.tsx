/**
 * Escribir en el chat con señal mala: lo escrito está en el móvil antes de pedir nada al
 * servidor (Android puede cerrar la app en cualquier momento), se ve al instante y no
 * frena a lo siguiente. Pantalla, contexto y bandeja de verdad; solo el servidor es falso.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';

const server = vi.hoisted(() => ({
  sendMessage: vi.fn(),
  upload: vi.fn(),
  getConversationMessages: vi.fn(),
}));

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser: { id: 'me', role: 'runner' } }) }));
vi.mock('@/services/supabase', () => {
  const channel = { on: () => channel, subscribe: () => channel };
  return {
    supabase: {
      auth: {
        getSession: async () => ({ data: { session: { user: { id: 'me' } } }, error: null }),
        mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal1', nextLevel: 'aal1' }, error: null }) },
      },
      channel: () => channel,
      removeChannel: vi.fn(),
    },
  };
});
vi.mock('@/repositories/messaging.repository', () => ({
  messagingRepository: {
    sendMessage: server.sendMessage,
    getConversationMessages: server.getConversationMessages,
    getConversations: async () => [{ id: 'ana', name: 'Ana', type: 'group', participant_ids: ['me', 'ana'], updated_at: '2026-10-23T10:00:00Z' }],
    getUnreadCounts: async () => ({}),
    getLastMessages: async () => [],
    getBroadcasts: async () => [],
    markConversationRead: async () => undefined,
    messageExists: async () => false,
  },
}));
vi.mock('@/repositories/user.repository', () => ({ userRepository2: { getNamesByIds: async () => ({ ana: 'Ana' }) } }));
vi.mock('@/services/chat-attachments.service', async importOriginal => ({
  ...(await importOriginal<typeof import('@/services/chat-attachments.service')>()),
  chatAttachmentsService: { upload: server.upload, signedUrl: async () => null },
}));
vi.mock('../../services/simple-messaging.service', () => ({
  simpleMessagingService: { getDirectory: async () => ({ contacts: [], names: {} }) },
}));
vi.mock('@/hooks/useConversationLive', () => ({
  useConversationLive: () => ({ reactions: {}, toggleReaction: vi.fn(), typingUserIds: [], notifyTyping: vi.fn(), resetTyping: vi.fn() }),
}));

import UnifiedMessagingView from './UnifiedMessagingView';
import { MessagingProvider, useMessaging } from '@/context/MessagingContext';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { db } from '@/services/db';
import { messageOutbox } from '@/services/message-outbox.service';

/** El servidor (o la red) no contesta; se corta al acabar la prueba, como haría el plazo */
let cut: Array<() => void> = [];
const hangs = () => new Promise<never>((_, reject) => { cut.push(() => reject(new TypeError('Failed to fetch'))); });
/** Lo guarda y devuelve la fila, como la base */
const accepts = async (conversation_id: string, sender_id: string, content: string, o: { id: string; createdAt: string }) =>
  ({ id: o.id, conversation_id, sender_id, content, created_at: o.createdAt, read_by: [] });
const SignedIn: React.FC = () => {
  const { setUserId } = useMessaging();
  React.useEffect(() => setUserId('me'), [setUserId]);
  return null;
};

/** Abre la conversación con Ana, ya leída (vacía) salvo que se diga otra cosa */
async function openChat(read = true) {
  render(<MessagingProvider><SignedIn /><UnifiedMessagingView /></MessagingProvider>);
  fireEvent.click(await screen.findByText('Ana'));
  await screen.findByPlaceholderText('Type a message...');
  if (read) await screen.findByText('Start the conversation');
}
const box = () => screen.getByPlaceholderText<HTMLInputElement>('Type a message...');
const write = async (text: string) => {
  fireEvent.change(box(), { target: { value: text } });
  await act(async () => { fireEvent.keyDown(box(), { key: 'Enter' }); });
};
const row = (text: string) => screen.getByText(text).closest('[data-msg-id]') as HTMLElement;
const isWaiting = (text: string) => !!row(text).querySelector('[title^="Waiting for signal"]');
const sendPhoto = (name: string) => act(async () => {
  fireEvent.change(screen.getByTestId('chat-file-input'), { target: { files: [new File(['jpegbytes'], name, { type: 'image/jpeg' })] } });
});

beforeEach(async () => {
  Object.values(server).forEach(m => m.mockReset());
  server.getConversationMessages.mockResolvedValue([]);
  window.HTMLElement.prototype.scrollIntoView = () => undefined;
  useHarvestStore.setState({ currentUser: { id: 'me', name: 'TEST Runner', role: 'runner' } });
  await db.message_queue.clear();
  await db.pending_files.clear();
});
afterEach(async () => {
  vi.restoreAllMocks();
  // Nada queda en el aire para la siguiente (tampoco lo que aún no había salido)
  server.sendMessage.mockImplementation(accepts);
  server.upload.mockResolvedValue(undefined);
  await db.message_queue.clear();
  cut.forEach(c => c());
  cut = [];
  await messageOutbox.flush();
});

describe('writing in the chat with bad signal', () => {
  it('what I write is on the phone and on screen while the server has not answered', async () => {
    server.sendMessage.mockImplementation(hangs);
    await openChat();
    await write('two bins ready at row 4');

    await waitFor(() => expect(row('two bins ready at row 4')).toBeTruthy());
    expect(isWaiting('two bins ready at row 4')).toBe(true);
    expect(await db.message_queue.count()).toBe(1);
  });

  it('a second message is not lost while the first one hangs', async () => {
    server.sendMessage.mockImplementation(hangs);
    await openChat();
    await write('first');
    await write('second');

    await waitFor(() => expect(row('second')).toBeTruthy());
    expect(row('first')).toBeTruthy();
    expect(await db.message_queue.count()).toBe(2);
  });

  it('delivered: the clock goes away and nothing is downloaded again', async () => {
    server.sendMessage.mockImplementation(accepts);
    await openChat();
    await write('on my way');

    await waitFor(() => expect(isWaiting('on my way')).toBe(false));
    expect(server.sendMessage).toHaveBeenCalledTimes(1);
    expect(await db.message_queue.count()).toBe(0);
    expect(server.getConversationMessages).toHaveBeenCalledTimes(1);
  });

  it('refused by the server: it says so, and it can be deleted', async () => {
    server.sendMessage.mockRejectedValue({ status: 403, code: '42501', message: 'row-level security' });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await openChat();
    await write('hello');

    expect(await screen.findByText('Not sent')).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Delete/ })); });
    await waitFor(() => expect(screen.queryByText('hello')).toBeNull());
    expect(await db.message_queue.count()).toBe(0);
  });

  it('delivered while the conversation was still on its way: it stays on screen', async () => {
    let answer: (rows: unknown[]) => void = () => undefined;
    server.getConversationMessages.mockImplementation(() => new Promise(resolve => { answer = resolve; }));
    server.sendMessage.mockImplementation(accepts);
    await openChat(false);
    await write('first of the day');
    await waitFor(async () => expect(await db.message_queue.count()).toBe(0));
    await waitFor(() => expect(row('first of the day')).toBeTruthy());

    // Se leyó antes de que llegara el mío
    await act(async () => { answer([{ id: 'old', content: 'yesterday', conversation_id: 'ana', sender_id: 'ana', created_at: '2026-10-22T10:00:00Z' }]); });
    expect(await screen.findByText('yesterday')).toBeTruthy();
    expect(row('first of the day')).toBeTruthy();
    await waitFor(() => expect(isWaiting('first of the day')).toBe(false));
  });

  it('a photo that hangs is already on the phone, and the next message does not wait for it', async () => {
    server.upload.mockImplementation(hangs);
    server.sendMessage.mockImplementation(accepts);
    await openChat();
    await sendPhoto('row 4.jpg');
    await waitFor(async () => expect(await db.pending_files.count()).toBe(1));
    expect(await db.message_queue.count()).toBe(1);
    await waitFor(() => expect(screen.getByText(/^Sending…/)).toBeTruthy());

    await write('did you see it?');
    await waitFor(() => expect(server.sendMessage).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(isWaiting('did you see it?')).toBe(false));
    expect(await db.message_queue.count()).toBe(1);
  });

  it('no room on the phone: it goes straight to the server; without signal the text comes back to the box', async () => {
    vi.spyOn(db.message_queue, 'put').mockRejectedValue(new DOMException('full', 'QuotaExceededError'));
    server.sendMessage.mockImplementationOnce(accepts);
    await openChat();
    await write('straight');
    await waitFor(() => expect(row('straight')).toBeTruthy());
    expect(isWaiting('straight')).toBe(false);

    server.sendMessage.mockRejectedValue(new TypeError('Failed to fetch'));
    await write('do not lose me');
    expect(await screen.findByRole('alert')).toHaveTextContent('Not sent');
    expect(box().value).toBe('do not lose me');
  });
});
