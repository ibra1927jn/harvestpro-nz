/**
 * harvestMetrics/perPicker.ts — Métricas del día por picker
 *
 * Pure helper — sin React. Horas y pago salen SIEMPRE de pay.ts
 * (shiftHours + dayPay), igual que en Payroll, HR, Informe y la Edge Function.
 *
 * - Horas: tramos del día (entrada/salida/descanso que lleva el team leader;
 *   puede haber varios si sale y vuelve, con un solo descanso no pagado);
 *   si no hay fichaje, estimación por primer y último escaneo (solo panel en vivo).
 * - Cubetas: las del día, excluyendo rechazos de QC y registros borrados; cada
 *   una al precio de HOY de su variedad en su huerto (settings.piece_rates) o,
 *   si no, el general de hoy (piece_rate).
 */
import type { Picker, BucketRecord, HarvestSettings } from '@/types';
import {
    companyMinWageOn, contractRateOn, correctionCovers, minWageFloorOn, nzDateOf, paidByTheHour, payForRange, pieceRateOn, shiftHours,
    type AttendanceRow, type BucketRow, type ContractRate, type HoursSource,
} from './pay';
import { countsAsBucket } from './buckets';

/** Contratos de la plantilla por persona (contracts.employee_id = pickers.id) */
export type ContractRates = ReadonlyMap<string, ContractRate[]>;

export interface PickerMetrics {
    pickerId: string;
    pickerName: string;
    bins: number;
    /** Horas pagables del día (descanso no pagado ya descontado) */
    hoursWorked: number;
    /** De dónde salen las horas: fichaje, turno abierto, estimación o nada */
    hoursSource: HoursSource;
    earned: number;
    pieceRateEarnings: number;
    /** Plus de festivo: la media parte extra de lo ganado por cubetas (0 un día normal) */
    holidayPremium: number;
    /** Mínimo por hora que se le garantiza hoy: empresa, legal o su contrato, el mayor (sin el festivo) */
    minWage: number;
    /** Complemento al mínimo del día = max(0, mínimo × horas − cubetas × tarifa) */
    topUp: number;
    /** Coste real por cubeta (NZD), incluido el complemento */
    costPerBin: number;
    teamLeaderId?: string;
}

/**
 * Computa métricas del día por picker desde el store.
 * Incluye a los pickers (rol 'picker') con al menos una cubeta o con fichaje:
 * quien fichó y aún no ha escaneado cobra igualmente el mínimo por sus horas.
 * Mínimo por hora: el de la empresa o, si es mayor, la tarifa de su contrato hoy
 * (como nómina). Sin `contracts` (team leader, o no se pudieron leer), el de la empresa.
 */
export function computePerPicker(
    crew: Picker[],
    bucketRecords: BucketRecord[],
    settings: Pick<HarvestSettings, 'piece_rate' | 'min_wage_rate' | 'min_wage_history' | 'shift_start_time' | 'piece_rates'>,
    now: Date = new Date(),
    contracts?: ContractRates,
): PickerMetrics[] {
    const pieceRate = settings.piece_rate ?? 6.5; // 0 $ es un precio válido (huerto que paga por horas)
    const today = nzDateOf(now);
    const companyMinWage = Math.max(companyMinWageOn([settings], today), minWageFloorOn(today));
    const minWageOf = (pickerId: string, date: string) =>
        Math.max(companyMinWage, contractRateOn(contracts?.get(pickerId) ?? [], date));
    const rates = settings.piece_rates ?? [];
    // Cubeta aún sin huerto (escaneada sin conexión): la del huerto de los precios cargados
    const defaultOrchard = rates[0]?.orchardId ?? null;

    // Cubetas por picker (clave = picker_id del registro: UUID o código corto)
    const scansByPicker = new Map<string, BucketRecord[]>();
    for (const r of bucketRecords) {
        if (!r.picker_id || !countsAsBucket(r)) continue;
        const key = r.picker_id;
        const list = scansByPicker.get(key) ?? [];
        list.push(r);
        scansByPicker.set(key, list);
    }

    const pickers = crew.filter(p => !paidByTheHour(p.role));

    return pickers
        .map(p => {
            const scans = scansByPicker.get(p.id) ?? scansByPicker.get(p.picker_id) ?? [];
            const bins = scans.length;
            const shifts = p.shifts?.length
                ? p.shifts
                : p.check_in
                    ? [{ check_in: p.check_in, check_out: p.check_out, break_start: p.break_start, break_minutes: p.break_minutes }]
                    : [];
            const attendance: AttendanceRow[] = shifts.map(s => ({
                pickerId: p.id,
                date: today,
                orchardId: s.orchard_id ?? null,
                checkIn: s.check_in,
                checkOut: s.check_out,
                breakStart: s.break_start,
                breakMinutes: s.break_minutes,
                // Igual que nómina: el tope de 14 h salvo corrección posterior a la salida
                corrected: correctionCovers('corrected_at' in s ? s.corrected_at : null, s.check_out),
            }));
            const buckets: BucketRow[] = scans.map(r => {
                // Las cubetas del panel son del día que se mira
                const scannedAt = r.scanned_at || r.created_at || now.toISOString();
                return {
                    pickerId: p.id,
                    scannedAt,
                    orchardId: r.orchard_id ?? null,
                    variety: r.variety ?? null,
                    pieceRate: pieceRateOn(rates, r.orchard_id ?? defaultOrchard, r.variety, nzDateOf(scannedAt), pieceRate),
                };
            });
            const [range] = payForRange({ attendance, buckets, pieceRate, minWage: minWageOf, now });
            const day = range?.dayDetails.find(d => d.date === today) ?? range?.dayDetails[0];

            // De dónde salen las horas (mismo significado que shiftHours)
            const hoursSource: HoursSource = shifts.length === 0
                ? shiftHours({ scanTimes: buckets.map(b => b.scannedAt) }).source
                : shifts.some(s => !s.check_out) ? 'open_shift' : 'timesheet';
            const hours = day?.hours ?? 0;
            const total = day?.total ?? 0;

            return {
                pickerId: p.id,
                pickerName: p.name,
                bins,
                hoursWorked: hours,
                hoursSource,
                earned: total,
                pieceRateEarnings: day?.pieceEarnings ?? 0,
                holidayPremium: day?.holidayPremium ?? 0,
                minWage: minWageOf(p.id, today),
                topUp: day?.topUp ?? 0,
                costPerBin: bins > 0 ? total / bins : 0,
                teamLeaderId: p.team_leader_id,
            };
        })
        .filter(m => m.bins > 0 || m.hoursSource === 'timesheet' || m.hoursSource === 'open_shift');
}
