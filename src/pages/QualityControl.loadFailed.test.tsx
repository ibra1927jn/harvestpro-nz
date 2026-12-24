/**
 * QC con todo caído: «No pickers found», «No inspections found», tendencias a 0 %.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';

const repo = vi.hoisted(() => ({ range: vi.fn() }));
vi.mock('@/repositories/qc.repository', () => ({ qcRepository: { getByOrchardAndDateRange: repo.range } }));
vi.mock('@/services/supabase', () => ({
    supabase: { auth: { getSession: vi.fn() }, from: vi.fn(), channel: vi.fn(), removeChannel: vi.fn(), getChannels: vi.fn(() => []) },
}));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser: { id: 'qc1', full_name: 'Q', role: 'qc_inspector' } }) }));
vi.mock('@/context/MessagingContext', () => ({ useMessaging: () => ({ unreadCount: 0 }) }));
vi.mock('@/components/common/messaging/ChatTabView', () => ({ default: () => null }));
vi.mock('@/hooks/usePhotoCapture', () => ({ usePhotoCapture: () => ({ clearPhoto: vi.fn(), capturePhoto: vi.fn() }) }));
vi.mock('@/components/common/ResponsiveLayout', () => ({
    default: ({ children, onTabChange }: { children: React.ReactNode; onTabChange: (id: string) => void }) => (
        <>{['inspect', 'history', 'stats', 'trends'].map(id => <button key={id} onClick={() => onTabChange(id)}>{`tab-${id}`}</button>)}{children}</>
    ),
}));

import QualityControl from './QualityControl';
import { useHarvestStore } from '@/stores/useHarvestStore';

const ana = { id: 'p1', name: 'Ana Rua', role: 'picker', status: 'active', picker_id: 'P-1', current_row: 3 };
const inspection = { id: 'i1', picker_id: 'p1', grade: 'A', created_at: new Date().toISOString() };
const open = async (tab?: string) => {
    render(<QualityControl />);
    const button = await screen.findByText(`tab-${tab ?? 'inspect'}`);
    await act(async () => { fireEvent.click(button); });
};

beforeEach(() => {
    repo.range.mockReset().mockRejectedValue(new Error('500'));
    useHarvestStore.setState({ orchard: { id: 'o1' }, crew: [ana] as never, loadState: { team: 'ok' } });
});

describe('QC when it could not be read', () => {
    it.each([
        ['history', /No inspections found/],
        ['stats', /Will show|No data|No inspections/],
        ['trends', /0%/],
    ])('%s: could not load, with retry', async (tab, wrong) => {
        await open(tab);
        expect(await screen.findByTestId('could-not-load')).toBeInTheDocument();
        expect(screen.queryByText(wrong)).toBeNull();
        repo.range.mockResolvedValue([inspection]);
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Retry/ })); });
        expect((await screen.findAllByText(tab === 'history' ? 'Recent Inspections (1)' : /100%/)).length).toBeGreaterThan(0);
        expect(screen.queryByTestId('could-not-load')).toBeNull();
    });

    it('read and empty is still empty', async () => {
        repo.range.mockResolvedValue([]);
        await open('history');
        expect(await screen.findByText('No inspections found')).toBeInTheDocument();
        expect(screen.queryByTestId('could-not-load')).toBeNull();
    });

    it('inspect: the people can still be inspected; the grades of today are not shown as zero', async () => {
        await open('inspect');
        expect(await screen.findByText('Ana Rua')).toBeInTheDocument();
        expect(screen.getByTestId('could-not-load')).toBeInTheDocument();
    });

    it('inspect: people not read is not "no pickers"', async () => {
        useHarvestStore.setState({ crew: [], loadState: { team: 'failed' } });
        repo.range.mockResolvedValue([]);
        await open('inspect');
        expect(await screen.findByTestId('could-not-load')).toBeInTheDocument();
        expect(screen.queryByText(/No pickers found/i)).toBeNull();
    });

    it('not even the orchard was read: every tab says so', async () => {
        useHarvestStore.setState({ orchard: null, crew: [], loadState: { team: 'failed' } });
        await open('trends');
        expect(await screen.findByTestId('could-not-load')).toBeInTheDocument();
        await act(async () => { fireEvent.click(screen.getByText('tab-history')); });
        expect(await screen.findByTestId('could-not-load')).toBeInTheDocument();
    });
});
