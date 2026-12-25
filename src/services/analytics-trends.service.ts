/**
 * analytics-trends.service.ts
 * Historical HeatMap & Trend Analytics (Phase 6+)
 * Queries repositories for day_closures, attendance, bucket_records
 */
import { bucketsByDay, bucketsToTons, countsAsBucket, DEFAULT_ROW_TARGET, type DailyAggregate } from './harvestMetrics/buckets';
import { analyticsTrendsRepository } from '@/repositories/analytics-trends.repository';
import { arePayInputsKept, loadPayInputs } from './payInputs';
import { attendanceRowOf, companyMinWageOn, contractRateOn, payForRange, pieceRateOn, nzDateOf, round2, type DailyPieceRate, type PastRate } from '@/services/harvestMetrics/pay';
import type { ContractRates } from '@/services/harvestMetrics/perPicker';
import { pieceRatesRepository } from '@/repositories/piece-rates.repository';
import { addDaysYMD } from '@/utils/nzst';

/** Punto de tendencia diaria devuelto por getDailyTrendsV2.
 *  label = fecha cruda 'YYYY-MM-DD'. El consumidor aplica el formato local (weekday, etc.). */
export interface DailyTrendPoint {
    label: string;
    value: number;
    meta?: { date: string; totalPickers?: number; totalBuckets?: number; totalTons?: number; costPerBin?: number; topUpCost?: number };
}

export interface DailyTrendsV2 {
    totalBins: DailyTrendPoint[];
    /** Coste por cubeta de cada día (pago total / cubetas). Vacío si no se pasan ajustes de pago */
    costPerBin: DailyTrendPoint[];
    workforceSize: DailyTrendPoint[];
    breakEvenCost: number;
}

/** Ajustes de pago del huerto que necesita el cálculo diario (los del store) */
export interface PaySettingsInput {
    /** Precio general guardado (harvest_settings.piece_rate): solo si un día no tiene ninguno */
    piece_rate: number;
    min_wage_rate: number;
    /** Mínimos anteriores (harvest_settings.min_wage_history): cada día, el suyo */
    min_wage_history?: ReadonlyArray<PastRate> | null;
    /**
     * Precios por día (piece_rates) del rango. Si no se pasan, se cargan: cada
     * cubeta cobra el precio de SU día, así un cambio de hoy no reescribe la tendencia.
     */
    daily_rates?: ReadonlyArray<DailyPieceRate>;
    /** Contratos de la plantilla: la tarifa de cada uno ese día es su mínimo, como en nómina */
    contracts?: ContractRates;
}

/** Pago de un día NZ, sumado para todos los pickers */
export interface DailyPay {
    date: string;
    buckets: number;
    pieceEarnings: number;
    /** Plus de festivo; cubetas + plus + complemento = total */
    holidayPremium: number;
    topUp: number;
    total: number;
}

/** Fechas NZ 'YYYY-MM-DD' de start a end, ambas incluidas */
export function nzDateRange(startDateNZ: string, endDateNZ: string): string[] {
    const out: string[] = [];
    const start = Date.parse(`${startDateNZ}T00:00:00Z`);
    const end = Date.parse(`${endDateNZ}T00:00:00Z`);
    if (Number.isNaN(start) || Number.isNaN(end) || start > end) return out;
    for (let ms = start; ms <= end; ms += 86_400_000) {
        out.push(new Date(ms).toISOString().slice(0, 10));
    }
    return out;
}

