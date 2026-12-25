/**
 * «Precio por cubeta — hoy»: general y por variedad, con el de ayer y el historial
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@/test-utils';
import { todayNZST, addDaysYMD } from '@/utils/nzst';
import type { PieceRateRow } from '@/repositories/piece-rates.repository';

const loadHistory = vi.fn();
const loadOrchardVarieties = vi.fn();
const setForDay = vi.fn();
const clearForDay = vi.fn();
const countPickedToday = vi.fn();
const upsert = vi.fn();

vi.mock('@/repositories/piece-rates.repository', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/repositories/piece-rates.repository')>();
    return {
        ...actual,
        pieceRatesRepository: {
            loadHistory: (...a: unknown[]) => loadHistory(...a),
            loadOrchardVarieties: (...a: unknown[]) => loadOrchardVarieties(...a),
            setForDay: (...a: unknown[]) => setForDay(...a),
            clearForDay: (...a: unknown[]) => clearForDay(...a),
            countPickedToday: (...a: unknown[]) => countPickedToday(...a),
        },
    };
});
vi.mock('@/repositories/settings.repository', () => ({
    settingsRepository: { upsert: (...a: unknown[]) => upsert(...a) },
}));

import { DailyPieceRatesEditor, buildRateLines } from './DailyPieceRatesEditor';
import { useHarvestStore } from '@/stores/useHarvestStore';

const today = todayNZST();
const yesterday = addDaysYMD(today, -1);
const row = (id: string, variety: string | null, date: string, rate: number): PieceRateRow =>
    ({ id, orchard_id: 'o1', variety, effective_date: date, piece_rate: rate });

describe('buildRateLines', () => {
    it('general + cada variedad (con el nombre de las filas), con el precio de hoy y el de ayer', () => {
        const rows = [
            { orchardId: 'o1', variety: null, effectiveDate: '2026-01-01', pieceRate: 6.5 },
            { orchardId: 'o1', variety: null, effectiveDate: today, pieceRate: 7.25 },
            { orchardId: 'o1', variety: 'Braeburn', effectiveDate: '2026-01-01', pieceRate: 8.1 },
        ];
        const lines = buildRateLines(rows, 'o1', ['Royal Gala', 'braeburn'], 6, today);
        expect(lines.map(l => [l.variety, l.today, l.yesterday, l.own, l.setToday])).toEqual([
            [null, 7.25, 6.5, true, true],
            ['braeburn', 8.1, 8.1, true, false],
            ['Royal Gala', 7.25, 6.5, false, false],
        ]);
    });

    it('sin precios: el guardado (fallback)', () => {
        const [general] = buildRateLines([], 'o1', [], 6.8, today);
        expect([general.today, general.yesterday]).toEqual([6.8, 6.8]);
    });
});

describe('DailyPieceRatesEditor', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        loadHistory.mockResolvedValue([
            row('g0', null, '2026-01-01', 6.5),
            row('g1', null, yesterday, 7),
            row('v1', 'Braeburn', today, 8.1),
        ]);
        loadOrchardVarieties.mockResolvedValue(['Braeburn', 'Royal Gala']);
        setForDay.mockResolvedValue(undefined);
        clearForDay.mockResolvedValue(undefined);
        countPickedToday.mockResolvedValue(0);
        upsert.mockResolvedValue(undefined);
        act(() => { useHarvestStore.setState(s => ({ orchard: { id: 'o1', name: 'A' }, settings: { ...s.settings, piece_rate: 6.5 } })); });
    });

    it('enseña el precio de hoy, el de ayer, el aviso y deja los precios de hoy en el store', async () => {
        const onGeneral = vi.fn();
        render(<DailyPieceRatesEditor orchardId="o1" onGeneralRateChange={onGeneral} />);
        await waitFor(() => expect(screen.getByTestId('piece-rate-Braeburn')).toBeTruthy());
        expect(screen.getByText(/earlier days keep their price/i)).toBeTruthy();
        expect(screen.getByTestId('piece-rate-general').textContent).toMatch(/\$7\.00.*yesterday \$7\.00/);
        expect(screen.getByTestId('piece-rate-Braeburn').textContent).toMatch(/\$8\.10.*yesterday \$7\.00/);
        expect(screen.getByTestId('piece-rate-Royal Gala').textContent).toMatch(/uses general/);
        expect(onGeneral).toHaveBeenCalledWith(7);
        expect(useHarvestStore.getState().settings.piece_rate).toBe(7);
        expect(useHarvestStore.getState().settings.piece_rates?.length).toBe(3);
        expect(loadHistory).toHaveBeenCalledWith('o1', 14, today);
    });

    it('guardar el general escribe la fila de HOY y copia el precio a harvest_settings', async () => {
        render(<DailyPieceRatesEditor orchardId="o1" />);
        const input = await screen.findByLabelText(/Price per bucket today: General price/);
        fireEvent.change(input, { target: { value: '7.5' } });
        fireEvent.click(screen.getByTestId('piece-rate-general').querySelector('button') as HTMLButtonElement);
        await waitFor(() => expect(setForDay).toHaveBeenCalledWith('o1', null, 7.5, today));
        expect(upsert).toHaveBeenCalledWith('o1', { piece_rate: 7.5 });
        expect(await screen.findByRole('status')).toBeTruthy();
    });

    it('guardar una variedad solo escribe su fila de hoy (no toca harvest_settings)', async () => {
        render(<DailyPieceRatesEditor orchardId="o1" />);
        const input = await screen.findByLabelText(/Price per bucket today: Royal Gala/);
        fireEvent.change(input, { target: { value: '9' } });
        fireEvent.click(screen.getByTestId('piece-rate-Royal Gala').querySelector('button') as HTMLButtonElement);
        await waitFor(() => expect(setForDay).toHaveBeenCalledWith('o1', 'Royal Gala', 9, today));
        expect(upsert).not.toHaveBeenCalled();
    });

    it('precio no válido: no guarda y avisa', async () => {
        render(<DailyPieceRatesEditor orchardId="o1" />);
        const input = await screen.findByLabelText(/Price per bucket today: Braeburn/);
        fireEvent.change(input, { target: { value: '-1' } });
        fireEvent.click(screen.getByTestId('piece-rate-Braeburn').querySelector('button') as HTMLButtonElement);
        expect((await screen.findByRole('status')).textContent).toMatch(/Invalid price for Braeburn/);
        expect(setForDay).not.toHaveBeenCalled();
    });

    // limits-1: con type="number" un navegador en inglés convertía «6,50» en 650 y no había tope
    it('«6,50» es 6.50; un precio imposible o que no se entiende no se guarda', async () => {
        render(<DailyPieceRatesEditor orchardId="o1" />);
        const input = await screen.findByLabelText(/Price per bucket today: General price/) as HTMLInputElement;
        const save = screen.getByTestId('piece-rate-general').querySelector('button') as HTMLButtonElement;
        expect([input.type, input.inputMode]).toEqual(['text', 'decimal']);
        for (const typed of ['650', 'abc', '1,234.50', '6.505']) {
            fireEvent.change(input, { target: { value: typed } });
            fireEvent.click(save);
            expect(screen.getByRole('status').textContent).toMatch(/Invalid price for General price.*6\.50.*\$100/);
        }
        expect(setForDay).not.toHaveBeenCalled();
        fireEvent.change(input, { target: { value: '6,50' } });
        fireEvent.click(save);
        await waitFor(() => expect(setForDay).toHaveBeenCalledWith('o1', null, 6.5, today));
    });

    describe('con cubetas ya recogidas hoy', () => {
        const typePrice = async (name: string, price: string) => {
            const line = await screen.findByTestId(`piece-rate-${name}`);
            fireEvent.change(line.querySelector('input') as HTMLInputElement, { target: { value: price } });
            fireEvent.click(line.querySelector('button') as HTMLButtonElement);
        };

        it('antes de cambiar el precio dice cuántas cambian y de cuánto a cuánto; con «no», nada cambia', async () => {
            countPickedToday.mockResolvedValue(24);
            const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
            render(<DailyPieceRatesEditor orchardId="o1" />);
            await typePrice('Braeburn', '6.50');
            await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
            expect(countPickedToday).toHaveBeenCalledWith('o1', 'Braeburn');
            expect(confirm.mock.calls[0][0]).toMatch(/Braeburn.*\$8\.10.*\$6\.50[\s\S]*already picked today: 24/);
            await waitFor(() => expect(screen.getByTestId('piece-rate-Braeburn').querySelector('button')).toBeEnabled());
            expect(setForDay).not.toHaveBeenCalled();
            expect((screen.getByLabelText(/Price per bucket today: Braeburn/) as HTMLInputElement).value).toBe('6.50');

            confirm.mockReturnValue(true);
            await typePrice('Braeburn', '6.50');
            await waitFor(() => expect(setForDay).toHaveBeenCalledWith('o1', 'Braeburn', 6.5, today));
        });

        it('quitar el cambio de hoy también lo pregunta: vuelven al precio de antes', async () => {
            countPickedToday.mockResolvedValue(3);
            const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
            render(<DailyPieceRatesEditor orchardId="o1" />);
            fireEvent.click(await screen.findByText('Undo today'));
            await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
            expect(confirm.mock.calls[0][0]).toMatch(/Braeburn.*\$8\.10.*\$7\.00[\s\S]*already picked today: 3/);
            expect(clearForDay).not.toHaveBeenCalled();
        });

        it('dice el precio que vale ahora, aunque otra persona lo cambiara con esta pantalla abierta', async () => {
            countPickedToday.mockResolvedValue(5);
            const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
            render(<DailyPieceRatesEditor orchardId="o1" />);
            await screen.findByTestId('piece-rate-Braeburn');
            act(() => { useHarvestStore.setState(s => ({ settings: { ...s.settings, piece_rates: [{ orchardId: 'o1', variety: 'Braeburn', effectiveDate: today, pieceRate: 9 }] } })); });
            await typePrice('Braeburn', '8.10');
            await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
            expect(confirm.mock.calls[0][0]).toMatch(/\$9\.00.*\$8\.10/);
        });

        it('si no se pueden contar, pregunta igual y lo dice; el mismo precio no pregunta nada', async () => {
            countPickedToday.mockRejectedValue(new Error('down'));
            const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
            render(<DailyPieceRatesEditor orchardId="o1" />);
            await typePrice('Braeburn', '6.50');
            await waitFor(() => expect(setForDay).toHaveBeenCalledTimes(1));
            expect(confirm.mock.calls[0][0]).toMatch(/already picked today: \?/);
            confirm.mockClear();
            await typePrice('Braeburn', '8.10');
            await waitFor(() => expect(setForDay).toHaveBeenCalledTimes(2));
            expect(confirm).not.toHaveBeenCalled();
        });
    });

    it('deshacer el cambio de hoy de una variedad borra solo la fila de hoy', async () => {
        render(<DailyPieceRatesEditor orchardId="o1" />);
        const undo = await screen.findByText('Undo today');
        fireEvent.click(undo);
        await waitFor(() => expect(clearForDay).toHaveBeenCalledWith('o1', 'Braeburn', today));
    });

    it('historial plegable de los últimos 14 días (sin la fila antigua)', async () => {
        render(<DailyPieceRatesEditor orchardId="o1" />);
        const history = await screen.findByTestId('piece-rates-history');
        await waitFor(() => expect(history.querySelectorAll('li').length).toBe(2));
        expect(history.textContent).toMatch(/Braeburn.*\$8\.10/);
    });

    it('nómina está cerrando la semana: lo dice y pide probar en un momento', async () => {
        setForDay.mockRejectedValue(new Error('PAY_WEEK_CLOSING: payroll is closing the pay week of 2026-02-10 right now.'));
        clearForDay.mockRejectedValue(new Error('PAY_WEEK_CLOSING: payroll is closing the pay week of 2026-02-10 right now.'));
        render(<DailyPieceRatesEditor orchardId="o1" />);
        fireEvent.change(await screen.findByLabelText(/Price per bucket today: General price/), { target: { value: '7.5' } });
        fireEvent.click(screen.getByTestId('piece-rate-general').querySelector('button') as HTMLButtonElement);
        expect((await screen.findByRole('status')).textContent).toMatch(/closing this pay week.*Try again/);
        fireEvent.change(screen.getByLabelText(/Price per bucket today: Braeburn/), { target: { value: '-1' } });
        fireEvent.click(screen.getByText('Undo today'));
        await waitFor(() => expect(clearForDay).toHaveBeenCalled());
        expect(screen.getByRole('status').textContent).toMatch(/closing this pay week.*Try again/);
    });

    it('si el servidor rechaza el guardado, lo dice', async () => {
        setForDay.mockRejectedValue(new Error('rls'));
        render(<DailyPieceRatesEditor orchardId="o1" />);
        const input = await screen.findByLabelText(/Price per bucket today: General price/);
        fireEvent.change(input, { target: { value: '7.5' } });
        fireEvent.click(screen.getByTestId('piece-rate-general').querySelector('button') as HTMLButtonElement);
        expect((await screen.findByRole('status')).textContent).toMatch(/Could not save the price/);
    });

    it('precios sin leer: lo dice con reintentar, no enseña el de reserva como el de hoy', async () => {
        loadHistory.mockRejectedValueOnce(new Error('down'));
        render(<DailyPieceRatesEditor orchardId="o1" />);
        expect((await screen.findByRole('alert')).textContent).toMatch(/Could not be read/);
        expect(screen.queryByTestId('piece-rate-general')).toBeNull();
        expect(screen.queryByText(/No varieties found/)).toBeNull();
        expect(screen.queryByTestId('piece-rates-history')).toBeNull();
        fireEvent.click(screen.getByText('Retry'));
        await waitFor(() => expect(screen.getByTestId('piece-rate-general').textContent).toMatch(/\$7\.00/));
        expect(screen.queryByRole('alert')).toBeNull();
    });

    // offices-2: la pantalla abierta desde anoche guardaba en la fila de ayer y decía «desde hoy»
    describe('con la pantalla abierta de un día para otro', () => {
        beforeEach(() => {
            vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
            vi.setSystemTime(new Date('2026-12-24T07:30:00Z')); // jueves 24, 20:30 NZ
        });
        afterEach(() => { vi.useRealTimers(); });

        it('guardar va al día de hoy, no al del que se abrió', async () => {
            render(<DailyPieceRatesEditor orchardId="o1" />);
            const input = await screen.findByLabelText(/Price per bucket today: General price/);
            vi.setSystemTime(new Date('2026-12-24T17:53:00Z')); // viernes 25, 06:53 NZ
            fireEvent.change(input, { target: { value: '7' } });
            fireEvent.click(screen.getByTestId('piece-rate-general').querySelector('button') as HTMLButtonElement);
            await waitFor(() => expect(setForDay).toHaveBeenCalledWith('o1', null, 7, '2026-12-25'));
        });

        it('«Deshacer hoy» de ayer ya no deshace nada: enseña el día nuevo', async () => {
            loadHistory.mockResolvedValue([row('v1', 'Braeburn', '2026-12-24', 8.1)]);
            render(<DailyPieceRatesEditor orchardId="o1" />);
            const undo = await screen.findByText('Undo today');
            vi.setSystemTime(new Date('2026-12-24T17:53:00Z'));
            fireEvent.click(undo);
            expect(await screen.findByText(/today \(Fri, 25 Dec\)/)).toBeTruthy();
            await waitFor(() => expect(screen.queryByText('Undo today')).toBeNull());
            expect(clearForDay).not.toHaveBeenCalled();
        });

        it('al volver a la pantalla otro día recarga la fecha y los precios sin borrar lo escrito', async () => {
            render(<DailyPieceRatesEditor orchardId="o1" />);
            const input = await screen.findByLabelText(/Price per bucket today: General price/) as HTMLInputElement;
            expect(screen.getByText(/today \(Thu, 24 Dec\)/)).toBeTruthy();
            fireEvent.change(input, { target: { value: '7,2' } });
            fireEvent(document, new Event('visibilitychange'));
            expect(loadHistory).toHaveBeenCalledTimes(1); // mismo día: nada que recargar
            vi.setSystemTime(new Date('2026-12-24T17:53:00Z'));
            fireEvent(document, new Event('visibilitychange'));
            expect(await screen.findByText(/today \(Fri, 25 Dec\)/)).toBeTruthy();
            await waitFor(() => expect(loadHistory).toHaveBeenLastCalledWith('o1', 14, '2026-12-25'));
            expect(input.value).toBe('7,2');
        });
    });

    it('Reintentar conserva lo escrito, y guardar una línea no borra lo escrito en otra', async () => {
        loadOrchardVarieties.mockRejectedValueOnce(new Error('down'));
        render(<DailyPieceRatesEditor orchardId="o1" />);
        const general = await screen.findByLabelText(/Price per bucket today: General price/) as HTMLInputElement;
        const braeburn = screen.getByLabelText(/Price per bucket today: Braeburn/) as HTMLInputElement;
        fireEvent.change(general, { target: { value: '7.5' } });
        fireEvent.change(braeburn, { target: { value: '9' } });
        fireEvent.click(screen.getByText('Retry'));
        await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
        expect([general.value, braeburn.value]).toEqual(['7.5', '9']);
        fireEvent.click(screen.getByTestId('piece-rate-Braeburn').querySelector('button') as HTMLButtonElement);
        await waitFor(() => expect(braeburn.value).toBe(''));
        expect(general.value).toBe('7.5');
    });

    it('variedades sin leer: no dice que las filas no tienen variedades', async () => {
        loadHistory.mockResolvedValue([row('g0', null, '2026-01-01', 6.5)]);
        loadOrchardVarieties.mockRejectedValue(new Error('down'));
        render(<DailyPieceRatesEditor orchardId="o1" />);
        await screen.findByTestId('piece-rate-general');
        expect((await screen.findByRole('alert')).textContent).toMatch(/Could not be read/);
        expect(screen.queryByText(/No varieties found/)).toBeNull();
    });
});
