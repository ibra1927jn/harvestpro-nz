/**
 * La logística del manager con los hooks de verdad: una sola escucha en vivo.
 * Con dos canales iguales el servidor cierra los dos («mismatch between server
 * and client bindings») y la pantalla no se actualizaba sola nunca.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider } from '@/i18n';

const channel = vi.hoisted(() => {
    const ch = { on: vi.fn(), subscribe: vi.fn() };
    ch.on.mockReturnValue(ch);
    ch.subscribe.mockReturnValue(ch);
    return ch;
});
const open = vi.hoisted(() => vi.fn());
vi.mock('@/services/supabase', () => ({ supabase: { channel: open, removeChannel: vi.fn() } }));

const svc = vi.hoisted(() => ({
    fetchLogisticsSummary: vi.fn(), fetchFleet: vi.fn(), fetchBinInventory: vi.fn(),
    fetchTransportRequests: vi.fn(), fetchTransportHistory: vi.fn(),
}));
vi.mock('@/services/logistics-dept.service', () => svc);
vi.mock('@/components/views/logistics/RequestsTab', () => ({ default: () => <div data-testid="tab-requests" /> }));

import LogisticsView from './LogisticsView';

describe('LogisticsView con datos en vivo', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        open.mockReturnValue(channel);
        svc.fetchLogisticsSummary.mockResolvedValue({ fullBins: 0, emptyBins: 0, activeTractors: 0, pendingRequests: 0, binsInTransit: 0 });
        for (const f of [svc.fetchFleet, svc.fetchBinInventory, svc.fetchTransportRequests, svc.fetchTransportHistory]) f.mockResolvedValue([]);
    });

    it('abre un solo canal y pide los datos una sola vez', async () => {
        render(<I18nProvider><LogisticsView /></I18nProvider>);
        expect(await screen.findByTestId('tab-requests')).toBeInTheDocument();
        expect(open).toHaveBeenCalledTimes(1);
        expect(svc.fetchTransportRequests).toHaveBeenCalledTimes(1);
        expect(svc.fetchFleet).toHaveBeenCalledTimes(1);
    });

    it('sin cobertura avisa de que lo que se ve no está al día', async () => {
        svc.fetchTransportRequests.mockRejectedValue(new TypeError('Failed to fetch'));
        render(<I18nProvider><LogisticsView /></I18nProvider>);
        expect(await screen.findByText(/Could not refresh logistics/)).toBeInTheDocument();
        // El resumen saldría de una lista vacía: «va al día», «sin recogidas aún»
        expect(screen.queryByRole('status')).toBeNull();
        expect(screen.queryByText('No pickups yet')).toBeNull();
        svc.fetchTransportRequests.mockResolvedValue([]);
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        expect(await screen.findByText('No pickup requests today')).toBeInTheDocument();
    });
});
