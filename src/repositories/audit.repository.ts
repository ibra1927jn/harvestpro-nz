/**
 * Audit Repository — Domain queries for audit_logs table
 */
import { supabase } from '@/services/supabase';
import { logger } from '@/utils/logger';
import { addDaysYMD, nzMidnight } from '@/utils/nzst';

export type AuditAction = 'INSERT' | 'UPDATE' | 'DELETE' | 'CUSTOM';

export interface AuditRow {
    id: string;
    user_id: string | null;
    user_email: string | null;
    action: AuditAction;
    table_name: string;
    record_id: string | null;
    old_values: Record<string, unknown> | null;
    new_values: Record<string, unknown> | null;
    ip_address: string | null;
    user_agent: string | null;
    created_at: string;
}
export type AuditCursor = Pick<AuditRow, 'created_at' | 'id'>;
export type AuditExportRow = Pick<AuditRow, 'id' | 'created_at' | 'user_email' | 'action' | 'table_name' | 'record_id'>;
const EXPORT_COLUMNS = 'id, created_at, user_email, action, table_name, record_id';

/** Días del calendario de NZ ('YYYY-MM-DD'), los dos incluidos enteros */
export interface AuditFilters {
    fromDay?: string;
    toDay?: string;
    tableName?: string;
    action?: AuditAction;
}

/** Lo que cabe en un archivo: unas 4 semanas de temporada con 3 huertos. Para más, por tramos de fechas */
export const AUDIT_EXPORT_MAX = 50_000;

export const auditRepository = {
    /** Insert a single audit log entry (best-effort) */
    async insertSafe(entry: Record<string, unknown>) {
        const { error } = await supabase.from('audit_logs').insert([entry]);
        if (error) logger.error('[AuditRepo] Audit log insert failed — compliance gap:', error);
    },

    /** Batch-insert audit logs */
    async insertBatch(logs: Record<string, unknown>[]) {
        const { error } = await supabase.from('audit_logs').insert(logs);
        if (error) throw error;
    },

    /**
     * Una página de cambios, los últimos primero; `after` es la última fila que ya se
     * tiene. Se sigue por hora e id: los cambios de una misma transacción comparten la
     * hora exacta, y con la hora sola se saltaría alguno.
     */
    async queryPage(filters: AuditFilters, page: { limit: number; after?: AuditCursor; columns?: string }): Promise<AuditRow[]> {
        let query = supabase.from('audit_logs').select(page.columns ?? '*')
            .order('created_at', { ascending: false })
            .order('id', { ascending: false })
            .limit(page.limit);
        if (filters.fromDay) query = query.gte('created_at', nzMidnight(filters.fromDay));
        if (filters.toDay) query = query.lt('created_at', nzMidnight(addDaysYMD(filters.toDay, 1)));
        if (filters.tableName) query = query.eq('table_name', filters.tableName);
        if (filters.action) query = query.eq('action', filters.action);
        if (page.after) {
            // created_at vuelve tal cual llegó: pasarla por Date pierde los microsegundos.
            // El lte sobra para el resultado, pero hace que el índice empiece ahí
            const { created_at, id } = page.after;
            query = query.lte('created_at', created_at).or(`created_at.lt."${created_at}",and(created_at.eq."${created_at}",id.lt.${id})`);
        }
        const { data, error } = await query;
        if (error) throw error;
        return (data ?? []) as unknown as AuditRow[];
    },

    /**
     * Todos los cambios de esos filtros para el archivo, con solo sus columnas (sin
     * los valores antes/después, que son lo que más pesa). Como mucho `max`.
     */
    async queryAll(
        filters: AuditFilters,
        onProgress?: (rows: number) => void,
        max: number = AUDIT_EXPORT_MAX,
    ): Promise<{ rows: AuditExportRow[]; truncated: boolean }> {
        const PAGE = 1000;
        const rows: AuditExportRow[] = [];
        for (;;) {
            const page = await this.queryPage(filters, { limit: PAGE, after: rows.at(-1), columns: EXPORT_COLUMNS });
            rows.push(...page);
            if (rows.length > max) return { rows: rows.slice(0, max), truncated: true };
            onProgress?.(rows.length);
            if (page.length < PAGE) return { rows, truncated: false };
        }
    },
};
