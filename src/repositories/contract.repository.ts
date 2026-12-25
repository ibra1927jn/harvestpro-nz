/**
 * Contract Repository — Domain queries for contracts table
 */
import { supabase } from '@/services/supabase';
import { todayNZST } from '@/utils/nzst';
import { fetchInChunks } from '@/utils/fetchInChunks';
import { fetchAllRows } from '@/utils/fetchAllRows';
import { ChangedMeanwhileError } from '@/utils/changedMeanwhileError';
import type { ContractRate } from '@/services/harvestMetrics/pay';

export interface OpenContractRow {
    id: string;
    employee_id: string;
    status: string;
    end_date: string | null;
}

/** Lo que vuelve al guardar: la versión nueva y lo que dice su tarifa cada día (contractRateOn) */
const SAVED = 'id, updated_at, status, start_date, end_date, hourly_rate, hourly_rate_history';

export const contractRepository2 = {
    /**
     * Contratos abiertos (borrador, activo o caducando) para el resumen de
     * RRHH: de ahí salen los pendientes (borradores, caducando y activos sin
     * copia firmada). Por páginas: una empresa grande pasa de 1000 contratos.
     */
    async listOpen(orchardId?: string): Promise<OpenContractRow[]> {
        return fetchAllRows<OpenContractRow>((from, to) => {
            let query = supabase
                .from('contracts')
                .select('id, employee_id, status, end_date')
                .in('status', ['draft', 'active', 'expiring'])
                .is('deleted_at', null);
            if (orchardId) query = query.eq('orchard_id', orchardId);
            return query.order('id').range(from, to);
        });
    },

    /** Get all contracts with full details (ordered by status + end_date) */
    async getAll(orchardId?: string) {
        let query = supabase
            .from('contracts')
            .select('id, employee_id, type, status, start_date, end_date, hourly_rate, notes, created_at, updated_at')
            .order('status')
            .order('end_date', { ascending: true, nullsFirst: false });
        if (orchardId) query = query.eq('orchard_id', orchardId);
        const { data, error } = await query;
        if (error) throw error;
        return data || [];
    },

    /** Get contracts expiring within N days */
    async getExpiringSoon(orchardId: string | undefined, today: string, cutoffDate: string) {
        let query = supabase
            .from('contracts')
            .select('id, employee_id, type, end_date, hourly_rate')
            .not('end_date', 'is', null)
            .lte('end_date', cutoffDate)
            .gte('end_date', today)
            .in('status', ['active', 'expiring']);
        if (orchardId) query = query.eq('orchard_id', orchardId);
        const { data, error } = await query;
        if (error) throw error;
        return data || [];
    },

    /** Get expired contracts still marked active */
    async getExpiredButActive(orchardId?: string) {
        const today = todayNZST();
        let query = supabase
            .from('contracts')
            .select('id, employee_id')
            .lt('end_date', today)
            .eq('status', 'active');
        if (orchardId) query = query.eq('orchard_id', orchardId);
        const { data, error } = await query;
        if (error) throw error;
        return data || [];
    },

    /** Contratos vigentes de estas personas. Lanza si no se pueden leer: vacío es «sin contrato» */
    async getByEmployeeIds(employeeIds: string[]) {
        if (employeeIds.length === 0) return [];
        // Por trozos: con toda la plantilla en la URL el servidor daba 414 y
        // todos salían sin contrato
        const rows = await fetchInChunks(employeeIds, (ids, from, to) =>
            supabase
                .from('contracts')
                .select('id, employee_id, type, status, start_date, end_date, hourly_rate, updated_at')
                .in('employee_id', ids)
                .in('status', ['active', 'expiring'])
                .is('deleted_at', null)
                .order('start_date', { ascending: false })
                .order('id')
                .range(from, to),
        );
        return rows.sort((a, b) => String(b.start_date).localeCompare(String(a.start_date)));
    },

    /** Nuevo contrato (RRHH). Lanza el error para que la pantalla lo diga. */
    async insertOne(row: {
        employee_id: string; orchard_id: string; type: string; status: string;
        start_date: string; end_date: string | null; hourly_rate: number;
        notes?: string | null; created_by?: string | null;
    }) {
        const { data, error } = await supabase.from('contracts').insert([row]).select().single();
        if (error) throw error;
        return data;
    },

    /**
     * Cambia un contrato por SU id. Lanza si no existe o no se puede, y con
     * `seenVersion` (su updated_at en pantalla) también si otra persona lo cambió
     * mientras: renovar desde una lista vieja resucitaba uno terminado. Devuelve cómo
     * ha quedado.
     */
    async updateOne(contractId: string, updates: Record<string, unknown>, seenVersion?: string): Promise<ContractRate> {
        const query = supabase.from('contracts').update(updates).eq('id', contractId);
        const { data, error } = await (seenVersion ? query.eq('updated_at', seenVersion) : query).select(SAVED).maybeSingle();
        if (error) throw error;
        if (data) return data as ContractRate;
        if (seenVersion) {
            const { data } = await supabase.from('contracts').select('*').eq('id', contractId).maybeSingle();
            const now = data as (ContractRate & Record<string, unknown>) | null;
            if (now && now.updated_at !== seenVersion) {
                // Ya está como se pide: lo guardó el intento cuya respuesta se perdió
                if (Object.entries(updates).every(([field, value]) => now[field] === value)) return now;
                throw new ChangedMeanwhileError();
            }
        }
        throw new Error('Contract not found or not allowed');
    },

    /**
     * Termina un contrato: acaba hoy (día NZ) si no tenía fecha de fin o la
     * pactada es más tarde, y nómina paga su tarifa por los días que cubrió. Si
     * ya había acabado, o aún no había empezado, sus fechas no se tocan.
     */
    async terminate(contractId: string, updates: Record<string, unknown> = {}, seenVersion?: string): Promise<ContractRate> {
        const today = todayNZST();
        const query = supabase.from('contracts')
            .update({ ...updates, status: 'terminated', end_date: today })
            .eq('id', contractId).or(`end_date.is.null,end_date.gt.${today}`).lte('start_date', today);
        const { data, error } = await (seenVersion ? query.eq('updated_at', seenVersion) : query).select(SAVED).maybeSingle();
        if (error) throw error;
        return data ? data as ContractRate : this.updateOne(contractId, { ...updates, status: 'terminated' }, seenVersion);
    },
};
