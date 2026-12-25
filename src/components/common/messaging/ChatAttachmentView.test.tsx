/**
 * Fotos, PDF y notas de voz del chat con mala señal: se vuelven a pedir solos, una foto se
 * baja una sola vez, y un PDF se abre siempre con un enlace que vale (caducan a la hora).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { chatAttachmentsService } from '@/services/chat-attachments.service';
import { installPhotos, signedIn } from '@/test/fakePhotos';
import ChatAttachmentView from './ChatAttachmentView';

type Message = React.ComponentProps<typeof ChatAttachmentView>['message'];
const show = (over: Partial<Message>) =>
    render(<ChatAttachmentView isMe={false} message={{ attachment_path: 'c1/m1.jpg', attachment_type: 'image', attachment_name: 'Row 4', ...over }} />);
const settle = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const photo = () => screen.queryByRole('img', { name: 'Row 4' });

// Con el enlace firmado, distinto cada vez, la caché del navegador nunca la reconocía
describe('a photo already seen', () => {
    afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

    it('is not downloaded again when the app is opened again', async () => {
        signedIn('me');
        const { download } = installPhotos();
        const links = new Set<string>();
        for (let opening = 0; opening < 3; opening++) {
            chatAttachmentsService._clearCache();
            const { unmount } = show({});
            const src = (await screen.findByRole('img', { name: 'Row 4' })).getAttribute('src') ?? '';
            if (src.startsWith('https:')) links.add(src);
            unmount();
        }
        expect(download.mock.calls.length + links.size).toBe(1);
    });

    it('is downloaded when somebody stops to look at it, not while the list runs past it', async () => {
        vi.useFakeTimers();
        let onScreen = (_: boolean): void => undefined;
        vi.stubGlobal('IntersectionObserver', class {
            constructor(tell: (entries: { isIntersecting: boolean }[]) => void) { onScreen = isIntersecting => act(() => tell([{ isIntersecting }])); }
            observe() { /* lo decide el test */ }
            disconnect() { /* nada */ }
        });
        try {
            const { download } = installPhotos();
            show({});
            onScreen(true);
            await settle(100);
            onScreen(false);
            await settle(10_000);
            expect(download).not.toHaveBeenCalled();
            onScreen(true);
            await settle(1_000);
            expect(download).toHaveBeenCalledTimes(1);
            expect(photo()).not.toBeNull();
        } finally {
            vi.useRealTimers();
        }
    });
});

describe('ChatAttachmentView', () => {
    let sign: ReturnType<typeof vi.spyOn<typeof chatAttachmentsService, 'signedUrl'>>;
    beforeEach(() => {
        vi.useFakeTimers();
        sign = vi.spyOn(chatAttachmentsService, 'signedUrl');
    });
    afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

    it('a photo that was cut appears when the signal is back', async () => {
        const { download } = installPhotos();
        download.mockRejectedValueOnce(new TypeError('Failed to fetch'));
        vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
        show({});
        await settle(600_000);
        expect(photo()).toBeNull();
        expect(download).toHaveBeenCalledTimes(1);
        vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
        act(() => { window.dispatchEvent(new Event('online')); });
        await settle();
        expect(photo()).toHaveAttribute('src', expect.stringMatching(/^blob:/));
    });

    it('with a signal that never says it was lost, it asks again by itself, and not for ever', async () => {
        const { download } = installPhotos();
        download.mockResolvedValueOnce({ data: null, error: { message: 'timeout' } });
        const { unmount } = show({});
        await settle(5_000);
        expect(photo()).not.toBeNull();
        unmount();
        download.mockClear();
        download.mockResolvedValue({ data: null, error: { message: 'timeout' } });
        show({ attachment_path: 'c1/m2.jpg' });
        await settle(3 * 3_600_000);
        expect(download.mock.calls.length).toBeLessThanOrEqual(6);
    });

    it('a photo that cannot be drawn is downloaded again, not taken from the phone', async () => {
        signedIn('me');
        const { download } = installPhotos();
        show({});
        await settle();
        fireEvent.error(photo()!);
        expect(photo()).toBeNull();
        await settle(5_000);
        expect(download).toHaveBeenCalledTimes(2);
        expect(photo()).not.toBeNull();
    });

    it('a voice note, the same', async () => {
        sign.mockResolvedValueOnce(null).mockResolvedValue('https://x/voice');
        const { container } = show({ attachment_type: 'audio', attachment_path: 'c1/m1.webm' });
        await settle(5_000);
        expect(container.querySelector('audio')).toHaveAttribute('src', 'https://x/voice');
    });

    describe('PDF', () => {
        const pdf = { attachment_type: 'pdf' as const, attachment_path: 'c1/m1.pdf', attachment_name: 'Map.pdf' };
        const touch = () => fireEvent.click(screen.getByText('Map.pdf'));

        it('opened an hour later: with a link asked for on the touch', async () => {
            const tab = { opener: window, location: { href: '' }, close: vi.fn() };
            const open = vi.spyOn(window, 'open').mockReturnValue(tab as never);
            sign.mockResolvedValueOnce('https://x/old').mockResolvedValue('https://x/new');
            show(pdf);
            await settle(3_600_000);
            touch();
            expect(open).toHaveBeenCalledWith('', '_blank');
            await settle();
            expect(tab.location.href).toBe('https://x/new');
        });

        it('says it when there is no signal, and when the browser blocks the tab', async () => {
            const tab = { opener: window, location: { href: '' }, close: vi.fn() };
            const open = vi.spyOn(window, 'open').mockReturnValue(tab as never);
            sign.mockResolvedValue(null);
            show(pdf);
            await settle();
            touch();
            await settle();
            expect(tab.close).toHaveBeenCalled();
            expect(screen.getByRole('alert')).toHaveTextContent("Couldn't open the PDF");
            open.mockReturnValue(null);
            touch();
            await settle();
            expect(screen.getByRole('alert')).toHaveTextContent(/blocked/);
        });
    });
});
