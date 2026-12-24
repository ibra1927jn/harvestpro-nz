/**
 * Totales reales de cada día de la semana, del detalle por persona y día que da la
 * nómina (`days`). Antes el informe los estimaba: 8 h por persona y el coste medio.
 */
import type { PickerBreakdown } from '@/services/payroll.service';
import { round2 } from '@/services/harvestMetrics/pay';

export interface DayTotals {
    date: string;
    pickers: number;
    buckets: number;
    hours: number;
    total: number;
    topUp: number;
}

export function dailyTotals(pickers: ReadonlyArray<Pick<PickerBreakdown, 'days'>>): DayTotals[] {
    const out = new Map<string, DayTotals>();
    for (const d of pickers.flatMap(p => p.days ?? [])) {
        const sum = out.get(d.date) ?? { date: d.date, pickers: 0, buckets: 0, hours: 0, total: 0, topUp: 0 };
        out.set(d.date, {
            date: d.date,
            pickers: sum.pickers + 1,
            buckets: sum.buckets + d.buckets,
            hours: round2(sum.hours + d.hours),
            total: round2(sum.total + d.total),
            topUp: round2(sum.topUp + d.topUp),
        });
    }
    return [...out.values()].sort((a, b) => a.date.localeCompare(b.date));
}
