/**
 * Con qué cuenta sale un mensaje guardado sin red. El servidor rechaza el de otra
 * persona, el de una sesión perdida y el de un manager sin su código 2FA, y un
 * rechazo lo dejaba como «no enviado» para siempre: hay que esperar, no intentarlo.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const sendMessage = vi.fn();
vi.mock('@/repositories/messaging.repository', () => ({
    messagingRepository: { sendMessage: (...a: unknown[]) => sendMessage(...a), messageExists: async () => false },
}));

import { supabase } from './supabase';
import { db } from './db';
import { messageOutbox } from './message-outbox.service';
import { useHarvestStore } from '@/stores/useHarvestStore';

const signedIn = (userId: string | null, aal: 'aal1' | 'aal2' = 'aal1', role: string | null = 'runner') => {
    vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({
        data: { session: userId ? { user: { id: userId } } : null }, error: null,
    } as never);
    vi.spyOn(supabase.auth.mfa, 'getAuthenticatorAssuranceLevel').mockResolvedValue({
        data: { currentLevel: aal, nextLevel: 'aal2', currentAuthenticationMethods: [] }, error: null,
    } as never);
    useHarvestStore.setState({ currentUser: userId ? { id: userId, name: 'TEST', role } : null });
};

describe('who a queued message is sent as', () => {
    beforeEach(async () => {
        sendMessage.mockReset().mockResolvedValue({});
        await db.message_queue.clear();
        await messageOutbox.queue({
            id: 'm1', channel_type: 'direct', recipient_id: 'conv-1', sender_id: 'u1', content: 'hi', timestamp: '2026-10-13T10:01:00+13:00',
        });
    });
    afterEach(() => vi.restoreAllMocks());

    it.each([
        ['somebody else signed in on this phone', () => signedIn('u2')],
        ['the session was lost', () => signedIn(null)],
        ['a manager has not typed the 2FA code yet', () => signedIn('u1', 'aal1', 'manager')],
        ['the role is not known yet and the 2FA code is missing', () => signedIn('u1', 'aal1', null)],
    ])('waits when %s', async (_case, setup) => {
        setup();
        expect(await messageOutbox.flush()).toBe(0);
        expect(sendMessage).not.toHaveBeenCalled();
        expect(await messageOutbox.pendingCount()).toBe(1);
    });

    it('goes out when its author is signed in', async () => {
        signedIn('u1', 'aal2', 'manager');
        expect(await messageOutbox.flush()).toBe(1);
        expect(await messageOutbox.pendingCount()).toBe(0);
    });
});
