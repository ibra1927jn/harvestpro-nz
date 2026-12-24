/**
 * Leave Repository — consultas de la tabla leave_requests (ausencias y permisos).
 *
 * Solo acceso a datos; la lógica (quién puede, qué estado) está en
 * services/leave.service.ts y en las políticas RLS de la tabla.
 */
import { supabase } from '@/services/supabase';
import { fetchAllRows } from '@/utils/fetchAllRows';
import type { NewLeaveRequest, ValidatedLeaveRequest } from '@/schemas/zod.schemas';
import { ChangedMeanwhileError } from '@/utils/changedMeanwhileError';

type LeaveRequestStatus = ValidatedLeaveRequest['status'];
const DUPLICATE_KEY = '23505';

// Un solo literal: el tipado de supabase-js no entiende una cadena concatenada
const COLUMNS = 'id, orchard_id, picker_id, type, start_date, end_date, half_day, reason, status, requested_by, decided_by, decided_at, decision_note, created_at, updated_at';

// Quién falta y qué días: lo que necesitan el pase de lista y Equipos. El tipo solo
// lo pide Nómina; el motivo y la nota de RRHH no salen de aquí
const DAY_COLUMNS = 'id, picker_id, start_date, end_date, half_day, status';
const DAY_COLUMNS_WITH_TYPE = 'id, picker_id, start_date, end_date, half_day, status, type';

/** Fila tal cual llega de la BD (se valida con Zod en el servicio) */
export type LeaveRequestRow = Record<string, unknown>;

export const leaveRepository = {
    /**
     * Ausencias que tocan un rango de fechas (solapan: empiezan antes del fin
     * y acaban después del inicio). Toda la empresa salvo que se pase huerto.
     * Por páginas con orden estable: una temporada entera pasa de 1000 filas.
     */
    async listInRange(from: string, to: string, orchardId?: string): Promise<LeaveRequestRow[]> {
        return fetchAllRows<LeaveRequestRow>((start, end) => {
            let query = supabase
                .from('leave_requests')
                .select(COLUMNS)
                .is('deleted_at', null)
                .lte('start_date', to)
                .gte('end_date', from);
            if (orchardId) query = query.eq('orchard_id', orchardId);
            return query.order('id').range(start, end);
        });
    },

    /** Ausencias aprobadas que cubren un día en un huerto, sin motivo ni nota */
    async listOnDay(ymd: string, orchardId: string, withType = false): Promise<LeaveRequestRow[]> {
        return fetchAllRows<LeaveRequestRow>((start, end) => {
            const table = supabase.from('leave_requests');
            const query = withType ? table.select(DAY_COLUMNS_WITH_TYPE) : table.select(DAY_COLUMNS);
            return query
                .eq('orchard_id', orchardId)
                .eq('status', 'approved')
                .is('deleted_at', null)
                .lte('start_date', ymd)
                .gte('end_date', ymd)
                .order('id')
                .range(start, end);
        });
    },

    /** Historial de una persona, la más reciente primero */
    async listByPerson(pickerId: string): Promise<LeaveRequestRow[]> {
        return fetchAllRows<LeaveRequestRow>((start, end) => supabase
            .from('leave_requests')
            .select(COLUMNS)
            .eq('picker_id', pickerId)
            .is('deleted_at', null)
            .order('start_date', { ascending: false })
            .order('id')
            .range(start, end));
    },

    /** Lo que pidió una persona (el team leader) desde una fecha, lo más nuevo primero */
    async listRequestedBy(userId: string, sinceYmd: string): Promise<LeaveRequestRow[]> {
        return fetchAllRows<LeaveRequestRow>((start, end) => supabase
            .from('leave_requests')
            .select(COLUMNS)
            .eq('requested_by', userId)
            .is('deleted_at', null)
            .gte('end_date', sinceYmd)
            .order('created_at', { ascending: false })
            .order('id')
            .range(start, end));
    },

    /**
     * Nueva ausencia. Lanza el error para que la pantalla lo diga. Si ya estaba con
     * ese id (se guardó y se perdió la respuesta) está hecha: se devuelve esa fila.
     */
    async insert(row: NewLeaveRequest): Promise<LeaveRequestRow> {
        const { data, error } = await supabase
            .from('leave_requests')
            .insert([row])
            .select(COLUMNS)
            .single();
        if (error && row.id && error.code === DUPLICATE_KEY) {
            const { data: saved } = await supabase.from('leave_requests').select(COLUMNS).eq('id', row.id).maybeSingle();
            if (saved) return saved as LeaveRequestRow;
        }
        if (error) throw error;
        return data as LeaveRequestRow;
    },

    /**
     * Cambia el estado por el id, solo si sigue en el que enseñaba la pantalla: el
     * «no» de otra persona de RRHH, con su motivo, se perdía al aprobarla desde una
     * agenda vieja. Si la política RLS no deja (p. ej. la propia ausencia) no
     * vuelve fila: se avisa en vez de decir que se guardó.
     */
    async setStatus(
        id: string,
        updates: { status: 'approved' | 'rejected' | 'cancelled'; decided_by: string | null; decided_at: string; decision_note: string | null },
        shownStatus: LeaveRequestStatus,
    ): Promise<LeaveRequestRow> {
        const { data, error } = await supabase
            .from('leave_requests')
            .update(updates)
            .eq('id', id)
            .eq('status', shownStatus)
            .select(COLUMNS)
            .maybeSingle();
        if (error) throw error;
        if (!data) {
            const now = (await supabase.from('leave_requests').select(COLUMNS).eq('id', id).maybeSingle()).data as LeaveRequestRow | null;
            // La misma decisión de la misma persona: la guardó el intento cuya respuesta se perdió
            if (now?.status === updates.status && now.decided_by === updates.decided_by && now.decision_note === updates.decision_note) return now;
            if (now && now.status !== shownStatus) throw new ChangedMeanwhileError();
            throw new Error('Leave request not found or not allowed');
        }
        return data as LeaveRequestRow;
    },
};
