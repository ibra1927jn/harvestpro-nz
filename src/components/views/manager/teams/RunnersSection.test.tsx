/**
 * RunnersSection — Runners list tests
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { act, render, screen, fireEvent } from '@/test-utils';
import RunnersSection from './RunnersSection';

const runners = [
    { id: 'r1', name: 'Juan Runner', avatar: 'JR', status: 'active', role: 'bucket_runner' } as any,
    { id: 'r2', name: 'Ana Runner', avatar: 'AR', status: 'break', role: 'runner' } as any,
];

describe('RunnersSection', () => {
    const onSelectUser = vi.fn();

    it('renders Runners heading', () => {
        render(<RunnersSection runners={runners} onSelectUser={onSelectUser} />);
        expect(screen.getByText('Runners')).toBeTruthy();
    });

    // «2 active» contaba la plantilla; quién está sale de los fichajes de hoy
    it('counts who is here today, not who is on the roster', () => {
        const here = { ...runners[0], check_in: new Date().toISOString() };
        render(<RunnersSection runners={[here, { ...runners[1], status: 'active' }]} onSelectUser={onSelectUser} />);
        expect(screen.getByText('1/2 in · 0 on break · 0 on leave')).toBeTruthy();
        expect(screen.queryByText(/active/i)).toBeNull();
        expect(screen.getByTestId('presence-r1').textContent).toContain('Clocked in');
        expect(screen.getByTestId('presence-r2').textContent).toContain('Not in today');
    });

    it('renders runner names', () => {
        render(<RunnersSection runners={runners} onSelectUser={onSelectUser} />);
        expect(screen.getByText('Juan Runner')).toBeTruthy();
        expect(screen.getByText('Ana Runner')).toBeTruthy();
    });

    it('calls onSelectUser when runner clicked', () => {
        render(<RunnersSection runners={runners} onSelectUser={onSelectUser} />);
        fireEvent.click(screen.getByText('Juan Runner'));
        expect(onSelectUser).toHaveBeenCalledWith(runners[0]);
    });

    it('shows empty state when no runners', () => {
        render(<RunnersSection runners={[]} onSelectUser={onSelectUser} />);
        expect(screen.getByText('No Bucket Runners Assigned')).toBeTruthy();
    });

    it('renders unlink button when onRemoveUser provided', () => {
        render(<RunnersSection runners={runners} onSelectUser={onSelectUser} onRemoveUser={vi.fn()} />);
        const unlinkBtns = screen.getAllByText('link_off');
        expect(unlinkBtns.length).toBe(2);
    });

    it('offers no unlink for a runner who works in another orchard', () => {
        const people = [{ ...runners[0], orchard_id: 'o1' }, { ...runners[1], status: 'active', orchard_id: 'o2' }];
        render(<RunnersSection runners={people} onSelectUser={onSelectUser} onRemoveUser={vi.fn()} orchardId="o1" />);
        expect(screen.getAllByText('link_off')).toHaveLength(1);
        expect(screen.getByText('Ana Runner')).toBeTruthy();
    });

    it('a double tap on unlink never does it on its own: it asks, with the name', async () => {
        const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
        const onRemoveUser = vi.fn().mockResolvedValue(undefined);
        render(<RunnersSection runners={runners} onSelectUser={onSelectUser} onRemoveUser={onRemoveUser} />);
        const button = () => screen.getAllByText('link_off')[0];
        fireEvent.click(button());
        fireEvent.click(button());
        expect(ask).toHaveBeenCalledWith(expect.stringContaining('Juan Runner'));
        expect(onRemoveUser).not.toHaveBeenCalled();

        ask.mockReturnValue(true);
        await act(async () => { fireEvent.click(button()); });
        expect(onRemoveUser).toHaveBeenCalledWith('r1');
        ask.mockRestore();
    });
});
