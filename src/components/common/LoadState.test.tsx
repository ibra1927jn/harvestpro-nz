/**
 * LoadState — «no se ha podido leer» no es «no hay nada»: se dice y se puede reintentar.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import { CouldNotLoad, SavedCopyNotice } from './LoadState';

describe('LoadState', () => {
    it('says it could not be loaded, that it may not be empty, and tries again', async () => {
        const onRetry = vi.fn().mockResolvedValue(undefined);
        render(<CouldNotLoad onRetry={onRetry} />);
        expect(screen.getByRole('alert')).toHaveTextContent('Could not load this');
        expect(screen.getByRole('alert')).toHaveTextContent('There may be data');
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Retry/ })); });
        expect(onRetry).toHaveBeenCalledTimes(1);
    });

    it('while it tries again it says so and does not ask twice', async () => {
        let finish: () => void = () => undefined;
        const onRetry = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
        render(<CouldNotLoad onRetry={onRetry} />);
        fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
        const button = await screen.findByRole('button', { name: /Loading/ });
        fireEvent.click(button);
        expect(onRetry).toHaveBeenCalledTimes(1);
        await act(async () => { finish(); });
        expect(screen.getByRole('button', { name: /Retry/ })).toBeTruthy();
    });

    it('a saved copy is a calm notice, never an alarm', async () => {
        const onRetry = vi.fn().mockRejectedValue(new Error('still down'));
        render(<SavedCopyNotice onRetry={onRetry} />);
        expect(screen.queryByRole('alert')).toBeNull();
        expect(screen.getByRole('status')).toHaveTextContent('Showing the last data loaded');
        // Si vuelve a fallar, se puede volver a intentar
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Retry' })); });
        expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
    });
});
