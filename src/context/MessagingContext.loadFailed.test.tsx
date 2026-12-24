/**
 * Chat cuando algo no se puede leer: la lista, los no leídos, los últimos mensajes
 * o los avisos no pasan a «no hay»; se queda lo último que se leyó y se dice.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const repo = vi.hoisted(() => ({
    getConversations: vi.fn(),
    getBroadcasts: vi.fn(),
    getUnreadCounts: vi.fn(),
    getLastMessages: vi.fn(),
    getConversationMessages: vi.fn(),
    findDirectConversation: vi.fn(),
    createConversation: vi.fn(),
}));
const names = vi.hoisted(() => ({ getNamesByIds: vi.fn() }));

vi.mock('@/services/supabase', () => ({
    supabase: {
        channel: () => { const ch = { on: () => ch, subscribe: () => ch }; return ch; },
        removeChannel: vi.fn(),
    },
}));
vi.mock('@/services/message-outbox.service', () => ({
    messageOutbox: { flush: vi.fn().mockResolvedValue(0), forConversation: vi.fn().mockResolvedValue([]), subscribe: () => () => undefined },
}));
vi.mock('@/utils/logger', () => ({ logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() } }));
vi.mock('@/repositories/messaging.repository', () => ({ messagingRepository: repo }));
vi.mock('@/repositories/user.repository', () => ({ userRepository2: names }));

import { MessagingProvider, useMessaging } from './MessagingContext';
import { noteSavedCopies } from '@/services/savedCopy';

/** El service worker contestó esta tabla con su copia, sin llegar al servidor */
const servedFromCopy = (table: string, at = Date.now() - 3_600_000) =>
    noteSavedCopies(async () => new Response('[]', { headers: { 'x-hp-stored-at': String(at) } }))(`https://x.supabase.co/rest/v1/${table}`);
const servedByServer = (table: string) => noteSavedCopies(async () => new Response('[]'))(`https://x.supabase.co/rest/v1/${table}`);

const wrapper = ({ children }: { children: React.ReactNode }) => <MessagingProvider>{children}</MessagingProvider>;
const down = () => Promise.reject(new Error('500'));

const direct = { id: 'c1', name: null, type: 'direct', participant_ids: ['me', 'ana'], updated_at: '2026-10-23T10:00:00Z' };

function serverUp() {
    repo.getConversations.mockResolvedValue([direct]);
    repo.getBroadcasts.mockResolvedValue([{ id: 'b1', title: 'Rain', content: 'Stop at 3', acknowledged_by: [] }]);
    repo.getUnreadCounts.mockResolvedValue({ c1: 4 });
    repo.getLastMessages.mockResolvedValue([{ conversation_id: 'c1', content: 'See you', created_at: '2026-10-23T10:00:00Z' }]);
    names.getNamesByIds.mockResolvedValue({ ana: 'Ana' });
}

async function openChat() {
    const hook = renderHook(() => useMessaging(), { wrapper });
    act(() => { hook.result.current.setUserId('me'); hook.result.current.setOrchardId('o1'); });
    await act(async () => { await hook.result.current.refreshMessages(); });
    return hook;
}

