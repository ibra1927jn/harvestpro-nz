/**
 * PerformanceFocus — Top performers + Needs attention tests
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@/test-utils';
import PerformanceFocus from './PerformanceFocus';

const crew = [
    { id: 'p1', name: 'Alice Top', role: 'picker' } as any,
    { id: 'p2', name: 'Bob Mid', role: 'picker' } as any,
    { id: 'p3', name: 'Carlos Low', role: 'picker', checked_in_today: true } as any,
    { id: 'p4', picker_id: 'C-4', name: 'Eve Offline', role: 'picker', checked_in_today: true } as any,
    { id: 'p5', name: 'Fay Home', role: 'picker' } as any,
    { id: 'r1', name: 'Dave Runner', role: 'runner' } as any,
];

const bucketRecords = [
    { picker_id: 'p1', picker_name: 'Alice Top' },
    { picker_id: 'p1', picker_name: 'Alice Top' },
    { picker_id: 'p1', picker_name: 'Alice Top' },
    { picker_id: 'p2', picker_name: 'Bob Mid' },
    { picker_id: 'p2', picker_name: 'Bob Mid' },
    { picker_id: 'p3', quality_grade: 'reject' },
    { picker_id: 'p3', deleted_at: '2026-04-15T00:00:00Z' },
    // Escaneada sin conexión: lleva el código corto
    { picker_id: 'C-4' },
    { picker_id: 'C-4' },
] as any[];

describe('PerformanceFocus', () => {
    const setActiveTab = vi.fn();

    it('renders top performers section', () => {
        render(<PerformanceFocus crew={crew} bucketRecords={bucketRecords} setActiveTab={setActiveTab} />);
        expect(screen.getAllByText(/Top/).length).toBeGreaterThan(0);
    });

    it('renders top performer names', () => {
        render(<PerformanceFocus crew={crew} bucketRecords={bucketRecords} setActiveTab={setActiveTab} />);
        expect(screen.getByText('Alice Top')).toBeTruthy();
    });

    it('renders needs attention section', () => {
        render(<PerformanceFocus crew={crew} bucketRecords={bucketRecords} setActiveTab={setActiveTab} />);
        expect(screen.getByText(/Below Average/)).toBeTruthy();
    });

    it('shows below-average pickers', () => {
        render(<PerformanceFocus crew={crew} bucketRecords={bucketRecords} setActiveTab={setActiveTab} />);
        expect(screen.getAllByText('Carlos Low').length).toBeGreaterThan(0);
    });

    it('people who did not come today are neither below average nor lower it', () => {
        render(<PerformanceFocus crew={crew} bucketRecords={bucketRecords} setActiveTab={setActiveTab} />);
        expect(screen.queryByText('Fay Home')).toBeNull();
        // (3 + 2 + 2 + 0) / 4 personas
        expect(screen.getByText(/Below Average \(< 2\)/)).toBeTruthy();
    });

    it('rejected and deleted buckets do not count, and a short code is the same person', () => {
        render(<PerformanceFocus crew={crew} bucketRecords={bucketRecords} setActiveTab={setActiveTab} />);
        expect(screen.getByText('Carlos Low').nextSibling?.textContent).toContain('0');
        expect(screen.getAllByText('Eve Offline')).toHaveLength(1);
        expect(screen.queryByText('Unknown')).toBeNull();
    });

    it('renders View all in Teams link', () => {
        render(<PerformanceFocus crew={crew} bucketRecords={bucketRecords} setActiveTab={setActiveTab} />);
        expect(screen.getByText('View all in Teams →')).toBeTruthy();
    });

    it('navigates to teams when link clicked', () => {
        render(<PerformanceFocus crew={crew} bucketRecords={bucketRecords} setActiveTab={setActiveTab} />);
        fireEvent.click(screen.getByText('View all in Teams →'));
        expect(setActiveTab).toHaveBeenCalledWith('teams');
    });

    it('returns null when no data', () => {
        const { container } = render(<PerformanceFocus crew={[]} bucketRecords={[]} setActiveTab={setActiveTab} />);
        expect(container.innerHTML).toBe('');
    });
});
