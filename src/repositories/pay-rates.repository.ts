/**
 * Datos de huertos y contratos para el pago. Los precios por cubeta están en
 * piece-rates.repository.ts (por día, huerto y variedad).
 */
import { supabase } from '@/services/supabase';
import { PAY_CONTRACT_STATUSES, type ContractRate } from '@/services/harvestMetrics/pay';
import { fetchAllRows } from '@/utils/fetchAllRows';

/** Nombres de los huertos de la empresa (para el detalle de nómina) */
export async function loadOrchardNames(): Promise<Record<string, string>> {
    const { data } = await supabase.from('orchards').select('id, name');
    const out: Record<string, string> = {};
    for (const o of (data ?? []) as { id: string; name: string | null }[]) out[o.id] = o.name ?? o.id.slice(0, 8);
    return out;
}

/** Contratos de la empresa que cuentan para el pago (también los terminados), con su tarifa */
export function getContractRates(): Promise<(ContractRate & { employee_id: string })[]> {
    return fetchAllRows((from, to) => supabase
        .from('contracts')
        .select('employee_id, hourly_rate, hourly_rate_history, start_date, end_date, status, updated_at')
        .is('deleted_at', null)
        .in('status', [...PAY_CONTRACT_STATUSES])
        .order('id')
        .range(from, to));
}

/** Los contratos de cada persona, como los pide el cálculo de pago */
export function contractRatesByPerson(rows: ReadonlyArray<ContractRate & { employee_id: string }>): Map<string, ContractRate[]> {
    const out = new Map<string, ContractRate[]>();
    for (const { employee_id, ...contract } of rows) out.set(employee_id, [...(out.get(employee_id) ?? []), contract]);
    return out;
}
