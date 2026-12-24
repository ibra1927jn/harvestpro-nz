/**
 * Pestañas del runner sin poder leer: «0 bins vacíos, BAJO», «No runners in the
 * orchard», «No open requests», «0 hours». Todo mentira: no se había leído.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';

const svc = vi.hoisted(() => ({
    fetchFleet: vi.fn(), fetchBinInventory: vi.fn(), fetchTransportRequests: vi.fn(),
    createTransportRequest: vi.fn().mockResolvedValue('q'), cancelTransportRequest: vi.fn(),
}));
vi.mock('@/services/logistics-dept.service', () => svc);
vi.mock('@/services/supabase', () => {
    const ch = { on: () => ch, subscribe: () => ch };
    return { supabase: { auth: { getSession: vi.fn() }, from: vi.fn(), channel: () => ch, removeChannel: vi.fn(), getChannels: vi.fn(() => []) } };
});
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser: { id: 'me', orchard_id: 'o1', full_name: 'Rata Runner' } }) }));
const hours = vi.hoisted(() => ({ fetchMyShifts: vi.fn(), requestCorrection: vi.fn() }));
vi.mock('@/services/my-timesheet.service', async importOriginal => ({
    ...(await importOriginal<typeof import('@/services/my-timesheet.service')>()), myTimesheetService: hours,
}));

import LogisticsView from './LogisticsView';
import RunnersView from './RunnersView';
import WarehouseView from './WarehouseView';
import MyTimesheetView from './MyTimesheetView';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { defaultSettings } from '@/stores/slices/settingsSlice';
import { noteSavedCopies } from '@/services/savedCopy';

/** El service worker contestó esta tabla con su copia, sin llegar al servidor */
const servedFromCopy = (table: string, at = Date.now() - 3_600_000) =>
    noteSavedCopies(async () => new Response('[]', { headers: { 'x-hp-stored-at': String(at) } }))(`https://x.supabase.co/rest/v1/${table}`);
const servedByServer = (table: string) => noteSavedCopies(async () => new Response('[]'))(`https://x.supabase.co/rest/v1/${table}`);

const down = () => Promise.reject(new Error('500'));
const flush = () => act(async () => { await new Promise(r => setTimeout(r, 0)); });
const retry = async (i = 0) => { await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: /Retry/ })[i]); }); await flush(); };
const fetchGlobalData = vi.fn().mockResolvedValue(undefined);
const none = { full_bins: 0, empty_bins: 0, in_progress: 0, total: 0, raw: [] };
const runner = { id: 'r1', name: 'Rui', role: 'runner', status: 'active', current_row: 0, check_in: new Date().toISOString() };
const shift = { id: 's1', date: '2026-10-12', orchardId: 'o1', checkIn: '2026-10-12T07:00:00+13:00', checkOut: '2026-10-12T15:30:00+13:00', breakStart: null, breakMinutes: 30, hours: 8, status: 'approved', correctedAt: null, correctionReason: null };

beforeEach(() => {
    vi.clearAllMocks();
    svc.fetchFleet.mockReset().mockResolvedValue([]);
    svc.fetchBinInventory.mockReset().mockResolvedValue([]);
    svc.fetchTransportRequests.mockReset().mockResolvedValue([]);
    hours.fetchMyShifts.mockReset().mockResolvedValue([]);
    useHarvestStore.setState({ orchard: { id: 'o1', total_rows: 3 }, crew: [], bucketRecords: [], fetchGlobalData, loadState: { team: 'ok', bins: 'ok', rows: 'ok', blocks: 'ok', presence: 'ok' } });
});

