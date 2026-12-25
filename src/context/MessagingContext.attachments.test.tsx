/**
 * MessagingContext — adjuntos (con y sin red), gestionar un grupo y silenciar.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
    sendMessage: vi.fn(),
    updateConversation: vi.fn(),
    setMuted: vi.fn(),
    upload: vi.fn(),
}));

vi.mock('@/services/supabase', () => ({
    supabase: {
        auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } }, error: null }) },
        channel: vi.fn().mockReturnValue({ on: vi.fn().mockReturnThis(), subscribe: vi.fn() }),
        removeChannel: vi.fn(),
    },
}));
vi.mock('@/repositories/messaging.repository', () => ({
    messagingRepository: {
        sendMessage: mocks.sendMessage,
        updateConversation: mocks.updateConversation,
        setMuted: mocks.setMuted,
        getUnreadCounts: vi.fn().mockResolvedValue({}),
    },
}));
vi.mock('@/services/chat-attachments.service', async importOriginal => ({
    ...(await importOriginal<typeof import('@/services/chat-attachments.service')>()),
    chatAttachmentsService: { upload: mocks.upload },
}));

import { MessagingProvider, useMessaging } from './MessagingContext';
import { db } from '@/services/db';
import { messageOutbox } from '@/services/message-outbox.service';
import { pendingFiles, PENDING_FILES_MAX_BYTES } from '@/services/pending-uploads.service';

const wrapper = ({ children }: { children: React.ReactNode }) => <MessagingProvider>{children}</MessagingProvider>;
const setOnline = (v: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v });
/** Lo que espera en el móvil para esta conversación */
const waiting = () => messageOutbox.forConversation('conv-1');
const photo = () => ({ blob: new Blob(['jpegbytes'], { type: 'image/jpeg' }), type: 'image' as const, mime: 'image/jpeg', ext: 'jpg', name: 'row 4.jpg' });

beforeEach(async () => {
    Object.values(mocks).forEach(m => m.mockReset());
    await db.pending_files.clear();
    await db.message_queue.clear();
    setOnline(true);
});

async function ready() {
    const { result } = renderHook(() => useMessaging(), { wrapper });
    act(() => result.current.setUserId('u1'));
    return result;
}

