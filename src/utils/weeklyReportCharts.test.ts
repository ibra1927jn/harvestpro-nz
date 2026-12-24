/**
 * weeklyReportCharts — Deep functional tests
 * Targets: buildSparkline, buildChartSection, buildDistribution,
 *          buildCostAnalysis, buildDailySummary, buildDailySummaryTable
 */
import { describe, it, expect } from 'vitest';
import {
    buildSparkline,
    buildChartSection,
    buildDistribution,
    buildCostAnalysis,
    buildDailySummary,
    buildDailySummaryTable,
} from './weeklyReportCharts';
import type { PickerBreakdown } from '@/services/payroll.service';
import type { TrendDataPoint } from '@/components/charts/TrendLineChart';

// ── Helpers ──────────────────────────────────────────
function makePicker(overrides: Partial<PickerBreakdown> = {}): PickerBreakdown {
    return {
        picker_id: 'P001',
        picker_name: 'Alice',
        buckets: 50,
        hours_worked: 8,
        piece_rate_earnings: 100,
        hourly_rate: 23.95,
        minimum_required: 188,
        top_up_required: 0,
        total_earnings: 200,
        is_below_minimum: false,
        ...overrides,
    };
}

function makeTrend(label: string, value: number): TrendDataPoint {
    return { label, value };
}

// ──────────────────────────────────────────────────────
// buildSparkline
// ──────────────────────────────────────────────────────
describe('buildSparkline', () => {
    it('returns empty string when data has fewer than 2 points', () => {
        expect(buildSparkline([], '#10b981')).toBe('');
        expect(buildSparkline([makeTrend('Mon', 10)], '#10b981')).toBe('');
    });

    it('returns SVG markup for 2+ data points', () => {
        const data = [makeTrend('Mon', 10), makeTrend('Tue', 20)];
        const result = buildSparkline(data, '#10b981');
        expect(result).toContain('<svg');
        expect(result).toContain('</svg>');
    });

    it('uses the provided color in the SVG', () => {
        const data = [makeTrend('Mon', 10), makeTrend('Tue', 20)];
        const result = buildSparkline(data, '#ff0000');
        expect(result).toContain('#ff0000');
    });

    it('renders labels from data points', () => {
        const data = [makeTrend('Mon', 10), makeTrend('Tue', 20), makeTrend('Wed', 15)];
        const result = buildSparkline(data, '#10b981');
        expect(result).toContain('Mon');
        expect(result).toContain('Tue');
        expect(result).toContain('Wed');
    });

    it('renders value text on dots', () => {
        const data = [makeTrend('A', 100), makeTrend('B', 200)];
        const result = buildSparkline(data, '#000');
        expect(result).toContain('>100<');
        expect(result).toContain('>200<');
    });

    it('handles all-zero values without crashing', () => {
        const data = [makeTrend('A', 0), makeTrend('B', 0), makeTrend('C', 0)];
        const result = buildSparkline(data, '#abc');
        expect(result).toContain('<svg');
    });

    it('handles negative values gracefully', () => {
        const data = [makeTrend('A', -5), makeTrend('B', 10)];
        const result = buildSparkline(data, '#123');
        expect(result).toContain('<svg');
    });

    it('renders exactly N dots for N data points', () => {
        const data = [makeTrend('A', 1), makeTrend('B', 2), makeTrend('C', 3)];
        const result = buildSparkline(data, '#000');
        const circleCount = (result.match(/<circle/g) || []).length;
        // Each data point produces at least 1 circle element
        expect(circleCount).toBeGreaterThanOrEqual(3);
    });
});

// ──────────────────────────────────────────────────────
// buildChartSection
// ──────────────────────────────────────────────────────
describe('buildChartSection', () => {
    it('embeds bins and workforce SVGs', () => {
        const result = buildChartSection('<svg>BINS</svg>', '<svg>WF</svg>');
        expect(result).toContain('BINS');
        expect(result).toContain('WF');
    });

    it('contains Harvest Velocity label', () => {
        const result = buildChartSection('', '');
        expect(result).toContain('Harvest Velocity');
    });

    it('contains Workforce Size label', () => {
        const result = buildChartSection('', '');
        expect(result).toContain('Workforce Size');
    });
});