describe('supply hub', () => {
    it('price of today never read: no made-up $6.50', async () => {
        useHarvestStore.setState({ settings: defaultSettings });
        render(<LogisticsView inventory={none} />);
        await flush();
        expect(screen.getByTestId('runner-price-today')).toHaveTextContent('Price per bucket today: —');
    });

    it.each([[{}], [{ bins: 'failed' as const }]])('bins not read (%o): no zeros, no "low", no "safe"', async loadState => {
        useHarvestStore.setState({ loadState });
        render(<LogisticsView inventory={none} />);
        await flush();
        expect(screen.queryByText('Low')).toBeNull();
        expect(screen.queryByText('Safe Level')).toBeNull();
        expect(screen.queryByText('0', { selector: 'span' })).toBeNull();
        expect(screen.queryByText('00:00:00')).toBeNull();
        // Bins vacíos y tiempo al sol (las cubetas vacías eran una cifra inventada: ya no salen)
        expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(2);
        // Pedir más bins se puede igual: va a la cola
        expect(screen.getByRole('button', { name: /Request Refill/i })).toBeEnabled();
    });

    it('bins read, or the last ones read: the usual', async () => {
        useHarvestStore.setState({ loadState: { bins: 'stale' } });
        render(<LogisticsView inventory={{ ...none, empty_bins: 12 }} />);
        await flush();
        expect(screen.getByText('12')).toBeInTheDocument();
        expect(screen.queryByText('—')).toBeNull();
    });
});

