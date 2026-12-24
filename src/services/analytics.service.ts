/**
 * services/analytics.service.ts
 * Analytics & Reporting Service — Core calculations + report generation
 * Historical/trend queries live in analytics-trends.service.ts
 */
import { Picker, BucketRecord, type HarvestSettings } from '../types';
import { formatNZTime } from '@/utils/nzFormat';
import { translate } from '@/i18n';
import { computePerPicker, type ContractRates } from './harvestMetrics/perPicker';
import { countsAsBucket, tonsToBuckets } from './harvestMetrics/buckets';
import { isNZPublicHoliday, nzDateOf, PAY_RULES, round2 } from './harvestMetrics/pay';
import { CSV_BOM, escapeCsvCell } from '@/utils/escape';
import { AnalyticsTrendsService, analyticsTrendsService } from './analytics-trends.service';

interface ReportRow {
    name: string;
    picker_id: string;
    buckets: number;
    hours_worked: number;
    rate: number;
    earnings: number;
    /** Plus de festivo */
    holiday_premium: number;
    min_wage_earnings: number;
    /** Complemento al mínimo del día */
    top_up: number;
    /** Pago total del día (cubetas + plus de festivo + complemento) */
    total: number;
    /** De dónde salen las horas: fichaje, turno abierto, estimación */
    hours_source: string;
    status: 'safe' | 'at_risk' | 'below_minimum';
    team_leader: string;
}

export interface ReportMetadata {
    generated_at: string;
    last_sync: string;
    pending_queue_count: number;
    orchard_name: string;
    is_offline_data: boolean;
}

class AnalyticsService extends AnalyticsTrendsService {
    /**
     * Calculate Wage Shield status for a picker
     * @param earnings — pago por cubetas ya calculado, si cada variedad tiene su precio
     */
    calculateWageStatus(
        buckets: number,
        hoursWorked: number,
        pieceRate: number,
        minWageRate: number,
        earnings: number = buckets * pieceRate
    ): { status: 'safe' | 'at_risk' | 'below_minimum'; earnings: number; minWageEarnings: number } {
        const minWageEarnings = hoursWorked * minWageRate;
        const percentage = minWageEarnings > 0 ? (earnings / minWageEarnings) * 100 : 100;

        let status: 'safe' | 'at_risk' | 'below_minimum';
        if (percentage >= 100) status = 'safe';
        else if (percentage >= 80) status = 'at_risk';
        else status = 'below_minimum';

        return { status, earnings, minWageEarnings };
    }

    /**
     * Group bucket records by hour for velocity chart
     */
    groupByHour(bucketRecords: BucketRecord[], hoursBack: number = 8): { hour: string; count: number }[] {
        // Horas de NZ: el desfase de NZ es de horas enteras, así que las horas UTC y las de NZ
        // empiezan en el mismo instante (antes se usaba la zona del móvil para cortar y etiquetar)
        const HOUR = 3_600_000;
        const now = Date.now();
        const currentHourStart = now - (now % HOUR);
        const result: { hour: string; count: number }[] = [];

        for (let i = hoursBack - 1; i >= 0; i--) {
            const hourStart = currentHourStart - i * HOUR;
            const hourEnd = hourStart + HOUR;

            const count = bucketRecords.filter(countsAsBucket).filter((r) => {
                const recordTime = new Date(r.scanned_at || '').getTime();
                return recordTime >= hourStart && recordTime < hourEnd;
            }).length;

            result.push({ hour: formatNZTime(hourStart), count });
        }
        return result;
    }

    /**
     * Hora a la que se alcanza la meta al ritmo actual. No hay hora de fin de
     * turno (cada equipo y runner acaba cuando acaba, decisión del dueño
     * 2026-10-21): no se compara con ninguna hora límite ni se da un semáforo
     * adelantado/atrasado; solo «a este ritmo, la meta se alcanza a las HH:MM».
     * Si cae otro día no se da hora (antes salía una hora sin decir de qué día).
     */
    calculateETA(
        currentTons: number,
        targetTons: number,
        velocityPerHour: number,
        bucketsPerTon: number = tonsToBuckets(1),
    ): { eta: string; status: 'complete' | 'no_data' | 'projected' | 'not_today'; hoursRemaining: number } {
        const remainingTons = targetTons - currentTons;
        if (remainingTons <= 0) return { eta: translate('analytics.eta_complete'), status: 'complete', hoursRemaining: 0 };
        if (velocityPerHour <= 0) return { eta: translate('analytics.eta_awaiting'), status: 'no_data', hoursRemaining: Infinity };

        const hoursNeeded = (remainingTons * bucketsPerTon) / velocityPerHour;
        const etaMs = Date.now() + hoursNeeded * 3_600_000;
        if (!Number.isFinite(etaMs) || nzDateOf(new Date(etaMs)) !== nzDateOf(new Date())) {
            return { eta: translate('analytics.eta_not_today'), status: 'not_today', hoursRemaining: hoursNeeded };
        }
        return { eta: formatNZTime(etaMs), status: 'projected', hoursRemaining: hoursNeeded };
    }

