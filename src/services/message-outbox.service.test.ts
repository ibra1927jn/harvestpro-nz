/**
 * Bandeja de salida: los mensajes sin enviar salen al volver la conexión, sin duplicar.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const sendMessage = vi.fn();
const messageExists = vi.fn();
vi.mock('@/repositories/messaging.repository', () => ({
    messagingRepository: {
        sendMessage: (...a: unknown[]) => sendMessage(...a),
        messageExists: (...a: unknown[]) => messageExists(...a),
    },
}));
vi.mock('./dbCrypto', () => ({
    encryptRecord: async (_t: string, r: unknown) => r,
    decryptRecord: async (_t: string, r: unknown) => r,
}));

import { supabase } from './supabase';
import { db } from './db';
import { messageOutbox } from './message-outbox.service';

const msg = (id: string, ts: string) => ({
    id, channel_type: 'direct' as const, recipient_id: 'conv-1', sender_id: 'u1', content: `m${id}`, timestamp: ts,
});

beforeEach(async () => {
    sendMessage.mockReset();
    messageExists.mockReset();
    messageExists.mockResolvedValue(false);
    // Ha entrado quien escribió los mensajes (los de otra persona esperan)
    vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({ data: { session: { user: { id: 'u1' } } }, error: null } as never);
    await db.message_queue.clear();
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
});

describe('messageOutbox', () => {
    it('sends queued messages oldest first with their own id and time', async () => {
        await messageOutbox.queue(msg('b', '2026-10-13T10:02:00+13:00'));
        await messageOutbox.queue(msg('a', '2026-10-13T10:01:00+13:00'));
        sendMessage.mockResolvedValue({});

        expect(await messageOutbox.flush()).toBe(2);
        expect(sendMessage.mock.calls.map(c => c[3].id)).toEqual(['a', 'b']);
        expect(sendMessage.mock.calls[0][3].createdAt).toBe('2026-10-13T10:01:00+13:00');
        expect(await messageOutbox.pendingCount()).toBe(0);
    });

    it('a reply queued offline goes out with the message it quotes', async () => {
        await messageOutbox.queue({ ...msg('a', '2026-10-13T10:01:00+13:00'), reply_to_id: 'orig' });
        sendMessage.mockResolvedValue({});
        expect(await messageOutbox.flush()).toBe(1);
        expect(sendMessage.mock.calls[0][3]).toMatchObject({ id: 'a', replyToId: 'orig' });
    });

    it('treats an already-delivered message as sent (no duplicate)', async () => {
        await messageOutbox.queue(msg('a', '2026-10-13T10:01:00+13:00'));
        sendMessage.mockRejectedValue({ code: '23505', message: 'duplicate key' });
        expect(await messageOutbox.flush()).toBe(1);
        expect(await messageOutbox.pendingCount()).toBe(0);
    });

    it('keeps messages when there is no network', async () => {
        await messageOutbox.queue(msg('a', '2026-10-13T10:01:00+13:00'));
        sendMessage.mockRejectedValue(new TypeError('Failed to fetch'));
        expect(await messageOutbox.flush()).toBe(0);
        expect(await messageOutbox.pendingCount()).toBe(1);
    });

    it('a resend rejected by the server after a lost response is not shown as failed if it already arrived', async () => {
        // 1er intento: llegó pero se perdió la respuesta; 2º: RLS lo rechaza (antes salía "Not sent")
        await messageOutbox.queue(msg('a', '2026-10-13T10:01:00+13:00'));
        sendMessage.mockRejectedValueOnce(new TypeError('Failed to fetch'));
        expect(await messageOutbox.flush()).toBe(0);
        sendMessage.mockRejectedValueOnce({ code: '42501', message: 'new row violates row-level security policy' });
        messageExists.mockResolvedValue(true);

        expect(await messageOutbox.flush()).toBe(1);
        expect(messageExists).toHaveBeenCalledWith('a');
        expect(await messageOutbox.forConversation('conv-1')).toEqual([]);
    });

    it('a rejected message that is not on the server (or cannot be checked) is kept as failed with the reason', async () => {
        await messageOutbox.queue(msg('a', '2026-10-13T10:01:00+13:00'));
        await messageOutbox.queue(msg('b', '2026-10-13T10:02:00+13:00'));
        sendMessage.mockRejectedValue({ code: '42501', message: 'new row violates row-level security policy' });
        messageExists.mockResolvedValueOnce(false).mockRejectedValueOnce(new Error('permission denied'));

        expect(await messageOutbox.flush()).toBe(0);
        const shown = await messageOutbox.forConversation('conv-1');
        expect(shown.map(m => [m.id, m.status])).toEqual([['a', 'failed'], ['b', 'failed']]);
        expect(shown[0].failure_reason).toMatch(/row-level security/);
    });

    // Lo que contesta un servidor saturado o reiniciándose: antes quedaba «No enviado» para siempre
    it.each([
        { status: 503, message: 'Please reduce your request rate' },
        { status: 500, message: 'internal error', code: 'XX000' },
        { status: 429, message: 'Too many requests' },
        { status: 502, message: '<html>Bad gateway</html>' },
        { message: "Unexpected token '<'" },
    ])('a passing server error keeps the message waiting and it goes out next time (%o)', async error => {
        await messageOutbox.queue(msg('a', '2026-10-13T10:01:00+13:00'));
        sendMessage.mockRejectedValueOnce(error).mockResolvedValue({});
        expect(await messageOutbox.flush()).toBe(0);
        expect((await messageOutbox.forConversation('conv-1'))[0].status).toBe('pending');
        expect(await messageOutbox.flush()).toBe(1);
    });

    it('tries again by itself, with good signal and nobody touching anything', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        try {
            await messageOutbox.queue(msg('a', '2026-10-13T10:01:00+13:00'));
            sendMessage.mockRejectedValueOnce({ status: 503, message: 'busy' }).mockResolvedValue({});
            await messageOutbox.flush();
            expect(sendMessage).toHaveBeenCalledTimes(1);
            await vi.advanceTimersByTimeAsync(20_000);
            await vi.waitFor(() => expect(sendMessage).toHaveBeenCalledTimes(2));
        } finally {
            vi.useRealTimers();
        }
    });

    it('one written while another is on its way goes out right after it, not at the next retry', async () => {
        let answer: () => void = () => undefined;
        sendMessage.mockImplementationOnce(() => new Promise<object>(resolve => { answer = () => resolve({}); })).mockResolvedValue({});
        const told = vi.fn();
        const stop = messageOutbox.subscribe(told);
        await messageOutbox.queue(msg('a', '2026-10-13T10:01:00+13:00'));
        const first = messageOutbox.flush();
        await vi.waitFor(() => expect(sendMessage).toHaveBeenCalledTimes(1));
        await messageOutbox.queue(msg('b', '2026-10-13T10:02:00+13:00'));
        const second = messageOutbox.flush();
        told.mockClear();
        answer();
        expect(await first).toBe(2);
        await second;
        stop();
        expect(sendMessage.mock.calls.map(c => c[3].id)).toEqual(['a', 'b']);
        expect(await messageOutbox.pendingCount()).toBe(0);
        // La pantalla se entera de cada uno, no solo al final
        expect(told.mock.calls.length).toBeGreaterThanOrEqual(2);
    });

    it('no signal: one written meanwhile does not make one attempt after another, without a rest', async () => {
        let cut: () => void = () => undefined;
        sendMessage.mockImplementationOnce(() => new Promise((_, reject) => { cut = () => reject(new TypeError('Failed to fetch')); })).mockResolvedValue({});
        await messageOutbox.queue(msg('a', '2026-10-13T10:01:00+13:00'));
        const first = messageOutbox.flush();
        await vi.waitFor(() => expect(sendMessage).toHaveBeenCalledTimes(1));
        await messageOutbox.queue(msg('b', '2026-10-13T10:02:00+13:00'));
        const second = messageOutbox.flush();
        cut();
        await Promise.all([first, second]);
        expect(sendMessage).toHaveBeenCalledTimes(1);
        expect(await messageOutbox.flush()).toBe(2);
    });

    it('one message the server cannot take does not hold the others, and in the end it is shown as not sent', async () => {
        await messageOutbox.queue(msg('bad', '2026-10-13T10:01:00+13:00'));
        await messageOutbox.queue(msg('good', '2026-10-13T10:02:00+13:00'));
        sendMessage.mockImplementation(async (_c, _s, _t, { id }: { id: string }) => {
            if (id === 'bad') throw { status: 500, message: 'internal error' };
            return {};
        });
        expect(await messageOutbox.flush()).toBe(1);
        for (let i = 0; i < 60; i++) await messageOutbox.flush();
        const [bad] = await messageOutbox.forConversation('conv-1');
        expect(bad).toMatchObject({ id: 'bad', status: 'failed', failure_reason: 'internal error' });
        // «Reintentar» le da otra tanda completa
        await messageOutbox.retry('bad');
        expect((await messageOutbox.forConversation('conv-1'))[0].status).toBe('pending');
    });

    it('a message refused for good can be deleted by who wrote it', async () => {
        await messageOutbox.queue(msg('a', '2026-10-13T10:01:00+13:00'));
        sendMessage.mockRejectedValue({ status: 403, code: '42501', message: 'row-level security' });
        await messageOutbox.flush();
        const changed = vi.fn();
        const stop = messageOutbox.subscribe(changed);
        await messageOutbox.discard('a');
        stop();
        expect(await messageOutbox.forConversation('conv-1')).toEqual([]);
        // Borrado, no enviado: la pantalla tiene que distinguirlo
        expect(changed).toHaveBeenCalledWith('a');
    });
});