describe('sendAttachment', () => {
    it('online: uploads into the conversation folder, saves the message with the attachment and frees the phone', async () => {
        mocks.upload.mockResolvedValue(undefined);
        mocks.sendMessage.mockResolvedValue({});
        const r = await ready();
        let res: Awaited<ReturnType<typeof r.current.sendAttachment>> | undefined;
        await act(async () => { res = await r.current.sendAttachment('conv-1', { ...photo(), caption: ' look ' }); });
        await vi.waitFor(() => expect(mocks.sendMessage).toHaveBeenCalled());

        const path = mocks.upload.mock.calls[0][0] as string;
        expect(path).toMatch(/^conv-1\/[0-9a-f-]{36}\.jpg$/);
        expect(mocks.sendMessage).toHaveBeenCalledWith('conv-1', 'u1', 'look', expect.objectContaining({
            id: res?.message?.id,
            attachment: { path, type: 'image', name: 'row 4.jpg', size: 9 },
        }));
        expect(res?.error).toBeUndefined();
        expect(res?.message?.attachment_path).toBe(path);
        await vi.waitFor(async () => expect(await waiting()).toEqual([]));
        expect(await db.pending_files.count()).toBe(0);
    });

    // Android cierra la app con la subida a medias: antes no quedaba nada
    it('the photo and its message are on the phone before the upload starts', async () => {
        const stored: Array<[boolean, number]> = [];
        mocks.upload.mockImplementation(async (path: string) => {
            const id = path.slice('conv-1/'.length, -'.jpg'.length);
            stored.push([await pendingFiles.has(id), (await waiting()).length]);
            throw new TypeError('Failed to fetch');
        });
        const r = await ready();
        await act(async () => { await r.current.sendAttachment('conv-1', photo()); });
        await vi.waitFor(() => expect(stored).toEqual([[true, 1]]));
    });

    it('offline: keeps the file encrypted on the phone and queues the message as sending', async () => {
        setOnline(false);
        const r = await ready();
        let res: Awaited<ReturnType<typeof r.current.sendAttachment>> | undefined;
        await act(async () => {
            res = await r.current.sendAttachment('conv-1', { blob: new Blob(['opus'], { type: 'audio/webm' }), type: 'audio', mime: 'audio/webm', ext: 'webm', durationMs: 4200.4 });
        });

        expect(mocks.upload).not.toHaveBeenCalled();
        const id = res!.message!.id;
        expect(res?.message).toMatchObject({ delivery: 'pending', attachment_type: 'audio', duration_ms: 4200, local_file_id: id });
        expect(await pendingFiles.has(id)).toBe(true);
        expect((await db.pending_files.get(id))?.iv).toBeTruthy();
        expect(await waiting()).toEqual([expect.objectContaining({
            id, recipient_id: 'conv-1', content: '', status: 'pending',
            upload: expect.objectContaining({ file_id: id, path: `conv-1/${id}.webm`, type: 'audio', mime: 'audio/webm', duration_ms: 4200 }),
        })]);
    });

    it('online but the upload fails: it stays waiting (with the same id) to be tried again', async () => {
        mocks.upload.mockRejectedValue(new Error('500 Internal'));
        const r = await ready();
        let res: Awaited<ReturnType<typeof r.current.sendAttachment>> | undefined;
        await act(async () => { res = await r.current.sendAttachment('conv-1', photo()); });
        await vi.waitFor(() => expect(mocks.upload).toHaveBeenCalled());
        expect(res?.message?.delivery).toBe('pending');
        expect(await waiting()).toEqual([expect.objectContaining({ id: res?.message?.id, status: 'pending' })]);
    });

    const fillPhone = () => db.pending_files.put({ id: 'big', kind: 'chat', mime: 'application/pdf', size: PENDING_FILES_MAX_BYTES, iv: null, data: new ArrayBuffer(1), created_at: 0 });

    it('says when the offline queue is full instead of losing the file', async () => {
        setOnline(false);
        await fillPhone();
        const r = await ready();
        let res: Awaited<ReturnType<typeof r.current.sendAttachment>> | undefined;
        await act(async () => { res = await r.current.sendAttachment('conv-1', photo()); });
        expect(res).toEqual({ message: null, error: 'queue_full' });
        expect(await waiting()).toEqual([]);
    });

    it('the queue is full but there is signal: the photo goes straight to the server', async () => {
        await fillPhone();
        mocks.upload.mockResolvedValue(undefined);
        mocks.sendMessage.mockImplementation(async (_c, _s, content, opts) => ({ id: opts.id, content, attachment_path: opts.attachment.path }));
        const r = await ready();
        let res: Awaited<ReturnType<typeof r.current.sendAttachment>> | undefined;
        await act(async () => { res = await r.current.sendAttachment('conv-1', photo()); });
        expect(res?.error).toBeUndefined();
        expect(res?.message).toMatchObject({ attachment_path: mocks.upload.mock.calls[0][0] });
        expect(res?.message?.delivery).toBeUndefined();
    });

    it('a photo is never left on the phone without its message', async () => {
        setOnline(false);
        const put = vi.spyOn(db.message_queue, 'put').mockRejectedValue(new Error('disk'));
        const r = await ready();
        let res: Awaited<ReturnType<typeof r.current.sendAttachment>> | undefined;
        await act(async () => { res = await r.current.sendAttachment('conv-1', photo()); });
        put.mockRestore();
        expect(res).toEqual({ message: null, error: 'failed' });
        expect(await db.pending_files.count()).toBe(0);
    });

    it('refuses files over 10 MB', async () => {
        const r = await ready();
        const blob = new Blob(['x']);
        Object.defineProperty(blob, 'size', { value: 10 * 1024 * 1024 + 1 });
        let res: Awaited<ReturnType<typeof r.current.sendAttachment>> | undefined;
        await act(async () => { res = await r.current.sendAttachment('conv-1', { ...photo(), blob }); });
        expect(res?.error).toBe('too_large');
    });
});

describe('group and mute', () => {
    it('updateConversation calls the RPC and reports failure', async () => {
        mocks.updateConversation.mockResolvedValueOnce({ id: 'g1', name: 'New', type: 'group', participant_ids: ['u1', 'u2'], created_by: 'u1' });
        const r = await ready();
        let ok: boolean | undefined;
        await act(async () => { ok = await r.current.updateConversation('g1', { name: 'New' }); });
        expect(ok).toBe(true);
        expect(mocks.updateConversation).toHaveBeenCalledWith('g1', { name: 'New' });

        mocks.updateConversation.mockRejectedValueOnce({ code: '42501' });
        await act(async () => { ok = await r.current.updateConversation('g1', { remove: ['u2'] }); });
        expect(ok).toBe(false);
    });

    it('setConversationMuted saves it for me', async () => {
        mocks.setMuted.mockResolvedValue(undefined);
        const r = await ready();
        let ok: boolean | undefined;
        await act(async () => { ok = await r.current.setConversationMuted('g1', true); });
        expect(ok).toBe(true);
        expect(mocks.setMuted).toHaveBeenCalledWith('g1', true);
    });
});