describe('runners in the orchard', () => {
    it('people not read: could not load, not "No runners"', async () => {
        svc.fetchFleet.mockImplementation(down);
        useHarvestStore.setState({ loadState: { team: 'failed' } });
        render(<RunnersView onBack={vi.fn()} />);
        await flush();
        expect(screen.queryByText('No runners in the orchard')).toBeNull();
        expect(screen.queryByText(/^0 in the orchard/)).toBeNull();
        expect(screen.getAllByTestId('could-not-load')).toHaveLength(1);
        await retry();
        expect(fetchGlobalData).toHaveBeenCalled();
        expect(svc.fetchFleet).toHaveBeenCalledTimes(2);
    });

    it('people read but not the vehicles: says so (a driver would look idle)', async () => {
        svc.fetchFleet.mockImplementation(down);
        useHarvestStore.setState({ crew: [runner] as never });
        render(<RunnersView onBack={vi.fn()} />);
        await flush();
        expect(screen.getByText('Rui')).toBeInTheDocument();
        expect(screen.getByRole('alert')).toHaveTextContent('Active vehicles');
        svc.fetchFleet.mockResolvedValue([]);
        await retry();
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('people read but not who is checked in: not "No runners"', async () => {
        useHarvestStore.setState({ crew: [{ ...runner, check_in: undefined }] as never, loadState: { team: 'ok', presence: 'failed' } });
        render(<RunnersView onBack={vi.fn()} />);
        await flush();
        expect(screen.queryByText('No runners in the orchard')).toBeNull();
        expect(screen.getByTestId('could-not-load')).toBeInTheDocument();
    });

    it('nor is a runner who is scanning marked "not clocked in"; says what is missing', async () => {
        const scan = { id: 'b1', scanned_by: 'r1', scanned_at: new Date().toISOString(), row_number: 2 };
        useHarvestStore.setState({ crew: [{ ...runner, check_in: undefined }] as never, bucketRecords: [scan] as never, loadState: { team: 'ok', presence: 'failed' } });
        render(<RunnersView onBack={vi.fn()} />);
        await flush();
        expect(screen.getByTestId('runner-row')).toHaveTextContent('Rui');
        expect(screen.queryByText('not clocked in')).toBeNull();
        expect(screen.getByTestId('could-not-load')).toHaveTextContent('Could not read who is checked in');
    });

    it('vehicles answered with the copy of the service worker: says so', async () => {
        await servedFromCopy('fleet_vehicles');
        render(<RunnersView onBack={vi.fn()} />);
        await flush();
        expect(screen.getByTestId('saved-copy')).toBeInTheDocument();
        await servedByServer('fleet_vehicles');
    });

    it('people from the copy of the service worker, which does not say who is checked in: not "No runners"', async () => {
        useHarvestStore.setState({ crew: [{ ...runner, check_in: undefined }] as never, loadState: { team: 'stale', presence: 'failed' } });
        render(<RunnersView onBack={vi.fn()} />);
        await flush();
        expect(screen.queryByText('No runners in the orchard')).toBeNull();
        expect(screen.getByTestId('could-not-load')).toBeInTheDocument();
    });

    it('people read and the check-ins still on their way: neither "No runners" nor a failure', async () => {
        useHarvestStore.setState({ crew: [{ ...runner, check_in: undefined }] as never, loadState: { team: 'ok' } });
        render(<RunnersView onBack={vi.fn()} />);
        await flush();
        expect(screen.queryByText('No runners in the orchard')).toBeNull();
        expect(screen.queryByTestId('could-not-load')).toBeNull();
    });

    it('vehicles read but the people are the ones kept on the phone: says so', async () => {
        useHarvestStore.setState({ crew: [runner] as never, loadState: { team: 'failed' } });
        render(<RunnersView onBack={vi.fn()} />);
        await flush();
        expect(screen.getByText('Rui')).toBeInTheDocument();
        expect(screen.getByTestId('saved-copy')).toBeInTheDocument();
    });

    it('all read and nobody there: no runners', async () => {
        render(<RunnersView onBack={vi.fn()} />);
        await flush();
        expect(screen.getByText('No runners in the orchard')).toBeInTheDocument();
        expect(screen.queryByRole('alert')).toBeNull();
    });
});

describe('warehouse', () => {
    it('nothing read: no "critical", no "no requests", no "no inventory"', async () => {
        svc.fetchBinInventory.mockImplementation(down);
        svc.fetchTransportRequests.mockImplementation(down);
        useHarvestStore.setState({ loadState: { bins: 'failed' } });
        render(<WarehouseView inventory={none} />);
        await flush();
        expect(screen.queryByText(/critical/i)).toBeNull();
        expect(screen.queryByText(/No open requests/)).toBeNull();
        expect(screen.queryByText('No Warehouse Inventory')).toBeNull();
        expect(screen.queryByText('0')).toBeNull();
        expect(screen.getAllByTestId('could-not-load')).toHaveLength(2);
        svc.fetchBinInventory.mockResolvedValue([]);
        svc.fetchTransportRequests.mockResolvedValue([]);
        await retry();
        expect(screen.getByText(/No open requests/)).toBeInTheDocument();
        expect(screen.getByText('No Warehouse Inventory')).toBeInTheDocument();
        expect(fetchGlobalData).toHaveBeenCalled();
    });

    it('only the requests could not be read: the bins are still there', async () => {
        svc.fetchTransportRequests.mockImplementation(down);
        render(<WarehouseView inventory={none} />);
        await flush();
        expect(screen.getAllByTestId('could-not-load')).toHaveLength(1);
        expect(screen.getByText('No Warehouse Inventory')).toBeInTheDocument();
    });

    it('a refresh that fails keeps what was there, with a calm notice', async () => {
        render(<WarehouseView inventory={none} />);
        await flush();
        svc.fetchTransportRequests.mockImplementation(down);
        await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
        await flush();
        expect(screen.getByTestId('saved-copy')).toBeInTheDocument();
        expect(screen.queryByRole('alert')).toBeNull();
        expect(screen.getByText(/No open requests/)).toBeInTheDocument();
    });
});

describe('my hours', () => {
    it('not read: no zero hours', async () => {
        hours.fetchMyShifts.mockImplementation(down);
        render(<MyTimesheetView />);
        await flush();
        expect(screen.queryByText('0')).toBeNull();
        expect(screen.getAllByText('—')).toHaveLength(2);
        expect(screen.getByText('Could not load your hours')).toBeInTheDocument();
    });

    it('answered with the copy of the service worker: the hours, as the last ones loaded', async () => {
        await servedFromCopy('daily_attendance');
        hours.fetchMyShifts.mockResolvedValue([shift]);
        render(<MyTimesheetView />);
        await flush();
        expect(screen.getByText('8')).toBeInTheDocument();
        expect(screen.getByTestId('saved-copy')).toBeInTheDocument();
        await servedByServer('daily_attendance');
    });

    it('another week that cannot be read does not show the hours of this one', async () => {
        hours.fetchMyShifts.mockResolvedValueOnce([shift]);
        render(<MyTimesheetView />);
        await flush();
        expect(screen.getByText('8')).toBeInTheDocument();
        hours.fetchMyShifts.mockImplementation(down);
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Previous week' })); });
        await flush();
        expect(screen.queryByText('8')).toBeNull();
    });

    it('a late answer of another week is not shown as this one', async () => {
        let late: (v: unknown[]) => void = () => undefined;
        hours.fetchMyShifts.mockImplementationOnce(() => new Promise(r => { late = r; }));
        render(<MyTimesheetView />);
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Previous week' })); });
        await flush();
        await act(async () => { late([shift]); });
        expect(screen.queryAllByTestId('my-shift')).toHaveLength(0);
    });
});