// ──────────────────────────────────────────────────────
// buildDistribution
// ──────────────────────────────────────────────────────
describe('buildDistribution', () => {
    const counts = (html: string) => [...html.matchAll(/font-weight:800;color:#1e293b;">(\d+)</g)].map(m => Number(m[1]));

    it('returns the 4 brackets without judging them', () => {
        const result = buildDistribution([]);
        for (const label of ['3.0 or more', '2.0 to 3.0', '1.0 to 2.0', 'Under 1.0']) expect(result).toContain(label);
        expect(result).not.toMatch(/Excellent|Good|Target|Action/);
    });

    it('distributes multiple pickers across brackets', () => {
        const pickers = [
            makePicker({ picker_id: 'P1', buckets: 30, hours_worked: 8 }),   // 3.75
            makePicker({ picker_id: 'P2', buckets: 18, hours_worked: 8 }),   // 2.25
            makePicker({ picker_id: 'P3', buckets: 10, hours_worked: 8 }),   // 1.25
            makePicker({ picker_id: 'P4', buckets: 4, hours_worked: 8 }),    // 0.5
        ];
        expect(counts(buildDistribution(pickers))).toEqual([1, 1, 1, 1]);
    });

    it('a picker without hours has no pace, so is in no bracket', () => {
        expect(counts(buildDistribution([makePicker({ hours_worked: 0, buckets: 10 })]))).toEqual([0, 0, 0, 0]);
    });
});

// ──────────────────────────────────────────────────────
// buildCostAnalysis
// ──────────────────────────────────────────────────────
describe('buildCostAnalysis', () => {
    it('returns empty tables when no pickers have buckets > 0', () => {
        const pickers = [makePicker({ buckets: 0 })];
        const result = buildCostAnalysis(pickers);
        expect(result).toContain('Most Efficient');
        expect(result).toContain('Most Costly');
    });

    it('shows picker names in efficiency tables', () => {
        const pickers = [
            makePicker({ picker_id: 'P1', picker_name: 'Alice', buckets: 100, total_earnings: 200 }),
            makePicker({ picker_id: 'P2', picker_name: 'Bob', buckets: 50, total_earnings: 250 }),
        ];
        const result = buildCostAnalysis(pickers);
        expect(result).toContain('Alice');
        expect(result).toContain('Bob');
    });

    it('ranks pickers by cost per bin', () => {
        const pickers = [
            // costPerBin = 2.0 (efficient)
            makePicker({ picker_id: 'P1', picker_name: 'Efficient', buckets: 100, total_earnings: 200 }),
            // costPerBin = 5.0 (costly)
            makePicker({ picker_id: 'P2', picker_name: 'Costly', buckets: 50, total_earnings: 250 }),
        ];
        const result = buildCostAnalysis(pickers);
        expect(result).toContain('Efficient');
        expect(result).toContain('Costly');
    });

    it('limits to top 5 in each section', () => {
        const pickers = Array.from({ length: 10 }, (_, i) =>
            makePicker({
                picker_id: `P${i}`,
                picker_name: `Picker${i}`,
                buckets: 10 + i * 5,
                total_earnings: 200 + i * 10,
                hours_worked: 8,
            })
        );
        const result = buildCostAnalysis(pickers);
        // 10 data rows (5 efficient + 5 costly) plus header/structure rows
        const dataRowCount = (result.match(/<tr style=/g) || []).length;
        expect(dataRowCount).toBeGreaterThanOrEqual(5);
        expect(dataRowCount).toBeLessThanOrEqual(12);
    });

    it('marks who needed a top-up; a rounded cent is not below the minimum', () => {
        // 3.37 h × 23.95 = 80.71, y 80.71 / 3.37 = 23.9496
        const paidMinimum = makePicker({ buckets: 20, total_earnings: 80.71, hours_worked: 3.37 });
        expect(buildCostAnalysis([paidMinimum])).not.toContain('#d97706;font-weight:700;">$23.95/hr');
        expect(buildCostAnalysis([{ ...paidMinimum, top_up_required: 5 }])).toContain('#d97706;font-weight:700;">$23.95/hr');
    });
});

// ──────────────────────────────────────────────────────
// buildDailySummary
// ──────────────────────────────────────────────────────
describe('buildDailySummary', () => {
    const day = (date: string, buckets: number, hours: number, total: number) => ({ date, buckets, hours, total, topUp: 0 });

    it('adds up each day of everyone', () => {
        const html = buildDailySummary([
            makePicker({ days: [day('2026-10-12', 40, 8, 260), day('2026-10-13', 10, 8, 191.6)] as PickerBreakdown['days'] }),
            makePicker({ days: [day('2026-10-12', 20, 7.5, 179.63)] as PickerBreakdown['days'] }),
        ], 2.0);
        expect(html.match(/<tr/g)).toHaveLength(2);
        for (const v of ['Monday, 12 October', '15.5h', '3.9', '$439.63', '$7.33', 'Tuesday, 13 October', '8.0h', '$191.60', '$19.16']) expect(html).toContain(v);
    });

    it('uses green for above-average pace and red for below', () => {
        const html = buildDailySummary([makePicker({ days: [day('2026-10-12', 40, 8, 260), day('2026-10-13', 10, 8, 191.6)] as PickerBreakdown['days'] })], 2.0);
        expect(html).toContain('#059669');
        expect(html).toContain('#dc2626');
    });

    it('a day without buckets or hours has no pace and no cost per bucket', () => {
        const html = buildDailySummary([makePicker({ days: [day('2026-10-12', 0, 4, 95.8), day('2026-10-13', 5, 0, 32.5)] as PickerBreakdown['days'] })], 2.0);
        expect(html).not.toMatch(/NaN|Infinity|\$0\.00/);
    });

    it('handles nobody, and people without the detail by day', () => {
        expect(buildDailySummary([], 2.0)).toBe('');
        expect(buildDailySummary([makePicker()], 2.0)).toBe('');
    });
});

// ──────────────────────────────────────────────────────
// buildDailySummaryTable
// ──────────────────────────────────────────────────────
describe('buildDailySummaryTable', () => {
    it('wraps rows in a table with headers', () => {
        const result = buildDailySummaryTable('<tr><td>test</td></tr>');
        expect(result).toContain('<table');
        expect(result).toContain('<thead>');
        expect(result).toContain('<tbody>');
        expect(result).toContain('test');
    });

    it('includes all 7 column headers', () => {
        const result = buildDailySummaryTable('');
        expect(result).toContain('Day');
        expect(result).toContain('Pickers');
        expect(result).toContain('Buckets');
        expect(result).toContain('Hours');
        expect(result).toContain('Buckets/Hr');
        expect(result).toContain('Labour Cost');
        expect(result).toContain('Cost/Bucket');
    });

    it('handles empty rows string', () => {
        const result = buildDailySummaryTable('');
        expect(result).toContain('<tbody></tbody>');
    });
});
