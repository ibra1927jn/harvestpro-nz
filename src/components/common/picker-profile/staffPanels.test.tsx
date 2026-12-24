/**
 * Fichas de team leader y runner: solo datos de hoy que la app tiene.
 */
import { describe, expect, it } from 'vitest';
import { render, screen } from '@/test-utils';
import type { PickerMetrics } from '@/services/harvestMetrics';
import type { Picker } from '@/types';
import RunnerPanel from './RunnerPanel';
import TeamLeaderPanel from './TeamLeaderPanel';

const person = (id: string, over: Partial<Picker> = {}): Picker =>
    ({ id, picker_id: id, name: `Name ${id}`, role: 'picker', status: 'active', team_leader_id: 'tl', ...over }) as Picker;
const metrics = (id: string, over: Partial<PickerMetrics> = {}): PickerMetrics => ({
    pickerId: id, pickerName: id, bins: 40, hoursWorked: 8, hoursSource: 'timesheet', earned: 260, pieceRateEarnings: 260,
    holidayPremium: 0, minWage: 23.95, topUp: 0, costPerBin: 6.5, teamLeaderId: 'tl', ...over,
});
const tile = (label: string) => screen.getByText(label).previousElementSibling?.textContent;

describe('TeamLeaderPanel', () => {
    const leader = person('tl', { role: 'team_leader', team_leader_id: undefined });
    const crew = [
        leader,
        person('a', { checked_in_today: true }),
        person('b', { checked_in_today: true, check_in: '2026-04-14T19:00:00Z', check_out: '2026-04-15T01:00:00Z' }),
        person('absent'),
    ];

    it('counts who is here, and averages over who worked today', () => {
        render(<TeamLeaderPanel leader={leader} crew={crew} hours={7.5} perPicker={[metrics('a'), metrics('b', { bins: 20 }), metrics('other', { teamLeaderId: 'x' })]} />);
        expect(tile('HOURS TODAY')).toBe('7.5h');
        expect(tile('TEAM SIZE')).toBe('3');
        expect(tile('ACTIVE')).toBe('1');
        expect(tile('TEAM BUCKETS')).toBe('60');
        expect(tile('AVG/PICKER')).toBe('30');
        expect(screen.getAllByText('Away')).toHaveLength(2);
        expect(screen.queryByText(/top-up/)).toBeNull();
    });

    it('who needed a top-up comes from the pay of today, not from the general price', () => {
        render(<TeamLeaderPanel leader={leader} crew={crew} hours={7.5} perPicker={[metrics('a', { topUp: 12.4 }), metrics('b')]} />);
        expect(screen.getByText('1 picker needs a top-up today')).toBeInTheDocument();
        expect(screen.queryByText(/below minimum/)).toBeNull();
    });
});

describe('RunnerPanel', () => {
    it('shows the row, not a made-up block and bin station, nor trips that are never counted', () => {
        const runner = person('r', { role: 'runner', current_row: 12, team_leader_id: 'gone' });
        const { container } = render(<RunnerPanel member={runner} crew={[runner]} hours={3.25} />);
        expect(container.textContent).toContain('Row 12');
        expect(container.textContent).not.toMatch(/Block|Station|TRIPS/);
        expect(tile('HOURS ON-SITE')).toBe('3.3h');
    });
});
