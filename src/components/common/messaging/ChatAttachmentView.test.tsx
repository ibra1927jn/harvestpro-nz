/**
 * Fotos, PDF y notas de voz del chat con mala señal: el enlace se vuelve a pedir solo,
 * y un PDF se abre siempre con un enlace que vale (caducan a la hora).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { chatAttachmentsService } from '@/services/chat-attachments.service';
import ChatAttachmentView from './ChatAttachmentView';

type Message = React.ComponentProps<typeof ChatAttachmentView>['message'];
const show = (over: Partial<Message>) =>
    render(<ChatAttachmentView isMe={false} message={{ attachment_path: 'c1/m1.jpg', attachment_type: 'image', attachment_name: 'Row 4', ...over }} />);
const settle = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const photo = () => screen.queryByRole('img', { name: 'Row 4' });

describe('ChatAttachmentView', () => {
    let sign: ReturnType<typeof vi.spyOn<typeof chatAttachmentsService, 'signedUrl'>>;
    beforeEach(() => {
        vi.useFakeTimers();
        sign = vi.spyOn(chatAttachmentsService, 'signedUrl');
    });
    afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

    it('a photo whose link was cut appears when the signal is back', async () => {
        sign.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue('https://x/1');
        vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
        show({});
        await settle(600_000);
        expect(photo()).toBeNull();
        expect(sign).toHaveBeenCalledTimes(1);
        vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
        act(() => { window.dispatchEvent(new Event('online')); });
        await settle();
        expect(photo()).toHaveAttribute('src', 'https://x/1');
    });

    it('with a signal that never says it was lost, it asks again by itself, and not for ever', async () => {
        sign.mockResolvedValueOnce(null).mockResolvedValue('https://x/1');
        const { unmount } = show({});
        await settle(5_000);
        expect(photo()).not.toBeNull();
        unmount();
        sign.mockClear();
        sign.mockResolvedValue(null);
        show({});
        await settle(3 * 3_600_000);
        expect(sign.mock.calls.length).toBeLessThanOrEqual(6);
    });

    it('a photo that does not load gets a new link, not the saved one', async () => {
        sign.mockResolvedValueOnce('https://x/old').mockResolvedValue('https://x/new');
        show({});
        await settle();
        fireEvent.error(photo()!);
        await settle(5_000);
        expect(sign).toHaveBeenLastCalledWith('c1/m1.jpg', true);
        expect(photo()).toHaveAttribute('src', 'https://x/new');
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
