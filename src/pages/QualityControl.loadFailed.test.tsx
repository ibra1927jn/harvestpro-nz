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
import { noteSavedCopies } from '@/services/savedCopy';

/** El service worker contestó esta tabla con su copia, sin llegar al servidor */
const servedFromCopy = (table: string, at = Date.now() - 3_600_000) =>
    noteSavedCopies(async () => new Response('[]', { headers: { 'x-hp-stored-at': String(at) } }))(`https://x.supabase.co/rest/v1/${table}`);
const servedByServer = (table: string) => noteSavedCopies(async () => new Response('[]'))(`https://x.supabase.co/rest/v1/${table}`);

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

    it('answered with the copy of the service worker: shown as the last ones loaded', async () => {
        await servedFromCopy('qc_inspections');
        repo.range.mockResolvedValue([inspection]);
        await open('history');
        expect(await screen.findByText('Recent Inspections (1)')).toBeInTheDocument();
        expect(screen.getByTestId('saved-copy')).toBeInTheDocument();
        await servedByServer('qc_inspections');
    });

    it('inspect: people not read is not "no pickers"', async () => {
        useHarvestStore.setState({ crew: [], loadState: { team: 'failed' } });
        repo.range.mockResolvedValue([]);
        await open('inspect');
        expect(await screen.findByTestId('could-not-load')).toBeInTheDocument();
        expect(screen.queryByText(/No pickers found/i)).toBeNull();
    });

    it.each([
        ['who is checked in not read', { team: 'ok', presence: 'failed' }, 'could-not-load', '12 BKT'],
        ['only the people kept on the phone', { team: 'failed', presence: 'failed' }, 'saved-copy', '— BKT'],
        ['check-ins still on their way', { team: 'ok' }, null, '12 BKT'],
    ])('inspect, %s: nobody is "Not checked in" and the buckets are not made up', async (_, loadState, notice, buckets) => {
        repo.range.mockResolvedValue([]);
        useHarvestStore.setState({ crew: [{ ...ana, total_buckets_today: 12 }] as never, loadState: loadState as never });
        await open('inspect');
        expect(await screen.findByText('Ana Rua')).toBeInTheDocument();
        expect(screen.queryByText('Not checked in')).toBeNull();
        expect(screen.getByText(buckets)).toBeInTheDocument();
        expect(screen.queryAllByTestId(/could-not-load|saved-copy/).map(e => e.dataset.testid)).toEqual(notice ? [notice] : []);
    });

    it('not even the orchard was read: every tab says so', async () => {
        useHarvestStore.setState({ orchard: null, crew: [], loadState: { team: 'failed' } });
        await open('trends');
        expect(await screen.findByTestId('could-not-load')).toBeInTheDocument();
        await act(async () => { fireEvent.click(screen.getByText('tab-history')); });
        expect(await screen.findByTestId('could-not-load')).toBeInTheDocument();
    });
});
