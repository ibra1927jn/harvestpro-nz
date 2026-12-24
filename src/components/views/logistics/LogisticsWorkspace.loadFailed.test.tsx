/** Logística sin poder leer: ceros, «No bin data available», «No requests found». */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';

const svc = vi.hoisted(() => ({
    fetchLogisticsSummary: vi.fn(), fetchFleet: vi.fn(), fetchBinInventory: vi.fn(),
    fetchTransportRequests: vi.fn(), fetchTransportHistory: vi.fn(),
}));
vi.mock('@/services/logistics-dept.service', async importOriginal => ({ ...(await importOriginal<object>()), ...svc }));
vi.mock('@/services/supabase', () => {
    const ch = { on: () => ch, subscribe: () => ch };
    return { supabase: { auth: { getSession: vi.fn() }, from: vi.fn(), channel: () => ch, removeChannel: vi.fn(), getChannels: vi.fn(() => []) } };
});

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser: { id: 'l1', role: 'logistics' } }) }));

import LogisticsWorkspace, { type LogisticsTabId } from './LogisticsWorkspace';
import { useLogistics } from '@/hooks/useLogistics';

const Page = ({ tab }: { tab: LogisticsTabId }) => <LogisticsWorkspace logistics={useLogistics()} activeTab={tab} onTabChange={vi.fn()} />;
const down = () => Promise.reject(new Error('500'));
const all = [svc.fetchFleet, svc.fetchBinInventory, svc.fetchTransportRequests, svc.fetchTransportHistory];
const summary = { fullBins: 7, emptyBins: 5, activeTractors: 3, pendingRequests: 2, binsInTransit: 1 };
const retry = async () => { await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Retry/ })); await new Promise(r => setTimeout(r, 0)); }); };

beforeEach(() => {
    svc.fetchLogisticsSummary.mockReset().mockResolvedValue(summary);
    for (const f of all) f.mockReset().mockResolvedValue([]);
});

describe('logistics when it could not be read', () => {
    it.each<LogisticsTabId>(['fleet', 'bins', 'requests', 'history'])('%s: could not load instead of empty and zeros', async tab => {
        for (const f of [svc.fetchLogisticsSummary, ...all]) f.mockImplementation(down);
        await act(async () => { render(<Page tab={tab} />); });
        expect(await screen.findByTestId('could-not-load')).toBeInTheDocument();
        expect(screen.queryByText('0')).toBeNull();
        expect(screen.queryByText(/No bin data|No requests found|0 trips|No vehicles/)).toBeNull();
        svc.fetchLogisticsSummary.mockResolvedValue(summary);
        for (const f of all) f.mockResolvedValue([]);
        await retry();
        // La pestaña se descarga aparte: mientras llega, lo anterior sigue en el documento, oculto
        await waitFor(() => expect(screen.queryByTestId('could-not-load')).toBeNull());
        expect(screen.getAllByText('7').length).toBeGreaterThan(0);
    });

    it('bins read but not the summary: the count is that of the list', async () => {
        svc.fetchLogisticsSummary.mockImplementation(down);
        svc.fetchBinInventory.mockResolvedValue([{ id: 'b1', bin_code: 'B-1', status: 'full', db_status: 'full', zone: 'A', fill_percentage: 100, last_scan: new Date().toISOString() }]);
        await act(async () => { render(<Page tab="bins" />); });
        expect(await screen.findByText(/B-1/)).toBeInTheDocument();
        expect(screen.getAllByText('1').length).toBeGreaterThan(0);
        expect(screen.getByTestId('saved-copy')).toBeInTheDocument();
    });

    it('a refresh that fails keeps the list: calm notice, not an alarm', async () => {
        svc.fetchFleet.mockImplementation(down);
        await act(async () => { render(<Page tab="requests" />); });
        expect(await screen.findByText(/No requests/)).toBeInTheDocument();
        svc.fetchTransportRequests.mockImplementation(down);
        await retry();
        expect(screen.getByText(/No requests/)).toBeInTheDocument();
        expect(screen.getByTestId('saved-copy')).toBeInTheDocument();
        expect(screen.queryByRole('alert')).toBeNull();
    });
});