export class AnalyticsTrendsService {
    /**
     * Pago de cada día NZ del rango: fichajes y cubetas del huerto pasados por el
     * cálculo único (pay.ts), todo el rango junto y sumado por día de pago: partido
     * por días, las cubetas de un turno de noche se quedaban sin su turno. Con un día
     * más por cada lado, como la nómina. Es la misma fuente que el informe semanal.
     * Si no se pueden leer los precios, falla: con el general de hoy salía otra cifra.
     */
    async getDailyPay(
        orchardId: string,
        startDateNZ: string,
        endDateNZ: string,
        settings: PaySettingsInput,
    ): Promise<Map<string, DailyPay>> {
        const from = addDaysYMD(startDateNZ, -1);
        const to = addDaysYMD(endDateNZ, 1);
        const [{ attendance, buckets }, dailyRates] = await Promise.all([
            loadPayInputs(orchardId, from, to),
            settings.daily_rates ?? pieceRatesRepository.loadRange(from, to, orchardId),
        ]);
        const people = payForRange({
            attendance: attendance.map(attendanceRowOf),
            buckets: buckets.map(b => ({
                pickerId: b.picker_id, scannedAt: b.scanned_at, qualityGrade: b.quality_grade,
                orchardId, variety: b.variety,
                pieceRate: pieceRateOn(dailyRates, orchardId, b.variety, nzDateOf(b.scanned_at), settings.piece_rate),
            })),
            pieceRate: settings.piece_rate,
            minWage: (pickerId, date) => Math.max(companyMinWageOn([settings], date), contractRateOn(settings.contracts?.get(pickerId) ?? [], date)),
        });

        const out = new Map<string, DailyPay>(nzDateRange(startDateNZ, endDateNZ)
            .map(date => [date, { date, buckets: 0, pieceEarnings: 0, holidayPremium: 0, topUp: 0, total: 0 }]));
        for (const d of people.flatMap(p => p.dayDetails)) {
            const sum = out.get(d.date);
            if (!sum) continue;
            sum.buckets += d.buckets;
            sum.pieceEarnings = round2(sum.pieceEarnings + d.pieceEarnings);
            sum.holidayPremium = round2(sum.holidayPremium + d.holidayPremium);
            sum.topUp = round2(sum.topUp + d.topUp);
            sum.total = round2(sum.total + d.total);
        }
        return out;
    }

    /**
     * Obtener densidad de cosecha por row para un rango de fechas
     */
    async getRowDensity(
        orchardId: string,
        startDate: string,
        endDate: string,
        /** Objetivo de cada fila (block_rows.target_buckets); la que no tiene, el de la base de datos */
        rowTargets: Record<number, number> = {}
    ): Promise<{
        orchard_id: string;
        date_range: { start: string; end: string };
        total_buckets: number;
        total_rows_harvested: number;
        density_by_row: Array<{
            row_number: number;
            total_buckets: number;
            unique_pickers: number;
            avg_buckets_per_picker: number;
            density_score: number;
            target_completion: number;
        }>;
        top_rows: number[];
        pending_rows: number[];
    }> {
        // Sin rechazos (los mismos que cuentan en el resto del panel) ni cubetas sin fila
        const events = (await analyticsTrendsRepository.getBucketsByRowInRange(orchardId, startDate, endDate))
            .flatMap(e => (e.row_number !== null && countsAsBucket(e) ? [{ row_number: e.row_number, picker_id: e.picker_id }] : []));

        if (events.length === 0) {
            return {
                orchard_id: orchardId,
                date_range: { start: startDate, end: endDate },
                total_buckets: 0, total_rows_harvested: 0,
                density_by_row: [], top_rows: [], pending_rows: []
            };
        }

        // Agrupar por row_number
        const rowStatsMap = new Map<number, { buckets: number; pickers: Set<string> }>();
        events.forEach((event) => {
            if (!rowStatsMap.has(event.row_number)) {
                rowStatsMap.set(event.row_number, { buckets: 0, pickers: new Set() });
            }
            const stats = rowStatsMap.get(event.row_number)!;
            stats.buckets++;
            stats.pickers.add(event.picker_id);
        });

        const density_by_row: Array<{
            row_number: number; total_buckets: number; unique_pickers: number;
            avg_buckets_per_picker: number; density_score: number; target_completion: number;
        }> = [];
        let total_buckets = 0;
        const top_rows: number[] = [];
        const pending_rows: number[] = [];

        for (const [row_number, stats] of rowStatsMap) {
            const avg = stats.pickers.size > 0 ? stats.buckets / stats.pickers.size : 0;
            const target_completion = (stats.buckets / (rowTargets[row_number] || DEFAULT_ROW_TARGET)) * 100;
            density_by_row.push({
                row_number, total_buckets: stats.buckets, unique_pickers: stats.pickers.size,
                avg_buckets_per_picker: parseFloat(avg.toFixed(2)),
                density_score: parseFloat(Math.min(100, target_completion).toFixed(2)),
                target_completion: parseFloat(target_completion.toFixed(2)),
            });
            total_buckets += stats.buckets;
            if (target_completion >= 100) top_rows.push(row_number);
            else if (target_completion < 50) pending_rows.push(row_number);
        }

        density_by_row.sort((a, b) => a.row_number - b.row_number);
        return {
            orchard_id: orchardId, date_range: { start: startDate, end: endDate },
            total_buckets, total_rows_harvested: density_by_row.length,
            density_by_row, top_rows: top_rows.sort((a, b) => a - b),
            pending_rows: pending_rows.sort((a, b) => a - b),
        };
    }

