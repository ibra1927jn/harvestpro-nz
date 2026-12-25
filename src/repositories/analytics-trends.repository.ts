/**
 * Analytics Trends Repository — Domain queries for day_closures, daily_attendance, bucket_records
 */
import { supabase } from '@/services/supabase';
import { fetchAllRows } from '@/utils/fetchAllRows';
import { nzMidnight, nzEndOfDay } from '@/utils/nzst';
import { bucketsByDay, type DailyAggregate } from '@/services/harvestMetrics/buckets';
import { savedCopyAt } from '@/services/savedCopy';

/** Para poner al día lo ya leído: con `deleted_at` solo al pedir cambios */
interface Changeable { id: string; deleted_at?: string | null }
type PaidShift = Changeable & { picker_id: string; orchard_id?: string | null; date: string; check_in: string | null; check_out: string | null; break_start: string | null; break_minutes: number | null };
type PaidBucket = Changeable & { picker_id: string; variety?: string | null; scanned_at: string; quality_grade: string | null };
export interface PayInputs {
    attendance: PaidShift[];
    buckets: PaidBucket[];
    /** Hora de la copia más vieja de este móvil con la que se contestó alguna página; sin ella, todo es del servidor */
    copyAt?: number;
}

export const analyticsTrendsRepository = {
    /**
     * Fichajes y cubetas de un rango de días NZ — entrada del cálculo único de pago.
     * Con `changedSince`, solo lo que cambió desde esa hora, también lo borrado.
     */
    async getPayInputs(orchardId: string, startDate: string, endDate: string, changedSince?: string): Promise<PayInputs> {
        const deletedAt = changedSince ? ', deleted_at' : '';
        let copyAt = Infinity;
        const page = async <T>(table: string, query: PromiseLike<{ data: unknown; error: unknown }>) => {
            const { data, error } = await query;
            copyAt = Math.min(copyAt, savedCopyAt(table) ?? Infinity);
            return { data: data as T[] | null, error };
        };
        const [attendance, buckets] = await Promise.all([
            fetchAllRows<PaidShift>((from, to) => {
                const rows = supabase
                    .from('daily_attendance')
                    .select(`id, picker_id, orchard_id, date, check_in, check_out, break_start, break_minutes, corrected_at${deletedAt}`)
                    .eq('orchard_id', orchardId)
                    .gte('date', startDate)
                    .lte('date', endDate);
                return page('daily_attendance', (changedSince ? rows.gte('updated_at', changedSince) : rows.is('deleted_at', null))
                    .order('id')
                    .range(from, to));
            }),
            // Sin orchard_id: es el que se pide, y son miles de filas
            fetchAllRows<PaidBucket>((from, to) => {
                const rows = supabase
                    .from('bucket_records')
                    .select(`id, picker_id, variety, scanned_at, quality_grade${deletedAt}`)
                    .eq('orchard_id', orchardId)
                    .gte('scanned_at', nzMidnight(startDate))
                    .lte('scanned_at', nzEndOfDay(endDate));
                return page('bucket_records', (changedSince ? rows.gte('updated_at', changedSince) : rows.is('deleted_at', null))
                    .order('scanned_at') // el índice da el orden: sin reordenar todo en cada página
                    .order('id')
                    .range(from, to));
            }),
        ]);
        return { attendance, buckets, ...(copyAt < Infinity ? { copyAt } : {}) };
    },

    /** Get bucket records for a date range grouped by row */
    async getBucketsByRowInRange(orchardId: string, startDate: string, endDate: string) {
        // Paginado (un solo día de huerto pasa de las 1000 filas que corta
        // PostgREST: el mapa de calor salía con un tercio de las cubetas) y con
        // la medianoche NZ (antes 'T00:00:00' se leía como UTC: 13 h de desfase).
        // Prueba de carga 2026-10-21.
        return fetchAllRows<{ row_number: number | null; picker_id: string; scanned_at: string; quality_grade: string | null }>((from, to) =>
            supabase
                .from('bucket_records')
                .select('row_number, picker_id, scanned_at, quality_grade')
                .eq('orchard_id', orchardId)
                .is('deleted_at', null)
                .gte('scanned_at', nzMidnight(startDate))
                .lte('scanned_at', nzEndOfDay(endDate))
                .order('scanned_at')
                .order('id')
                .range(from, to));
    },

    /** Get day closures for a date range */
    async getDayClosures(orchardId: string, startDate: string, endDate: string) {
        const { data, error } = await supabase
            .from('day_closures')
            .select('*')
            .eq('orchard_id', orchardId)
            .gte('date', startDate)
            .lte('date', endDate)
            .order('date');
        if (error) throw error;
        return data || [];
    },

    /** Fecha y persona de cada fichaje del rango (paginado: 14 días pasan de 1000) */
    async getAttendanceDates(orchardId: string, startDate: string, endDate: string): Promise<{ date: string; picker_id: string }[]> {
        return fetchAllRows((from, to) =>
            supabase
                .from('daily_attendance')
                .select('date, picker_id')
                .eq('orchard_id', orchardId)
                .is('deleted_at', null)
                .gte('date', startDate)
                .lte('date', endDate)
                .order('id')
                .range(from, to));
    },

    /**
     * Agrega bucket_records por día calendario NZ para un rango de fechas.
     *
     * Por qué no usar day_closures: esa tabla solo existe cuando el manager
     * ejecuta DayClosureButton. En desarrollo y en días sin cierre explícito
     * está vacía → los charts mostrarían demo data. Este método agrega
     * directamente desde la fuente de verdad.
     *
     * Rango UTC calculado explícitamente desde NZ:
     * - NZ usa NZST (UTC+12, abril–septiembre) o NZDT (UTC+13, octubre–marzo).
     * - Buffer = 14h = max offset (13h NZDT) + 1h de margen para transiciones DST.
     * - Garantiza cubrir medianoche NZ en ambos regímenes sin perder filas en el borde.
     *
     * Paginación: supabase-js tiene page size por defecto de 1000 filas.
     * Con ~2000 scans/día × 7 días = 14.000 filas, es necesario paginar
     * para no truncar los resultados.
     */
    async getDailyAggregates(
        orchardId: string,
        startDate: string,
        endDate: string,
    ): Promise<DailyAggregate[]> {
        // NZ usa NZST (UTC+12, abril–septiembre) o NZDT (UTC+13, octubre–marzo).
        // Buffer = 14h = max offset (13h NZDT) + 1h de margen para transiciones DST.
        // Garantiza cubrir medianoche NZ en ambos regímenes sin perder filas en el borde.
        const utcFrom = new Date(`${startDate}T00:00:00Z`);
        utcFrom.setUTCHours(utcFrom.getUTCHours() - 14);
        const utcFromStr = utcFrom.toISOString();

        // End: endDate+1 00:00 UTC cubre hasta las 11:00-12:00 UTC del día siguiente → holgura completa.
        const utcTo = new Date(`${endDate}T00:00:00Z`);
        utcTo.setUTCDate(utcTo.getUTCDate() + 1);
        const utcToStr = utcTo.toISOString();

        // Paginación completa: 1000 filas por página (default supabase-js)
        const PAGE_SIZE = 1000;
        type Row = { scanned_at: string; picker_id: string | null; quality_grade: string | null };
        const allRows: Row[] = [];
        let page = 0;

        // eslint-disable-next-line no-constant-condition
        while (true) {
            const from = page * PAGE_SIZE;
            const to = from + PAGE_SIZE - 1;

            const { data, error } = await supabase
                .from('bucket_records')
                .select('scanned_at, picker_id, quality_grade')
                .eq('orchard_id', orchardId)
                .gte('scanned_at', utcFromStr)
                .lt('scanned_at', utcToStr)
                .is('deleted_at', null)
                .order('scanned_at')
                .order('id') // desempate estable entre páginas (horas repetidas)
                .range(from, to);

            if (error) throw error;
            if (!data || data.length === 0) break;

            allRows.push(...(data as Row[]));

            if (data.length < PAGE_SIZE) break; // última página
            page++;
        }

        return bucketsByDay(allRows, startDate, endDate); // sin los días que trae el margen UTC
    },
};
