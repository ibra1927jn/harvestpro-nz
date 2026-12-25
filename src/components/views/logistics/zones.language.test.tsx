/** Logística en español enseñaba «Zona Row 12», «Zona Unassigned», «No driver» y las notas de la app en inglés. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { I18nProvider, loadLocale, setCurrentLocale, type Locale } from '@/i18n';
import type { BinInventory, Tractor, TransportLog, TransportRequest } from '@/services/logistics-dept.service';
import BinsTab from './BinsTab';
import FleetTab from './FleetTab';
import HistoryTab from './HistoryTab';
import RequestsTab from './RequestsTab';

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ appUser: { id: 'u1' } }) }));

const AT = '2026-10-23T10:00:00+13:00';
const tractor: Tractor = {
    id: 't1', name: 'Alpha', type: 'tractor', zone: '', driver_name: '', status: 'idle',
    load_status: 'empty', bins_loaded: 0, max_capacity: 8, last_update: AT,
};
const request = (id: string, zone: string, notes?: string): TransportRequest => ({
    id, zone, notes, requested_by: 'u2', requester_name: 'Ana', bins_count: 2, priority: 'normal', status: 'pending', created_at: AT, updated_at: AT,
});
const requests = [
    request('r1', 'Row 12', 'Empty bins requested from runner app'),
    request('r2', 'Warehouse', 'Full bins at the warehouse need a pickup'),
    request('r3', 'B2', 'Careful with the mud'),
];
const inLocale = async (locale: Locale, ui: React.ReactElement) => {
    await loadLocale(locale);
    setCurrentLocale(locale);
    return render(<I18nProvider>{ui}</I18nProvider>);
};

describe('zones, drivers and notes in the language of Logistics', () => {
    beforeEach(() => { vi.spyOn(window, 'confirm').mockReturnValue(false); });
    afterEach(() => { setCurrentLocale('en'); vi.restoreAllMocks(); });

    it('a vehicle without driver or zone says so, and its driver box opens empty', async () => {
        const save = vi.fn();
        await inLocale('es', <FleetTab tractors={[tractor]} onUpdateTractor={save} />);
        expect(screen.getByText('Sin zona')).toBeInTheDocument();
        fireEvent.click(screen.getByText('Asignar conductor...'));
        const box = document.activeElement as HTMLInputElement;
        expect(box).toHaveValue('');
        fireEvent.blur(box);
        expect(save).not.toHaveBeenCalled();
    });

    it('who can only look reads «no driver», not an order to assign one', async () => {
        await inLocale('fr', <FleetTab tractors={[tractor]} readOnly />);
        expect(screen.getByText('Sans chauffeur')).toBeInTheDocument();
        expect(screen.getByText('Sans zone')).toBeInTheDocument();
    });

    it('requests: the row, the warehouse and the notes of the app; what a person wrote stays as it is', async () => {
        await inLocale('es', <RequestsTab requests={requests} tractors={[]} />);
        for (const text of ['Fila 12', 'Almacén', 'Zona B2', 'Pide bins vacíos', 'Bins llenos por recoger en el almacén', 'Careful with the mud']) {
            expect(screen.getByText(text)).toBeInTheDocument();
        }
        fireEvent.click(screen.getAllByRole('button', { name: /cancelar/i })[0]);
        expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining('Fila 12'));
        fireEvent.change(screen.getByPlaceholderText(/Buscar por zona/), { target: { value: 'fila 12' } });
        expect(screen.queryByText('Zona B2')).toBeNull();
        expect(screen.getByText('Fila 12')).toBeInTheDocument();
    });

    it('history: from the row to the warehouse, and a vehicle that no longer exists', async () => {
        const log: TransportLog = {
            id: 'l1', tractor_id: '', tractor_name: '', driver_name: '', requested_by: 'u2', requester_name: 'Ana',
            from_zone: 'Row 12', to_zone: 'Warehouse', bins_count: 2, started_at: AT, completed_at: AT, duration_minutes: 9,
        };
        const { container } = await inLocale('fr', <HistoryTab history={[log]} />);
        for (const text of ['Rang 12', 'Entrepôt', 'Inconnu']) expect(within(container).getByText(text)).toBeInTheDocument();
    });

    it('a bin nobody has placed has no zone (it said A1)', async () => {
        const bin: BinInventory = { id: 'b1', bin_code: 'BIN-7', status: 'full', zone: '', fill_percentage: 100, last_scan: AT, db_status: 'full' };
        const summary = { fullBins: 1, emptyBins: 0, activeTractors: 0, pendingRequests: 0, binsInTransit: 0 };
        await inLocale('es', <BinsTab bins={[bin]} summary={summary} />);
        expect(screen.getByText('Sin zona')).toBeInTheDocument();
    });
});