describe('chat that could not be read', () => {
    beforeEach(() => { vi.clearAllMocks(); serverUp(); });

    it('knows the difference between not loaded yet, loaded and could not load', async () => {
        const { result } = renderHook(() => useMessaging(), { wrapper });
        expect(result.current.loadFailed).toBeUndefined();

        repo.getConversations.mockImplementation(down);
        repo.getBroadcasts.mockImplementation(down);
        act(() => { result.current.setUserId('me'); result.current.setOrchardId('o1'); });
        await act(async () => { await result.current.refreshMessages(); });
        expect(result.current.loadFailed).toEqual({ chats: true, alerts: true });

        serverUp();
        await act(async () => { await result.current.refreshMessages(); });
        expect(result.current.loadFailed).toEqual({ chats: false, alerts: false });
        expect(result.current.chatGroups).toHaveLength(1);
    });

    it('the notices are still read when the conversations are not (and the other way round)', async () => {
        repo.getConversations.mockImplementation(down);
        const { result } = await openChat();
        expect(result.current.broadcasts).toHaveLength(1);
        expect(result.current.loadFailed).toEqual({ chats: true, alerts: false });

        serverUp();
        repo.getBroadcasts.mockImplementation(down);
        await act(async () => { await result.current.refreshMessages(); });
        expect(result.current.chatGroups).toHaveLength(1);
        // Los avisos que ya se veían siguen
        expect(result.current.broadcasts).toHaveLength(1);
        expect(result.current.loadFailed).toEqual({ chats: false, alerts: true });
    });

    it('unread counts, names and last messages that cannot be read keep the previous ones', async () => {
        const { result } = await openChat();
        expect(result.current.unreadCount).toBe(4);

        repo.getUnreadCounts.mockImplementation(down);
        repo.getLastMessages.mockImplementation(down);
        names.getNamesByIds.mockResolvedValue({});
        await act(async () => { await result.current.refreshMessages(); });

        expect(result.current.unreadCount).toBe(4);
        expect(result.current.chatGroups[0]).toMatchObject({ name: 'Ana', lastMsg: 'See you', unreadCount: 4 });
        expect(result.current.loadFailed).toEqual({ chats: true, alerts: false });
    });

    it('names that cannot be read: the list says it is not complete', async () => {
        names.getNamesByIds.mockImplementation(down);
        const { result } = await openChat();
        expect(result.current.loadFailed).toEqual({ chats: true, alerts: false });
    });

    it('a last message that was never read is unknown, not "no messages yet"', async () => {
        repo.getLastMessages.mockImplementation(down);
        const { result } = await openChat();
        expect(result.current.chatGroups[0].lastMsg).toBeUndefined();
    });

    it('says which open conversation could not be read, until it can', async () => {
        const { result } = await openChat();
        repo.getConversationMessages.mockImplementation(down);
        await act(async () => { await result.current.loadConversation('c1'); });
        expect(result.current.historyFailedId).toBe('c1');

        repo.getConversationMessages.mockResolvedValue([]);
        await act(async () => { await result.current.loadConversation('c1'); });
        expect(result.current.historyFailedId).toBeNull();
    });

    it('a conversation left behind that arrives late does not hide that the open one failed', async () => {
        const { result } = await openChat();
        let late: (v: unknown[]) => void = () => undefined;
        repo.getConversationMessages.mockImplementationOnce(() => new Promise(r => { late = r; })).mockImplementationOnce(down);
        let first: Promise<unknown> = Promise.resolve();
        act(() => { first = result.current.loadConversation('c1'); });
        await act(async () => { await result.current.loadConversation('c2'); });
        expect(result.current.historyFailedId).toBe('c2');
        await act(async () => { late([]); await first; });
        expect(result.current.historyFailedId).toBe('c2');
    });

    it('answered with the copy of the service worker: the last one loaded, not up to date', async () => {
        for (const table of ['conversations', 'chat_messages']) await servedFromCopy(table);
        repo.getConversationMessages.mockResolvedValue([]);
        const { result } = await openChat();
        expect(result.current.loadFailed).toEqual({ chats: true, alerts: false });
        await act(async () => { await result.current.loadConversation('c1'); });
        expect(result.current.historyFailedId).toBe('c1');
        for (const table of ['conversations', 'chat_messages']) await servedByServer(table);
    });

    it('does not open a second conversation when it cannot tell whether there is one', async () => {
        const { result } = await openChat();
        repo.findDirectConversation.mockImplementation(down);
        let id: string | null = 'x';
        await act(async () => { id = await result.current.getOrCreateConversation('ana'); });
        expect(id).toBeNull();
        expect(repo.createConversation).not.toHaveBeenCalled();
    });
});
