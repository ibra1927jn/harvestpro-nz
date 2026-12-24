/**
 * Bin Repository — Domain queries for bins table
 */
import { supabase } from '@/services/supabase';
import { fetchAllRows } from '@/utils/fetchAllRows';

export const binRepository = {
    /**
     * Bins del huerto: solo las columnas que usa la app (el historial de
     * movimientos y la ubicación no se muestran). Se pide en cada arranque y en
     * cada desbloqueo del móvil (prueba de carga 2026-10-21).
     */
    async getByOrchard(orchardId: string) {
        // Todos, por páginas: un bin que no llegaba al móvil se registraba otra vez al escanearlo
        return fetchAllRows((from, to) =>
            supabase
                .from('bins')
                .select('id, bin_code, status, variety, filled_at, fill_started_at, deleted_at')
                .eq('orchard_id', orchardId)
                .is('deleted_at', null)
                .order('id')
                .range(from, to)
        );
    },

    /** Alta de un bin (los runners pueden darlos de alta en su huerto) */
    async insert(bin: { id: string; orchard_id: string; bin_code: string; status: string; status_at?: string }): Promise<void> {
        const { error } = await supabase.from('bins').insert([bin]);
        if (error) throw error;
    },

    /** Vuelve a usar un bin dado de baja. false = no estaba de baja */
    async reviveRetired(binId: string, status: string, at?: string): Promise<boolean> {
        const { data, error } = await supabase
            .from('bins')
            .update({ deleted_at: null, status, filled_at: null, ...(at ? { status_at: at } : {}) })
            .eq('id', binId)
            .not('deleted_at', 'is', null)
            .select('id');
        if (error) throw error;
        return (data?.length ?? 0) > 0;
    },

    /** Cambia el estado. Con `at` (hora del móvil), solo si nadie lo cambió después */
    async updateStatus(binId: string, status: string, filledAt: string | null, at?: string): Promise<void> {
        const query = supabase
            .from('bins')
            .update({ status, filled_at: filledAt, ...(at ? { status_at: at } : {}) })
            .eq('id', binId);
        const { error } = await (at ? query.or(`status_at.is.null,status_at.lte."${at}"`) : query);
        if (error) throw error;
    },
};
