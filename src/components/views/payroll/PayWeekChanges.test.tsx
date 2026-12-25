/** Una semana cerrada dos veces: qué cambió para cada persona desde el cierre anterior */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';

const server = vi.hoisted(() => ({
    closes: [] as Record<string, unknown>[],
    changes: {} as Record<string, Record<string, unknown>[]>,
    error: null as { message: string } | null,
    asked: [] as unknown[],
}));
vi.mock('@/services/supabase', () => {
    const query = (rows: () => Record<string, unknown>[]) => {
        const q: Record<string, unknown> = {};
        for (const step of ['select', 'eq', 'order', 'range']) q[step] = (...args: unknown[]) => { server.asked.push([step, ...args]); return q; };
        q.then = (ok: (r: unknown) => unknown, no: (e: unknown) => unknown) =>
            Promise.resolve({ data: server.error ? null : rows(), error: server.error }).then(ok, no);
        return q;
    };
    return {
        supabase: {
            from: (table: string) => { server.asked.push(['from', table]); return query(() => server.closes); },
            rpc: (fn: string, args: { p_snapshot_id: string }) => { server.asked.push(['rpc', fn, args]); return query(() => server.changes[args.p_snapshot_id] ?? []); },
        },
    };
});

import { PayWeekChanges } from './PayWeekChanges';

const first = { id: 's1', closed_at: '2026-12-20T21:42:00Z', total_earnings: 365.55, reopen_reason: 'Ana was short of hours' };

beforeEach(() => {
    Object.assign(server, { closes: [first], changes: {}, error: null, asked: [] });
    server.changes.s1 = [
        { picker_id: 'p1', picker_name: 'Ana Silva', before_total: 215.55, after_total: 263.45 },
        { picker_id: 'p2', picker_name: 'Ben Hale', before_total: 100, after_total: null },
        { picker_id: 'p4', picker_name: 'Dan Fox', before_total: null, after_total: 30 },
    ];
});

describe('PayWeekChanges', () => {
    it('says what each person had and has now, also who is in only one of the two closes', async () => {
        render(<PayWeekChanges weekStart="2026-12-14" />);
        const card = await screen.findByTestId('pay-week-changes');
        expect(card).toHaveTextContent('Mon, 21 Dec 10:42');
        expect(card).toHaveTextContent('$365.55');
        expect(card).toHaveTextContent('Ana was short of hours');
        expect(within(card).getAllByRole('listitem').map(li => li.textContent)).toEqual([
            'Ana Silva$215.55 → $263.45 +$47.90',
            'Ben Hale$100.00 → — -$100.00',
            'Dan Fox— → $30.00 +$30.00',
        ]);
        expect(server.asked).toContainEqual(['eq', 'week_start', '2026-12-14']);
    });

    it('nothing on screen for a week that was closed only once', async () => {
        server.closes = [];
        const { container } = render(<PayWeekChanges weekStart="2026-12-14" />);
        await vi.waitFor(() => expect(server.asked).toContainEqual(['from', 'pay_week_snapshots']));
        await Promise.resolve();
        expect(container).toBeEmptyDOMElement();
    });

    it('if it cannot be read it says so, and can be tried again', async () => {
        server.error = { message: 'Failed to fetch' };
        render(<PayWeekChanges weekStart="2026-12-14" />);
        expect(await screen.findByRole('alert')).toHaveTextContent('earlier closes of this week');
        server.error = null;
        fireEvent.click(screen.getByText('Retry'));
        expect(await screen.findByText('Ana Silva')).toBeInTheDocument();
    });

    it('closed three times: each earlier close has its own list, the last one is open', async () => {
        server.closes = [{ ...first, id: 's2', closed_at: '2026-12-22T21:42:00Z' }, first];
        const { container } = render(<PayWeekChanges weekStart="2026-12-14" />);
        await screen.findByTestId('pay-week-changes');
        const lists = [...container.querySelectorAll('details')];
        expect(lists.map(d => d.open)).toEqual([true, false]);
        // s2 no cambió nada: se dice con un 0, no con una lista vacía
        expect(lists[0].querySelector('summary')).toHaveTextContent('changed since: 0');
        expect(lists[1].querySelector('summary')).toHaveTextContent('changed since: 3');
        expect(server.asked).toContainEqual(['order', 'closed_at', { ascending: false }]);
    });
});
