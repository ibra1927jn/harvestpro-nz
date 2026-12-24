/**
 * WageShieldPanel.test.tsx — complemento hasta el salario mínimo, en el panel del encargado
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@/test-utils';
import WageShieldPanel from './WageShieldPanel';
import { Picker, Role } from '../../../types';
import { ORDINARY_WORKDAY, useFixedClock } from '@/test/fixedClock';

const { storeState } = vi.hoisted(() => ({ storeState: { bucketRecords: [] as unknown[], contractRates: undefined as unknown, contractsStatus: undefined as unknown } }));
vi.mock('../../../stores/useHarvestStore', () => ({
    useHarvestStore: (selector?: (s: Record<string, unknown>) => unknown) => {
        const state = storeState;
        if (selector) return selector(state);
        return state;
    },
}));

const { getDailyBleed } = vi.hoisted(() => ({ getDailyBleed: vi.fn() }));
vi.mock('../../../services/analytics.service', () => ({ analyticsService: { getDailyBleed } }));

vi.mock('../../charts/TrendLineChart', () => ({
    TrendLineChart: () => <div data-testid="trend-chart">TrendChart</div>,
}));

const makePicker = (id: string, name: string, buckets: number = 10, hours: number = 4): Picker => ({
    id, name, picker_id: id, role: 'picker' as Role,
    orchard_id: 'o-1', status: 'active', safety_verified: true,
    avatar: name[0], current_row: 1, total_buckets_today: buckets, hours, qcStatus: [100],
});

const defaultSettings = { piece_rate: 6.50, min_wage_rate: 23.95 };

describe('WageShieldPanel', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        storeState.bucketRecords = [];
        storeState.contractRates = undefined;
        storeState.contractsStatus = undefined;
        getDailyBleed.mockResolvedValue([]);
    });

    it('nobody working: neither "100%" nor "everyone reaches the minimum"', () => {
        const { container } = render(<WageShieldPanel crew={[]} teamLeaders={[]} settings={defaultSettings} />);
        expect(container.textContent).not.toMatch(/%|Everyone reaches|above minimum|ompliance/);
        expect(screen.getByText('No data yet')).toBeTruthy();
    });

    it('a trend that could not be read says so with retry', async () => {
        getDailyBleed.mockRejectedValueOnce(new Error('offline'));
        render(<WageShieldPanel crew={[]} teamLeaders={[]} settings={defaultSettings} />);
        fireEvent.click(await screen.findByText('Retry'));
        expect(await screen.findByTestId('trend-chart')).toBeTruthy();
        expect(getDailyBleed).toHaveBeenCalledTimes(2);
    });

    it('waits for the contracts before asking for the week: it is a big download, once is enough', async () => {
        storeState.contractsStatus = 'loading';
        const panel = () => <WageShieldPanel crew={[]} teamLeaders={[]} settings={defaultSettings} />;
        const { rerender } = render(panel());
        expect(getDailyBleed).not.toHaveBeenCalled();
        const contracts = new Map();
        Object.assign(storeState, { contractsStatus: 'ok', contractRates: contracts });
        rerender(panel());
        await screen.findByTestId('trend-chart');
        expect(getDailyBleed).toHaveBeenCalledTimes(1);
        expect(getDailyBleed.mock.calls[0][3]).toMatchObject({ contracts });
    });

    describe('contract rate above the minimum wage', () => {
        useFixedClock();
        it('the top-up reaches the rate of the contract, as payroll does', () => {
            const nowMs = Date.parse(ORDINARY_WORKDAY);
            const ana = { ...makePicker('p1', 'Ana'), check_in: new Date(nowMs - 8 * 3_600_000).toISOString(), check_out: new Date(nowMs).toISOString() } as Picker;
            storeState.contractRates = new Map([['p1', [{ hourly_rate: 30, start_date: '2026-01-01', end_date: null, status: 'active' }]]]);
            render(<WageShieldPanel crew={[ana]} teamLeaders={[]} settings={defaultSettings} />);
            expect(screen.getAllByText('$240.00')).toHaveLength(3); // total, equipo y persona: 8 h × 30; con el mínimo salían 191.60
            expect(screen.getByText('0% reach the minimum')).toBeTruthy();
        });

        // Es dinero que se añade a la paga: el panel lo daba por perdido
        it('the top-up is shown as money to add: no minus sign, no "lost" or "bleeding"', () => {
            const nowMs = Date.parse(ORDINARY_WORKDAY);
            const ana = { ...makePicker('p1', 'Ana'), check_in: new Date(nowMs - 8 * 3_600_000).toISOString(), check_out: new Date(nowMs).toISOString() } as Picker;
            const { container } = render(<WageShieldPanel crew={[ana]} teamLeaders={[]} settings={defaultSettings} />);
            expect(screen.getAllByText('$191.60')).toHaveLength(3); // total, equipo y persona
            expect(container.textContent).not.toMatch(/-\$|lost|bleed|critical/i);
            expect(screen.getByText('With a top-up today')).toBeTruthy();
        });

        it('someone below the minimum can be opened with the keyboard', () => {
            const openPickerProfile = vi.fn();
            Object.assign(storeState, { openPickerProfile });
            const nowMs = Date.parse(ORDINARY_WORKDAY);
            const ana = { ...makePicker('p1', 'Ana'), check_in: new Date(nowMs - 8 * 3_600_000).toISOString(), check_out: new Date(nowMs).toISOString() } as Picker;
            render(<WageShieldPanel crew={[ana]} teamLeaders={[]} settings={defaultSettings} />);
            fireEvent.keyDown(screen.getByRole('button', { name: /Ana/ }), { key: 'Enter' });
            expect(openPickerProfile).toHaveBeenCalledWith('p1');
        });
    });

    it('renders its heading', () => {
        render(
            <WageShieldPanel
                crew={[]}
                teamLeaders={[]}
                settings={defaultSettings}
            />
        );
        expect(screen.getByText('Minimum wage top-up')).toBeTruthy();
    });

    it('renders with crew data', () => {
        const crew = [
            makePicker('p1', 'Picker A', 15, 6),
            makePicker('p2', 'Picker B', 5, 6),
        ];
        render(
            <WageShieldPanel
                crew={crew}
                teamLeaders={[]}
                settings={defaultSettings}
            />
        );
        // Should render without crashing
        expect(screen.getByText('Minimum wage top-up')).toBeTruthy();
    });

    it('renders at-risk pickers', () => {
        // Picker with very few buckets (below min wage threshold)
        const crew = [
            makePicker('p1', 'Slow Worker', 2, 8), // Very low production
        ];
        render(
            <WageShieldPanel
                crew={crew}
                teamLeaders={[]}
                settings={defaultSettings}
            />
        );
        expect(screen.getByText('Minimum wage top-up')).toBeTruthy();
    });

    it('handles empty crew', () => {
        render(
            <WageShieldPanel
                crew={[]}
                teamLeaders={[]}
                settings={defaultSettings}
            />
        );
        expect(screen.getByText('Minimum wage top-up')).toBeTruthy();
    });

    // Antes todas las cubetas iban al precio general: señalaba a gente que gana de
    // sobra y escondía a quien de verdad no llegaba al mínimo
    describe('price per variety', () => {
        useFixedClock();
        const nowMs = Date.parse(ORDINARY_WORKDAY);
        const ana = {
            ...makePicker('p1', 'Ana'),
            check_in: new Date(nowMs - 8 * 3_600_000).toISOString(), check_out: new Date(nowMs).toISOString(),
        } as Picker;
        const renderWith = (general: number, lapins: number) => {
            storeState.bucketRecords = Array.from({ length: 28 }, (_, i) => ({
                id: `b${i}`, picker_id: 'p1', orchard_id: 'o-1', variety: 'Lapins', quality_grade: 'A', scanned_at: new Date(nowMs - 60_000).toISOString(),
            }));
            const rate = (variety: string | null, pieceRate: number) => ({ orchardId: 'o-1', variety, effectiveDate: '2026-04-15', pieceRate });
            render(<WageShieldPanel crew={[ana]} teamLeaders={[]} settings={{
                piece_rate: general, min_wage_rate: 23.95, piece_rates: [rate(null, general), rate('Lapins', lapins)],
            }} />);
        };

        it('nobody is shown below the minimum when the variety pays more (28 × $9 for 8 h)', () => {
            renderWith(5, 9);
            expect(screen.getByText('$0.00')).toBeTruthy();
            expect(screen.queryByText('Ana')).toBeNull();
        });

        it('shows who really is below when the variety pays less (28 × $5 for 8 h)', () => {
            renderWith(9, 5);
            expect(screen.getAllByText('$51.60')).toHaveLength(3);
            expect(screen.getByText('Ana')).toBeTruthy();
        });

        it('says that the price in the header is only the general one', () => {
            renderWith(9, 5);
            expect(screen.getByText(/General piece rate: \$9\/bucket/)).toBeTruthy();
        });
    });
});
