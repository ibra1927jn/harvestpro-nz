/**
 * useWeeklyReport — Tests for aggregation logic and team rankings
 *
 * Tests the pure calculation functions extracted from useWeeklyReport:
 * - totalBuckets, totalHours, totalEarnings aggregations
 * - avgBPA (buckets per attendee per hour)
 * - costPerBin
 * - Team rankings (grouping by leader, sorted by BPA)
 */
import { describe, it, expect } from 'vitest';
import { rankTeams } from './useWeeklyReport';
import type { PickerBreakdown } from '@/services/payroll.service';

// ── Extracted logic from useWeeklyReport for testing ──

type Row = Pick<PickerBreakdown, 'picker_id' | 'picker_name' | 'buckets' | 'hours_worked' | 'total_earnings'>;

const aggregate = (pickers: Row[]) => {
    const totalBuckets = pickers.reduce((s, p) => s + p.buckets, 0);
    const totalHours = pickers.reduce((s, p) => s + p.hours_worked, 0);
    const totalEarnings = pickers.reduce((s, p) => s + p.total_earnings, 0);
    const avgBPA = totalHours > 0 ? totalBuckets / totalHours : 0;
    const costPerBin = totalBuckets > 0 ? totalEarnings / totalBuckets : 0;
    return { totalBuckets, totalHours, totalEarnings, avgBPA, costPerBin };
};

// ── Tests ──

describe('useWeeklyReport — aggregations', () => {
    const pickers: Row[] = [
        { picker_id: 'p1', picker_name: 'Alice', buckets: 30, hours_worked: 6, total_earnings: 220 },
        { picker_id: 'p2', picker_name: 'Bob', buckets: 50, hours_worked: 8, total_earnings: 350 },
        { picker_id: 'p3', picker_name: 'Carlos', buckets: 20, hours_worked: 4, total_earnings: 150 },
    ];

    it('totalBuckets sums all picker buckets', () => {
        expect(aggregate(pickers).totalBuckets).toBe(100);
    });

    it('totalHours sums all hours', () => {
        expect(aggregate(pickers).totalHours).toBe(18);
    });

    it('totalEarnings sums all earnings', () => {
        expect(aggregate(pickers).totalEarnings).toBe(720);
    });

    it('avgBPA = totalBuckets / totalHours', () => {
        const r = aggregate(pickers);
        expect(r.avgBPA).toBeCloseTo(100 / 18, 2);
    });

    it('costPerBin = totalEarnings / totalBuckets', () => {
        const r = aggregate(pickers);
        expect(r.costPerBin).toBeCloseTo(720 / 100, 2);
    });

    it('handles empty pickers', () => {
        const r = aggregate([]);
        expect(r.totalBuckets).toBe(0);
        expect(r.avgBPA).toBe(0);
        expect(r.costPerBin).toBe(0);
    });
});

describe('useWeeklyReport — team rankings', () => {
    // El desglose trae el id de la persona (w1), no su código (p1)
    const crew = [
        { id: 'l1', picker_id: 'lp1', name: 'Team Lead A', role: 'team_leader' as const },
        { id: 'l2', picker_id: 'lp2', name: 'Team Lead B', role: 'team_leader' as const },
        { id: 'w1', picker_id: 'p1', name: 'Alice', team_leader_id: 'l1' },
        { id: 'w2', picker_id: 'p2', name: 'Bob', team_leader_id: 'l1' },
        { id: 'w3', picker_id: 'p3', name: 'Carlos', team_leader_id: 'l2' },
    ];

    const pickers: Row[] = [
        { picker_id: 'w1', picker_name: 'Alice', buckets: 30, hours_worked: 6, total_earnings: 200 },
        { picker_id: 'w2', picker_name: 'Bob', buckets: 50, hours_worked: 8, total_earnings: 350 },
        { picker_id: 'w3', picker_name: 'Carlos', buckets: 25, hours_worked: 4, total_earnings: 175 },
    ];

    it('groups pickers by team leader', () => {
        const rankings = rankTeams(pickers, crew, 'No leader');
        expect(rankings.length).toBe(2);
    });

    it('Team Lead A has Alice + Bob', () => {
        const rankings = rankTeams(pickers, crew, 'No leader');
        const teamA = rankings.find(r => r.name === 'Team Lead A');
        expect(teamA?.count).toBe(2);
        expect(teamA?.buckets).toBe(80); // 30 + 50
        expect(teamA?.hours).toBe(14); // 6 + 8
    });

    it('Team Lead B has Carlos', () => {
        const rankings = rankTeams(pickers, crew, 'No leader');
        const teamB = rankings.find(r => r.name === 'Team Lead B');
        expect(teamB?.count).toBe(1);
        expect(teamB?.buckets).toBe(25);
    });

    it('sorts by BPA descending', () => {
        const rankings = rankTeams(pickers, crew, 'No leader');
        // Team B: 25/4 = 6.25 BPA
        // Team A: 80/14 ≈ 5.71 BPA
        expect(rankings[0].name).toBe('Team Lead B'); // Higher BPA
        expect(rankings[1].name).toBe('Team Lead A');
    });

    it('two leaders with the same name are two teams', () => {
        const same = [
            { id: 'l1', name: 'Sam', role: 'team_leader' as const }, { id: 'l2', name: 'Sam', role: 'team_leader' as const },
            { id: 'w1', name: 'A', team_leader_id: 'l1' }, { id: 'w2', name: 'B', team_leader_id: 'l2' },
        ];
        expect(rankTeams(pickers.slice(0, 2), same, 'No leader').map(r => [r.leaderId, r.count])).toEqual([['l2', 1], ['l1', 1]]);
    });

    it('people without a leader go together, with the label of the screen language', () => {
        const lonelyPicker: Row[] = [
            { picker_id: 'pX', picker_name: 'Ghost', buckets: 10, hours_worked: 2, total_earnings: 70 },
        ];
        const rankings = rankTeams(lonelyPicker, [], 'No leader');
        expect(rankings[0]).toMatchObject({ name: 'No leader', leaderId: null });
    });

    it('handles empty data', () => {
        expect(rankTeams([], [], 'No leader')).toEqual([]);
    });
});