    /**
     * Generate CSV report with sync timestamp and offline warning
     */
    generateDailyReport(
        crew: Picker[],
        bucketRecords: BucketRecord[],
        settings: Pick<HarvestSettings, 'piece_rate' | 'min_wage_rate' | 'piece_rates'>,
        teamLeaders: Picker[],
        metadata: ReportMetadata,
        /** Contratos de la plantilla: la tarifa de cada uno es su mínimo, como en nómina */
        contracts?: ContractRates,
    ): string {
        // Horas y pago del cálculo único (harvestMetrics/pay.ts): fichaje con
        // descanso no pagado y complemento al mínimo del día. Cubetas: los
        // escaneos del día (sin rechazos de QC), no el contador de la ficha.
        const metricsById = new Map(
            computePerPicker(crew, bucketRecords, settings, new Date(), contracts).map(m => [m.pickerId, m])
        );
        const holidayRate = isNZPublicHoliday(nzDateOf(new Date())) ? PAY_RULES.publicHolidayMultiplier : 1;
        const rows: ReportRow[] = crew
            .filter(p => p.role !== 'team_leader' && p.role !== 'runner')
            .map(p => {
                const m = metricsById.get(p.id);
                const buckets = m?.bins ?? 0;
                const hoursWorked = m?.hoursWorked ?? 0;
                const rate = hoursWorked > 0 ? buckets / hoursWorked : 0;
                const earnings = m?.pieceRateEarnings ?? 0;
                const holidayPremium = m?.holidayPremium ?? 0;
                const minWage = (m?.minWage ?? Math.max(settings.min_wage_rate, PAY_RULES.minWageFloor)) * holidayRate;
                const { status, minWageEarnings } = this.calculateWageStatus(buckets, hoursWorked, settings.piece_rate, minWage, earnings + holidayPremium);
                const teamLeader = teamLeaders.find(l => l.id === p.team_leader_id);
                return {
                    name: p.name, picker_id: p.picker_id, buckets, hours_worked: hoursWorked,
                    rate: Math.round(rate * 10) / 10,
                    earnings,
                    holiday_premium: holidayPremium,
                    min_wage_earnings: round2(minWageEarnings),
                    top_up: m?.topUp ?? 0,
                    total: m?.earned ?? 0,
                    hours_source: m?.hoursSource ?? 'none',
                    status,
                    team_leader: teamLeader?.name || 'Unassigned'
                };
            })
            .sort((a, b) => b.buckets - a.buckets);

        const lines: string[] = [];
        lines.push('# HarvestPro Daily Report');
        lines.push(`# Orchard: ${metadata.orchard_name}`);
        lines.push(`# Generated: ${metadata.generated_at}`);
        lines.push(`# Last Sync: ${metadata.last_sync}`);
        if (metadata.is_offline_data) lines.push(`# ⚠️ OFFLINE DATA - ${metadata.pending_queue_count} scans on this device not uploaded yet`);
        lines.push('');
        lines.push('Name,Picker ID,Buckets,Hours,Hours Source,Rate (bkt/hr),Piece Earnings ($),Min Wage ($),Top-Up ($),Total Pay ($),Status,Team Leader,Holiday Premium ($)');
        rows.forEach(r => {
            lines.push([escapeCsvCell(r.name), escapeCsvCell(r.picker_id ?? ''), r.buckets, r.hours_worked, r.hours_source, r.rate, r.earnings.toFixed(2), r.min_wage_earnings.toFixed(2), r.top_up.toFixed(2), r.total.toFixed(2), r.status.toUpperCase(), escapeCsvCell(r.team_leader), r.holiday_premium.toFixed(2)].join(','));
        });

        const totalBuckets = rows.reduce((sum, r) => sum + r.buckets, 0);
        const totalEarnings = rows.reduce((sum, r) => sum + r.total, 0);
        const toppedUp = rows.filter(r => r.top_up > 0).length;
        lines.push('');
        lines.push(`# SUMMARY: ${rows.length} pickers, ${totalBuckets} buckets, $${totalEarnings.toFixed(2)} total earnings`);
        lines.push(`# TOP-UP: ${toppedUp} pickers needed a top-up to the minimum wage`);
        return lines.join('\n');
    }

    /**
     * Trigger browser download of CSV
     */
    downloadCSV(csvContent: string, filename: string): void {
        const blob = new Blob([CSV_BOM, csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.setAttribute('href', url);
        link.setAttribute('download', filename);
        link.style.visibility = 'hidden';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }
}

export const analyticsService = new AnalyticsService();
export { analyticsTrendsService };
