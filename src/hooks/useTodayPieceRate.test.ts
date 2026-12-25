/**
 * Precio de HOY que enseñan el TL, el runner y el perfil del picker
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { useTodayPieceRate, useTodayPieceRates, todayPieceRate, varietyOfRow } from './useTodayPieceRate';
import { todayNZST, addDaysYMD } from '@/utils/nzst';

const today = todayNZST();

describe('useTodayPieceRate helpers', () => {
    it('varietyOfRow: la variedad de la fila en cualquier bloque; sin fila o placeholder, null', () => {
        const blocks = [{ rowVarieties: { 1: 'Royal Gala', 2: 'Desconocida' } }, { rowVarieties: { 16: ' Braeburn ' } }];
        expect(varietyOfRow(blocks, 16)).toBe('Braeburn');
        expect(varietyOfRow(blocks, 1)).toBe('Royal Gala');
        expect(varietyOfRow(blocks, 2)).toBeNull();
        expect(varietyOfRow(blocks, 99)).toBeNull();
        expect(varietyOfRow(blocks, null)).toBeNull();
    });

    it('todayPieceRate: variedad de hoy → general de hoy → piece_rate', () => {
        const settings = {
            piece_rate: 7,
            piece_rates: [
                { orchardId: 'o1', variety: null, effectiveDate: today, pieceRate: 7.25 },
                { orchardId: 'o1', variety: 'Braeburn', effectiveDate: addDaysYMD(today, -3), pieceRate: 8.1 },
                { orchardId: 'o1', variety: 'Braeburn', effectiveDate: addDaysYMD(today, 1), pieceRate: 9 },
            ],
        };
        expect(todayPieceRate(settings, 'o1', 'Braeburn')).toBe(8.1);
        expect(todayPieceRate(settings, 'o1', 'Fuji')).toBe(7.25);
        expect(todayPieceRate(settings, 'o1', null)).toBe(7.25);
        expect(todayPieceRate({ piece_rate: 6.8 }, 'o1', 'Braeburn')).toBe(6.8);
        expect(todayPieceRate(null, 'o1', null)).toBe(6.5);
        // 0 $ es un precio: huerto que paga por horas
        expect(todayPieceRate({ piece_rate: 0 }, 'o1', null)).toBe(0);
    });
});

describe('useTodayPieceRate', () => {
    beforeEach(() => {
        act(() => {
            useHarvestStore.setState(s => ({
                orchard: { id: 'o1', name: 'A' },
                orchardBlocks: [{ id: 'b', name: 'B', totalRows: 2, startRow: 1, colorCode: '#000', status: 'idle', rowVarieties: { 1: 'Braeburn', 2: 'Royal Gala' } }],
                settings: {
                    ...s.settings,
                    piece_rate: 7,
                    piece_rates: [
                        { orchardId: 'o1', variety: null, effectiveDate: today, pieceRate: 7 },
                        { orchardId: 'o1', variety: 'Braeburn', effectiveDate: today, pieceRate: 8.1 },
                    ],
                },
            }));
        });
    });

    it('precio de la variedad de la fila; sin fila, el general', () => {
        expect(renderHook(() => useTodayPieceRate(1)).result.current).toEqual({ rate: 8.1, variety: 'Braeburn', known: true });
        expect(renderHook(() => useTodayPieceRate(2)).result.current).toEqual({ rate: 7, variety: 'Royal Gala', known: true });
        expect(renderHook(() => useTodayPieceRate()).result.current).toEqual({ rate: 7, variety: null, known: true });
    });

    it('varias filas: un precio por variedad, sin repetir; sin filas, el general', () => {
        const rows = [1, 2, 1];
        expect(renderHook(() => useTodayPieceRates(rows)).result.current).toEqual({ prices: [{ rate: 8.1, variety: 'Braeburn' }, { rate: 7, variety: 'Royal Gala' }], known: true });
        const none: number[] = [];
        expect(renderHook(() => useTodayPieceRates(none)).result.current).toEqual({ prices: [{ rate: 7, variety: null }], known: true });
    });

    it('se actualiza cuando llegan los precios nuevos (realtime) sin recargar', () => {
        const { result } = renderHook(() => useTodayPieceRate(1));
        act(() => {
            useHarvestStore.setState(s => ({
                settings: { ...s.settings, piece_rates: [{ orchardId: 'o1', variety: 'Braeburn', effectiveDate: today, pieceRate: 9.2 }] },
            }));
        });
        expect(result.current.rate).toBe(9.2);
    });
});
