/**
 * export-payroll-formats.service.ts
 * NZ Payroll format adapters: Xero & PaySauce CSV generation
 */
import type { PayrollExportData } from './export.service';
import { round2 } from '@/services/harvestMetrics/pay';
import { escapeCsvCell as escCsv } from '@/utils/escape';


/**
 * Cantidad y tarifa de la línea de complemento al mínimo, de forma que
 * cantidad × tarifa dé EXACTAMENTE el importe (si el programa de nómina
 * recalcula la línea, no puede perder céntimos). Cantidad = horas con tarifa
 * de 4 decimales; si aun así no cuadra (o no hay horas), 1 × importe.
 */
export function topUpQuantityRate(hours: number, amount: number): [string, string] {
    const qty = Number(hours.toFixed(2));
    if (qty > 0) {
        const rate = (amount / qty).toFixed(4);
        if (Math.round(qty * Number(rate) * 100) === Math.round(amount * 100)) return [qty.toFixed(2), rate];
    }
    return ['1', amount.toFixed(2)];
}

/**
 * Lo que se paga además de las cubetas, con su nombre: el jornal de quien cobra
 * por horas son horas normales, no un complemento al mínimo. Las partes suman
 * siempre holidayPremium + minimumTopUp.
 */
function besidesBuckets(p: PayrollExportData['crew'][number]) {
    const { hours, ordinary, holidayPremium } = p.hourlyPay ?? { hours: 0, ordinary: 0, holidayPremium: 0 };
    return {
        ordinary: { hours, amount: ordinary },
        holiday: round2((p.holidayPremium ?? 0) + holidayPremium),
        topUp: { hours: p.hours - hours, amount: round2(p.minimumTopUp - ordinary - holidayPremium) },
    };
}

// =============================================
// XERO PAYROLL FORMAT
// =============================================

/**
 * Generate CSV in Xero Payroll import format.
 * Xero expects: Employee ID, Employee Name, Earnings Rate Name, Hours/Quantity, Rate, Amount
 */
export function generateXeroCSV(data: PayrollExportData): string {
    const headers = [
        'Employee ID', 'Employee Name', 'Earnings Rate Name',
        'Hours/Quantity', 'Rate', 'Amount',
    ];

    const rows: string[][] = [];

    // Cobra lo mayor entre cubetas y mínimo: líneas de cubetas (una por variedad
    // y precio) + complemento al mínimo si lo hay. Nunca las dos cosas enteras.
    // Cada nombre tiene que existir como concepto de pago en Xero.
    data.crew.forEach(p => {
        const lines = p.pieceLines?.length
            ? p.pieceLines
            : p.buckets > 0 ? [{ variety: '', rate: p.pieceEarnings / p.buckets, buckets: p.buckets, earnings: p.pieceEarnings }] : [];
        for (const l of lines) {
            if (l.buckets <= 0) continue;
            rows.push([
                escCsv(p.employeeId), escCsv(p.name),
                escCsv(l.variety && l.variety !== '—' ? `Piece Rate - ${l.variety}` : 'Piece Rate Earnings'),
                l.buckets.toString(),
                l.rate.toFixed(2),
                l.earnings.toFixed(2),
            ]);
        }
        const { ordinary, holiday, topUp } = besidesBuckets(p);
        if (ordinary.amount > 0) {
            rows.push([
                escCsv(p.employeeId), escCsv(p.name), 'Ordinary Hours',
                ...topUpQuantityRate(ordinary.hours, ordinary.amount),
                ordinary.amount.toFixed(2),
            ]);
        }
        // Festivo trabajado: la media parte extra de lo ganado
        if (holiday > 0) {
            rows.push([
                escCsv(p.employeeId), escCsv(p.name), 'Public Holiday Premium',
                '1', holiday.toFixed(2), holiday.toFixed(2),
            ]);
        }
        if (topUp.amount > 0) {
            rows.push([
                escCsv(p.employeeId), escCsv(p.name), 'Minimum Wage Top-Up',
                ...topUpQuantityRate(topUp.hours, topUp.amount),
                topUp.amount.toFixed(2),
            ]);
        }
    });

    return [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
}

// =============================================
// PAYSAUCE FORMAT
// =============================================

/**
 * Generate CSV in PaySauce import format.
 * PaySauce expects: Employee Number, Pay Type, Description, Quantity, Rate, Amount
 */
export function generatePaySauceCSV(data: PayrollExportData): string {
    const headers = [
        'Employee Number', 'Pay Type', 'Description', 'Quantity', 'Rate', 'Amount',
    ];

    const rows: string[][] = [];

    data.crew.forEach(p => {
        if (p.hours <= 0 && p.totalEarnings <= 0 && p.buckets <= 0) return;
        const lines = p.pieceLines?.length
            ? p.pieceLines
            : p.buckets > 0 ? [{ variety: '', rate: p.pieceEarnings / p.buckets, buckets: p.buckets, earnings: p.pieceEarnings }] : [];
        for (const l of lines) {
            if (l.buckets <= 0) continue;
            rows.push([
                escCsv(p.employeeId), 'PIECE',
                escCsv(`Harvest ${l.variety && l.variety !== '—' ? l.variety + ' ' : ''}buckets (${p.hours.toFixed(2)}h worked)`),
                l.buckets.toString(), l.rate.toFixed(2), l.earnings.toFixed(2),
            ]);
        }
        const { ordinary, holiday, topUp } = besidesBuckets(p);
        if (ordinary.amount > 0) {
            rows.push([
                escCsv(p.employeeId), 'ORDINARY',
                escCsv(`Ordinary hours (${ordinary.hours.toFixed(2)}h)`),
                ...topUpQuantityRate(ordinary.hours, ordinary.amount),
                ordinary.amount.toFixed(2),
            ]);
        }
        if (holiday > 0) {
            rows.push([
                escCsv(p.employeeId), 'PUBLIC_HOLIDAY',
                escCsv(`Public holiday premium (time and a half${p.hourlyPay ? '' : ' on piece earnings'})`),
                '1', holiday.toFixed(2), holiday.toFixed(2),
            ]);
        }
        if (topUp.amount > 0 || (lines.length === 0 && ordinary.amount === 0)) {
            rows.push([
                escCsv(p.employeeId), 'MIN_WAGE_TOPUP',
                escCsv(`Minimum wage top-up (${topUp.hours.toFixed(2)}h)`),
                ...topUpQuantityRate(topUp.hours, topUp.amount),
                topUp.amount.toFixed(2),
            ]);
        }
    });

    return [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
}
