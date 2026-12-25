/**
 * Palabras que pone la app cuando falta un dato. Salían en el idioma del código: una fila sin
 * variedad era «Desconocida» (también en inglés y en francés) o «Unknown», y un huerto sin leer, «Orchard».
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider, loadLocale, setCurrentLocale, type Locale } from '@/i18n';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { orchardMapRepository } from '@/repositories/orchard-map.repository';
import OrchardMapView from '@/components/views/manager/OrchardMapView';
import RowAssignmentModal from '@/components/views/manager/RowAssignmentModal';
import InsightsView from '@/components/views/manager/InsightsView';
import { PayWeekDetail } from '@/components/views/payroll/PayWeekDetail';
import { varietiesOfRows } from '@/hooks/useSettings';

vi.mock('@/repositories/pay-rates.repository', () => ({ loadOrchardNames: vi.fn().mockResolvedValue({}) }));
vi.mock('@/components/views/manager/CostAnalyticsView', () => ({ default: () => null }));

const inLocale = async (locale: Locale, ui: React.ReactElement) => {
    await loadLocale(locale);
    setCurrentLocale(locale);
    return render(<I18nProvider>{ui}</I18nProvider>);
};
const page = () => document.body.textContent ?? '';

/** Un bloque de tres filas: una sin variedad, otra con la que pone la base («Unknown») y otra con la suya */
const readBlocks = async () => {
    vi.spyOn(orchardMapRepository, 'getActiveSeason').mockResolvedValue({ data: [{ id: 's1', name: '2026' }], error: null } as never);
    vi.spyOn(orchardMapRepository, 'getBlocks').mockResolvedValue({
        data: [{ id: 'b1', name: 'North', total_rows: 3, start_row: 1, color_code: null, status: 'active' }], error: null,
    } as never);
    vi.spyOn(orchardMapRepository, 'getBlockRows').mockResolvedValue({
        data: [null, 'Unknown', 'Gala'].map((variety, i) => ({ block_id: 'b1', row_number: i + 1, variety, target_buckets: 10 })), error: null,
    } as never);
    await act(() => useHarvestStore.getState().fetchBlocks('o1'));
};

describe('words for what is missing', () => {
    beforeEach(() => useHarvestStore.setState({
        orchard: { id: 'o1', name: 'Sunrise' }, crew: [], bucketRecords: [], orchardBlocks: [], rowAssignments: [], rowTargets: {},
        selectedBlockId: null, selectedVariety: 'ALL', dataStatus: 'ok', blocksStatus: 'ok', loadState: {},
    }));
    afterEach(() => { setCurrentLocale('en'); vi.restoreAllMocks(); });

    it.each<[Locale, string, string]>([
        ['en', 'No variety', '1 variety'], ['es', 'Sin variedad', '1 variedad'], ['fr', 'Sans variété', '1 variété'],
    ])('rows without a variety on the map, in %s', async (locale, none, one) => {
        await readBlocks();
        await inLocale(locale, <OrchardMapView crew={[]} bucketRecords={[]} />);
        // Una sola etiqueta para las dos filas sin variedad
        expect(screen.getAllByText(none)).toHaveLength(1);
        fireEvent.click(screen.getByText('North'));
        expect(screen.getByText(one)).toBeInTheDocument();
        expect(page()).toContain(`${none} (2)`);
        expect(page()).not.toMatch(/Unknown|Desconocida/);
    });

    it('the filter of those rows still works', async () => {
        await readBlocks();
        await inLocale('es', <OrchardMapView crew={[]} bucketRecords={[]} />);
        fireEvent.click(screen.getByText('North'));
        fireEvent.click(screen.getByText(/Sin variedad \(2\)/));
        expect(screen.getByText('R1')).toBeInTheDocument();
        expect(screen.getByText('R2')).toBeInTheDocument();
        expect(screen.queryByText('R3')).toBeNull();
    });

    it('is not one of the varieties of the orchard', () => {
        expect(varietiesOfRows([{ rowVarieties: { 1: 'Unknown', 2: 'Desconocida', 3: 'Gala' } }])).toEqual(['Gala']);
    });

    it('in the pay detail', async () => {
        await inLocale('es', <PayWeekDetail onClose={() => undefined} picker={{
            picker_id: 'p1', picker_name: 'Ana', buckets: 3, hours_worked: 8, piece_rate_earnings: 21,
            hourly_rate: 24.7, minimum_required: 197.6, top_up_required: 176.6, total_earnings: 197.6, is_below_minimum: true,
            days: [{
                date: '2026-10-12', segments: [], hours: 8, breakMinutes: 30, buckets: 3, bucketsByVariety: { Unknown: 3 },
                pieceEarnings: 21, topUp: 176.6, total: 197.6, belowMinimum: true, estimated: false, isPublicHoliday: false,
            }],
        }} />);
        expect(await screen.findByText('3 (sin variedad)')).toBeInTheDocument();
    });

    it('the orchard whose name has not been read', async () => {
        useHarvestStore.setState({ orchard: null });
        const map = await inLocale('es', <OrchardMapView crew={[]} bucketRecords={[]} />);
        expect(page()).toContain('Huerto — ');
        expect(page()).not.toContain('Orchard');
        map.unmount();
        await inLocale('es', <InsightsView />);
        await waitFor(() => expect(page()).toContain('Huerto'));
        expect(page()).not.toContain('Orchard');
    });

    it('rows to assign when the orchard has no blocks yet', async () => {
        await inLocale('es', <RowAssignmentModal onClose={() => undefined} />);
        expect(page()).not.toContain('Block');
    });
});
