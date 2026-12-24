/**
 * harvestMetrics/kpis.ts — KPIs agregados desde PickerMetrics
 *
 * Pure helper — sin React.
 */
import type { PickerMetrics } from './perPicker';
import { round2 } from './pay';

export interface HarvestKPIs {
    totalBins: number;
    totalLabour: number;
    totalPieceRate: number;
    /** Plus de festivo; cubetas + plus + complemento = totalLabour */
    holidayPremium: number;
    minWageTopUp: number;
    costPerBin: number;
}

/**
 * Agrega métricas individuales al nivel del orchard.
 */
export function computeKPIs(pickerMetrics: PickerMetrics[]): HarvestKPIs {
    const totalBins = pickerMetrics.reduce((s, p) => s + p.bins, 0);
    const sum = (f: (p: PickerMetrics) => number) => round2(pickerMetrics.reduce((s, p) => s + f(p), 0));
    const totalLabour = sum(p => p.earned);
    const totalPieceRate = sum(p => p.pieceRateEarnings);
    const holidayPremium = sum(p => p.holidayPremium);
    const minWageTopUp = sum(p => p.topUp);
    const costPerBin = totalBins > 0 ? totalLabour / totalBins : 0;

    return { totalBins, totalLabour, totalPieceRate, holidayPremium, minWageTopUp, costPerBin };
}
