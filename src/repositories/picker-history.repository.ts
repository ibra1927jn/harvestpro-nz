/**
 * Picker History Repository — Domain queries for picker history data
 * 
 * Extracts all Supabase queries from picker-history.service.ts
 */
import { supabase } from '@/services/supabase';
import { fetchAllRows } from '@/utils/fetchAllRows';
import { PAY_CONTRACT_STATUSES, type ContractRate } from '@/services/harvestMetrics/pay';

/** Inspección de un picker (qc_inspections o la tabla antigua, sin criterios) */
export interface PickerInspectionRow {
    quality_grade: string | null;
    created_at: string | null;
    /** {ladder: 'ok'|'warn'|'bad', ...} o null (inspección solo con nota) */
    criteria?: unknown;
    score?: number | null;
    row_number?: number | null;
}

// Lo que no se puede leer se lanza: vacío es «no hay» (días sin horas, sin inspecciones)
export const pickerHistoryRepository = {
    /** Get picker profile by ID (null = no existe o no la puede ver) */
    async getPickerById(pickerId: string) {
        const { data, error } = await supabase
            .from('pickers')
            .select('*')
            .eq('id', pickerId)
            .single();
        if (error?.code === 'PGRST116') return null;
        if (error) throw error;
        return data;
    },

    /** Get user's full_name by ID */
    async getUserName(userId: string): Promise<string | null> {
        const { data } = await supabase
            .from('users')
            .select('full_name')
            .eq('id', userId)
            .single();
        return data?.full_name || null;
    },

    /** Get attendance records for a picker since a given date */
    async getAttendanceSince(pickerId: string, sinceDate: string) {
        const { data, error } = await supabase
            .from('daily_attendance')
            .select('*')
            .eq('picker_id', pickerId)
            .is('deleted_at', null)
            .gte('date', sinceDate)
            .order('date', { ascending: false });
        if (error) throw error;
        return data || [];
    },

    /** Get bucket records for a picker since a given ISO timestamp */
    async getBucketRecordsSince(pickerId: string, sinceIso: string) {
        // Paginado: un picker rápido pasa de 1000 cubetas en 14 días
        return fetchAllRows((from, to) =>
            supabase
                .from('bucket_records')
                .select('*')
                .eq('picker_id', pickerId)
                .gte('scanned_at', sinceIso)
                .order('scanned_at', { ascending: false })
                .order('id')
                .range(from, to)
        );
    },

    /**
     * Días (NZ) en que la persona trabajó también en otro huerto (solo fechas,
     * picker_days_elsewhere): el manager no lee los fichajes de allí
     * (migración 20261027070000). Sin respuesta: ninguno.
     */
    async getDaysElsewhere(pickerId: string, sinceDate: string): Promise<Set<string>> {
        const { data, error } = await supabase.rpc('picker_days_elsewhere', { p_picker_id: pickerId, p_since: sinceDate });
        if (error || !Array.isArray(data)) return new Set();
        return new Set((data as { day: string }[]).map(r => String(r.day).slice(0, 10)));
    },

    /**
     * Contratos de la persona que cuentan para el pago (también terminados).
     * El team leader no lee contratos (RLS): le llega vacío.
     */
    async getContracts(pickerId: string): Promise<ContractRate[]> {
        const { data, error } = await supabase
            .from('contracts')
            .select('hourly_rate, hourly_rate_history, start_date, end_date, status, updated_at')
            .eq('employee_id', pickerId)
            .is('deleted_at', null)
            .in('status', [...PAY_CONTRACT_STATUSES]);
        if (error) throw error;
        return (data ?? []) as ContractRate[];
    },

    /** Get quality inspections for a picker since a given ISO timestamp */
    async getInspectionsSince(pickerId: string, sinceIso: string): Promise<PickerInspectionRow[]> {
        // Las inspecciones de la app de Calidad están en qc_inspections (columna
        // grade, y desde 2026-10 criterios, puntuación y fila). quality_inspections
        // (la tabla antigua) siempre volvía vacía y ya no se consulta (auditoría
        // 2026-10-23, punto 7; la tabla no se borra).
        const qc = await supabase.from('qc_inspections').select('grade, inspected_at, criteria, score, row_number')
            .eq('picker_id', pickerId).gte('inspected_at', sinceIso);
        if (qc.error) throw qc.error;
        return ((qc.data || []) as Array<{ grade: string; inspected_at: string | null; criteria?: unknown; score?: number | null; row_number?: number | null }>)
            .map(i => ({
                quality_grade: i.grade,
                created_at: i.inspected_at, // cuándo se hizo, no cuándo llegó
                criteria: i.criteria ?? null,
                score: i.score ?? null,
                row_number: i.row_number ?? null,
            }));
    },

    /** Get day setups for an orchard since a given date */
    async getDaySetupsSince(orchardId: string, sinceDate: string) {
        const { data, error } = await supabase
            .from('day_setups')
            .select('date, variety, piece_rate, min_wage_rate')
            .eq('orchard_id', orchardId)
            .gte('date', sinceDate)
            .order('date', { ascending: false });
        if (error) throw error;
        return data || [];
    },
};
