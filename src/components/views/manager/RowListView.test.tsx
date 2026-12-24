/**
 * RowListView — cubetas por fila de verdad (no el total del día de quien está en ella)
 */
import React from 'react';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@/test-utils';
import RowListView from './RowListView';
import { useHarvestStore } from '@/stores/useHarvestStore';
import type { BucketRecord, OrchardBlock, Picker } from '@/types';

const picker = (id: string, row: number, totalToday: number) => ({
    id, picker_id: id, name: id, role: 'picker', status: 'active', current_row: row, total_buckets_today: totalToday,
    check_in: '2026-12-15T18:00:00Z',
}) as unknown as Picker;

/** n cubetas en una fila, una cada `everyMin` minutos */
const buckets = (row: number, n: number, over: Partial<BucketRecord> = {}, everyMin = 10) =>
    Array.from({ length: n }, (_, i) => ({
        id: `${row}-${i}-${JSON.stringify(over)}`, picker_id: 'a', row_number: row, quality_grade: 'A',
        scanned_at: new Date(Date.UTC(2026, 11, 15, 19, i * everyMin)).toISOString(), ...over,
    }) as BucketRecord);

const props = {
    // «a» lleva 90 cubetas hoy, pero solo 12 en la fila 1
    crew: [picker('a', 1, 90), picker('b', 4, 40), picker('c', 0, 0)],
    bucketRecords: [
        ...buckets(1, 12), ...buckets(1, 3, { quality_grade: 'reject' }), ...buckets(1, 2, { deleted_at: 'x' }),
        ...buckets(2, 50),
    ],
    blockName: 'Block Alpha',
    totalRows: 5,
};
const rowText = (n: number) => screen.getByTestId(`row-${n}`).textContent ?? '';

describe('RowListView', () => {
    beforeEach(() => useHarvestStore.setState({
        // Fila 3 archivada: hay hueco
        orchardBlocks: [{ id: 'k', name: 'A', startRow: 1, totalRows: 3, status: 'active', rowVarieties: { 1: 'Lapins', 2: 'Lapins', 4: 'Bing' } } as unknown as OrchardBlock],
        rowTargets: { 1: 40, 2: 50, 4: 60 },
        rowAssignments: [],
    }));

    it('counts the buckets of the row against its own target, without rejects or deleted', () => {
        render(<RowListView {...props} />);
        expect(rowText(1)).toContain('12/40');
        expect(rowText(2)).toContain('50/50'); // cosechada aunque ahora no haya nadie
        expect(rowText(4)).toContain('0/60'); // hay alguien, con 40 cubetas de otras filas
        expect(screen.getByText('62 / 150 BUCKETS')).toBeTruthy();
    });

    it('shows the measured pace of the row, or nothing; no made-up ETA', () => {
        render(<RowListView {...props} />);
        expect(rowText(1)).toContain('7'); // 12 cubetas en 110 min
        expect(rowText(4)).toContain('—');
        expect(screen.queryByText('ETA')).toBeNull();
    });

    it('has no LIVE badge nor made-up coordinates or variety', () => {
        render(<RowListView {...props} />);
        expect(screen.queryByText(/LIVE|Lat:|Mix/)).toBeNull();
    });

    it('marks the rows with people and counts who is working', () => {
        render(<RowListView {...props} />);
        expect(screen.getAllByText('Active')).toHaveLength(2);
        expect(screen.getAllByText('Idle')).toHaveLength(1);
        expect(screen.getByTestId('pickers-working').textContent).toBe('3');
    });

    it('calls onRowClick with the real row number', () => {
        const onRowClick = vi.fn();
        render(<RowListView {...props} onRowClick={onRowClick} />);
        fireEvent.click(screen.getByText('R04'));
        expect(onRowClick).toHaveBeenCalledWith(4);
        expect(screen.queryByText('R03')).toBeNull();
    });

    it('without blocks lists 1..totalRows with no target to compare against', () => {
        useHarvestStore.setState({ orchardBlocks: [], rowTargets: {} });
        render(<RowListView {...props} />);
        expect(screen.getByText('R05')).toBeTruthy();
        expect(rowText(1)).toContain('12');
        expect(rowText(1)).not.toContain('/');
        expect(screen.getByText('62 BUCKETS')).toBeTruthy();
    });
});
