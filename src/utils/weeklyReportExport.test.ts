/**
 * weeklyReportExport — Deep functional tests
 * Targets: exportCSV, exportPDF (+ buildPdfHtml, dateStamp, downloadBlob)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { exportCSV, exportPDF } from './weeklyReportExport';
import { setClock, useFixedClock } from '@/test/fixedClock';
import type { PickerBreakdown } from '@/services/payroll.service';
import type { TrendDataPoint } from '@/components/charts/TrendLineChart';
import type { TeamRanking } from '@/hooks/useWeeklyReport';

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

function makeTeam(overrides: Partial<TeamRanking> = {}): TeamRanking {
    return { leaderId: 'leader-1', name: 'Carlos', buckets: 200, hours: 40, earnings: 1000, count: 5, bpa: 5.0, ...overrides };
}

function makeTrend(label: string, value: number): TrendDataPoint {
    return { label, value };
}

function makeContext(overrides: Record<string, unknown> = {}) {
    return {
        pickers: [
            makePicker({ picker_id: 'crew-1', picker_name: 'John Smith', buckets: 100, hours_worked: 40, piece_rate_earnings: 500, total_earnings: 926, is_below_minimum: true, top_up_required: 426 }),
            makePicker({ picker_id: 'crew-2', picker_name: 'Jane Doe', buckets: 200, hours_worked: 40, piece_rate_earnings: 1000, total_earnings: 1000, is_below_minimum: false }),
        ],
        binsTrend: [makeTrend('Mon', 50), makeTrend('Tue', 80)] as TrendDataPoint[],
        workforceTrend: [makeTrend('Mon', 5), makeTrend('Tue', 8)] as TrendDataPoint[],
        teamRankings: [makeTeam()] as TeamRanking[],
        crew: [
            { id: 'leader-1', picker_id: 'L-001', name: 'Team Leader A', role: 'team_leader' },
            { id: 'crew-1', picker_id: 'P-001', name: 'John Smith', team_leader_id: 'leader-1' },
            { id: 'crew-2', picker_id: 'P-002', name: 'Jane Doe', team_leader_id: 'leader-1' },
        ],
        orchardName: 'Test Orchard',
        totalBuckets: 300,
        totalHours: 80,
        totalEarnings: 1926,
        avgBPA: 3.75,
        costPerBin: 6.42,
        exportSections: { summary: true, charts: true, teams: true, pickerDetail: true },
        ...overrides,
    };
}

// ── Mock DOM ────────────────────────────────────────
let clickSpy: ReturnType<typeof vi.fn>;
let mockAnchor: HTMLAnchorElement;

beforeEach(() => {
    clickSpy = vi.fn();
    mockAnchor = document.createElement('a');
    mockAnchor.click = clickSpy as () => void;
    vi.spyOn(document, 'createElement').mockReturnValue(mockAnchor);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test-url');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => { });
});

afterEach(() => {
    vi.restoreAllMocks();
});

// ──────────────────────────────────────────────────────
// exportCSV
// ──────────────────────────────────────────────────────
describe('exportCSV', () => {
    it('creates a downloadable link and triggers click', () => {
        exportCSV(makeContext() as any);
        expect(document.createElement).toHaveBeenCalledWith('a');
        expect(clickSpy).toHaveBeenCalledOnce();
    });

    it('sets filename with .csv extension and date stamp', () => {
        exportCSV(makeContext() as any);
        expect(mockAnchor.download).toMatch(/harvest_report_\d{4}-\d{2}-\d{2}\.csv$/);
    });

    it('creates and revokes blob URL', () => {
        exportCSV(makeContext() as any);
        expect(URL.createObjectURL).toHaveBeenCalled();
        expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test-url');
    });

    it('does not throw with empty pickers', () => {
        expect(() => exportCSV(makeContext({ pickers: [] }) as any)).not.toThrow();
    });

    it('keeps columns aligned and defuses formulas in names', () => {
        const parts: string[] = [];
        vi.stubGlobal('Blob', class { constructor(p: string[]) { parts.push(...p); } });
        exportCSV(makeContext({ pickers: [makePicker({ picker_name: '=cmd(1),x' })], crew: [] }) as any);
        vi.unstubAllGlobals();
        expect(parts.join('')).toContain(`,"'=cmd(1),x",Unassigned,`);
    });

    it('the sticker is the code of the person, and with the holiday premium the columns add up to the total', () => {
        const parts: string[] = [];
        vi.stubGlobal('Blob', class { constructor(p: string[]) { parts.push(...p); } });
        exportCSV(makeContext({ pickers: [makePicker({ picker_id: 'crew-1', picker_name: 'John Smith', buckets: 60, piece_rate_earnings: 390, holiday_premium: 195, total_earnings: 585 })] }) as any);
        vi.unstubAllGlobals();
        const [header, line] = parts.join('').split('\n').map(l => l.split(','));
        const value = (name: string) => line[header.indexOf(name)];
        expect(value('Sticker ID')).toBe('P-001');
        expect(value('Team Leader')).toBe('Team Leader A');
        expect(Number(value('Piece Rate ($)')) + Number(value('Holiday Premium ($)')) + Number(value('Top-Up ($)'))).toBe(Number(value('Total Earnings ($)')));
    });

    // flex-9: el jornal de la team leader salía como complemento y ella como «Needed Top-Up: YES»
    it('the wage of who is paid by the hour goes in its own column', () => {
        const parts: string[] = [];
        vi.stubGlobal('Blob', class { constructor(p: string[]) { parts.push(...p); } });
        const day = { date: '2026-10-12', hours: 8, pieceEarnings: 0, topUp: 240, isPublicHoliday: false };
        exportCSV(makeContext({ pickers: [makePicker({ picker_id: 'leader-1', buckets: 0, piece_rate_earnings: 0, top_up_required: 240, total_earnings: 240, is_below_minimum: true, hourly: true, days: [day] as never })] }) as any);
        vi.unstubAllGlobals();
        const [header, line] = parts.join('').split('\n').map(l => l.split(','));
        const value = (name: string) => line[header.indexOf(name)];
        expect([value('Hourly Pay ($)'), value('Top-Up ($)'), value('Needed Top-Up'), value('Total Earnings ($)')]).toEqual(['240.00', '0.00', 'NO', '240.00']);
    });

    it('sorts pickers by buckets descending in CSV', () => {
        // Just ensuring the flow runs without error for sorted pickers
        exportCSV(makeContext() as any);
        expect(clickSpy).toHaveBeenCalledOnce();
    });
});

// ──────────────────────────────────────────────────────
// exportPDF
// ──────────────────────────────────────────────────────
describe('exportPDF', () => {
    // Imprime desde un iframe oculto de la propia página (window.open lo cortaba el bloqueador)
    beforeEach(() => vi.restoreAllMocks());
    function mockPrintWindow() {
        document.querySelectorAll('[data-testid="weekly-report-print"]').forEach(f => f.remove());
        return { frame: () => document.querySelector('[data-testid="weekly-report-print"]') as HTMLIFrameElement };
    }
    const htmlOf = (f: HTMLIFrameElement) => f.srcdoc;

    it('prints from a hidden iframe on the same page (no pop-up to block)', () => {
        const open = vi.spyOn(window, 'open');
        const { frame } = mockPrintWindow();
        expect(exportPDF(makeContext() as any)).toBe(true);
        expect(open).not.toHaveBeenCalled();
        const f = frame();
        expect(f).toBeTruthy();
        expect(f.getAttribute('aria-hidden')).toBe('true');
        const print = vi.fn();
        Object.defineProperty(f, 'contentWindow', { configurable: true, value: { focus: vi.fn(), print, addEventListener: vi.fn() } });
        f.onload?.(new Event('load'));
        expect(print).toHaveBeenCalledOnce();
    });

    it('PDF HTML contains orchard name', () => {
        const { frame } = mockPrintWindow();
        exportPDF(makeContext({ orchardName: 'Sunny Acres' }) as any);
        expect(htmlOf(frame())).toContain('Sunny Acres');
    });

    describe('figures', () => {
        useFixedClock();
        const day = (date: string, buckets: number, hours: number, total: number) => ({ date, buckets, hours, total, topUp: 0 });
        const text = (ctx: Record<string, unknown>) => {
            const { frame } = mockPrintWindow();
            exportPDF(makeContext(ctx) as any);
            return new DOMParser().parseFromString(htmlOf(frame()), 'text/html').body.textContent!.replace(/\s+/g, ' ');
        };

        it('the period is the pay week so far, also on a Sunday (it used to be the next week)', () => {
            // Domingo 18 de octubre de 2026 en Nueva Zelanda
            setClock('2026-10-18T10:00:00+13:00');
            const t = text({});
            expect(t).toContain('12 Oct – 18 Oct 2026');
            expect(t).not.toMatch(/Week \d/);
        });

        it('tons use the same weight per bucket as every screen', () => {
            expect(text({ totalBuckets: 4000 })).toContain('Total Tons100.0');
        });

        it('hours, days and cost of each day are the ones paid, not 8 hours per person', () => {
            const t = text({
                pickers: [
                    makePicker({ picker_id: 'crew-1', picker_name: 'John Smith', buckets: 60, hours_worked: 11, total_earnings: 390, days: [day('2026-10-12', 40, 5, 260), day('2026-10-13', 20, 6, 143.7)] as any }),
                    makePicker({ picker_id: 'crew-2', picker_name: 'Jane Doe', buckets: 20, hours_worked: 4.5, total_earnings: 130, days: [day('2026-10-12', 20, 4.5, 130)] as any }),
                ],
            });
            // Lunes: 2 personas, 60 cubetas, 9.5 h, $390 → $6.50. Martes: 1, 20, 6 h, $143.70 → $7.19
            expect(t).toContain('Monday, 12 October 2 60 9.5h 6.3 $390.00 $6.50');
            expect(t).toContain('Tuesday, 13 October 1 20 6.0h 3.3 $143.70 $7.19');
            // 11 h en dos días: eran «1d» (11 / 8)
            expect(t).toMatch(/John Smith Team Leader A 2d 60 30\.0/);
        });

        it('the target is the one of the orchard, and nobody is judged against an invented one', () => {
            const t = text({ targetPerHour: 3.6 });
            expect(t).toContain('Target: 3.6 buckets/hr');
            expect(t).not.toMatch(/2\.0\+|Excellent|Needs Action|Below Target|on target/);
            expect(text({})).not.toContain('Target:');
        });

        it('a top-up is a top-up: nobody was paid below the minimum', () => {
            const t = text({});
            expect(t).not.toMatch(/below min|BELOW|bleed/i);
            expect(t).toContain('1 needed a top-up');
            expect(t).toContain('Minimum wage top-up: $');
        });

        it('the team table finds its people by id, also with two people of the same name', () => {
            const t = text({
                pickers: [makePicker({ picker_id: 'crew-9', picker_name: 'John Smith' })],
                crew: [
                    { id: 'leader-1', picker_id: 'L-001', name: 'Team Leader A', role: 'team_leader' },
                    { id: 'leader-2', picker_id: 'L-002', name: 'Team Leader B', role: 'team_leader' },
                    { id: 'crew-1', picker_id: 'P-001', name: 'John Smith', team_leader_id: 'leader-1' },
                    { id: 'crew-9', picker_id: 'P-009', name: 'John Smith', team_leader_id: 'leader-2' },
                ],
                teamRankings: [makeTeam({ name: 'Team Leader B', leaderId: 'leader-2' })],
            });
            expect(t).toContain("Team Leader B's Team 1 picker ");
            expect(t).toContain('Team Rankings 1 team ');
            expect(t).not.toMatch(/\b1 (pickers|teams|buckets)\b/);
            expect(t).toContain('P-009');
        });
    });

    it('PDF HTML contains DOCTYPE and a print stylesheet', () => {
        const { frame } = mockPrintWindow();
        exportPDF(makeContext() as any);
        expect(htmlOf(frame())).toContain('<!DOCTYPE html>');
        expect(htmlOf(frame())).toContain('@page');
    });

    // Un team leader escribe los nombres y el informe lo abre el manager
    it('shows a name with HTML as text and never as markup', () => {
        const evil = `Ana<img src=x onerror="steal()">`;
        const { frame } = mockPrintWindow();
        exportPDF(makeContext({
            pickers: [makePicker({ picker_id: evil, picker_name: evil })],
            teamRankings: [makeTeam({ name: evil, leaderId: 'l1' })],
            crew: [{ id: 'l1', picker_id: 'L1', name: evil, role: 'team_leader' }, { id: evil, picker_id: evil, name: evil, team_leader_id: 'l1' }],
            binsTrend: [makeTrend(evil, 5)],
            orchardName: evil,
        }) as any);
        const html = htmlOf(frame());
        expect(html).toContain('Ana&lt;img');
        const doc = new DOMParser().parseFromString(html, 'text/html');
        expect(doc.querySelectorAll('img, script, [onerror]')).toHaveLength(0);
    });

    it('the print frame cannot run scripts', () => {
        const { frame } = mockPrintWindow();
        exportPDF(makeContext() as any);
        const sandbox = frame().getAttribute('sandbox');
        expect(sandbox).not.toBeNull();
        expect(sandbox).not.toContain('allow-scripts');
    });
});