    /**
     * Tendencia diaria de producción usando datos reales de bucket_records.
     *
     * Recibe fechas NZ ya calculadas por el consumidor (YYYY-MM-DD, timezone-aware).
     * label = fecha cruda (YYYY-MM-DD). El consumidor aplica Intl para el weekday localizado.
     * costPerBin: con `settings`, coste por cubeta de cada día con cubetas
     * (pago total del día, complemento al mínimo incluido, entre cubetas pagadas);
     * sin ajustes de pago queda vacío.
     */
    async getDailyTrendsV2(
        orchardId: string,
        startDate: string,
        endDate: string,
        breakEvenCost: number = 8.50,
        settings?: PaySettingsInput,
    ): Promise<DailyTrendsV2> {
        // De las filas del pago si se van a leer, o si ya están en el móvil (el informe semanal
        // después del panel): si no, las mismas miles de cubetas se bajaban dos veces
        const days = [addDaysYMD(startDate, -1), addDaysYMD(endDate, 1)] as const;
        const [aggregates, dailyPay] = await Promise.all([
            settings || arePayInputsKept(orchardId, ...days)
                ? loadPayInputs(orchardId, ...days).then(r => bucketsByDay(r.buckets, startDate, endDate))
                : analyticsTrendsRepository.getDailyAggregates(orchardId, startDate, endDate),
            settings ? this.getDailyPay(orchardId, startDate, endDate, settings) : Promise.resolve(null),
        ]);

        const metaOf = (d: DailyAggregate) => ({
            date: d.date, totalPickers: d.workforce_count, totalBuckets: d.total_buckets, totalTons: bucketsToTons(d.total_buckets),
        });
        const totalBins: DailyTrendPoint[] = aggregates.map(d => ({
            label: d.date,
            value: d.total_buckets,
            meta: metaOf(d),
        }));

        const workforceSize: DailyTrendPoint[] = aggregates.map(d => ({
            label: d.date,
            value: d.workforce_count,
            meta: metaOf(d),
        }));

        const costPerBin: DailyTrendPoint[] = dailyPay
            ? [...dailyPay.values()]
                .filter(d => d.buckets > 0)
                .map(d => ({
                    label: d.date,
                    value: round2(d.total / d.buckets),
                    meta: { date: d.date, totalBuckets: d.buckets, costPerBin: round2(d.total / d.buckets), topUpCost: d.topUp },
                }))
            : [];

        return { totalBins, workforceSize, costPerBin, breakEvenCost };
    }

    /**
     * Complemento al mínimo de cada uno de los últimos días (dólares enteros), con el
     * cálculo de nómina. Sin huerto o sin ajustes no hay nada que calcular: ceros.
     */
    async getDailyBleed(
        orchardId: string | undefined,
        days: number = 7,
        locale: string = 'en-NZ',
        settings?: PaySettingsInput,
    ): Promise<{ label: string; value: number }[]> {
        const nzFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Auckland' });
        const weekdayFmt = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'Pacific/Auckland' });

        const today = new Date();
        const endDateNZ = nzFmt.format(today);
        // Empezamos `days - 1` atrás para incluir hoy como último día
        const startMs = today.getTime() - (days - 1) * 86_400_000;
        const startDateNZ = nzFmt.format(new Date(startMs));

        // Construir slot de días vacíos en orden cronológico
        const slots: { dateNZ: string; label: string }[] = [];
        for (let i = days - 1; i >= 0; i--) {
            const d = new Date(today.getTime() - i * 86_400_000);
            const dateNZ = nzFmt.format(d);
            const label = i === 0 ? 'Today' : weekdayFmt.format(d);
            slots.push({ dateNZ, label });
        }

        // Sin orchardId o settings: devolver ceros (no hay base de datos disponible)
        if (!orchardId || !settings) {
            return slots.map(s => ({ label: s.label, value: 0 }));
        }

        // Complemento al mínimo de cada día = suma por picker del cálculo único
        // (pay.ts): horas del fichaje con descanso no pagado, cubetas sin rechazos.
        const dailyPay = await this.getDailyPay(orchardId, startDateNZ, endDateNZ, settings);
        return slots.map(s => ({ label: s.label, value: Math.round(dailyPay.get(s.dateNZ)?.topUp ?? 0) }));
    }
}

export const analyticsTrendsService = new AnalyticsTrendsService();

