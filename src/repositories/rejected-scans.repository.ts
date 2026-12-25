/**
 * Escaneos que record-bucket rechazó o guardó con la hora dudosa
 * (tabla rejected_scans). RLS: manager de su huerto y admin.
 */
import { supabase } from '@/services/supabase';
import { fetchInChunks } from '@/utils/fetchInChunks';
import { logger } from '@/utils/logger';

export interface RejectedScanRow {
    id: string;
    kind: 'rejected' | 'flagged';
    reason: string;
    pickerCode: string;
    pickerName: string | null;
    reportedBy: string | null;
    scannedAt: string | null;
    createdAt: string;
}

interface SavedBucket { id: string; deleted_at: string | null; pickers: { name: string | null } | null }

/** Cómo están ahora las que se guardaron: de quién son y si se quitaron de la paga. Sin poder mirarlo, ninguna */
async function savedNow(ids: string[]): Promise<Map<string, SavedBucket>> {
    if (ids.length === 0) return new Map();
    try {
        const saved = await fetchInChunks(ids, (chunk, from, to) =>
            supabase.from('bucket_records').select('id, deleted_at, pickers(name)').in('id', chunk).order('id').range(from, to));
        return new Map((saved as unknown as SavedBucket[]).map(b => [b.id, b]));
    } catch (e) {
        logger.warn('[RejectedScans] Could not check how those buckets are now:', e);
        return new Map();
    }
}

export const rejectedScansRepository = {
    /** Los de los últimos `days` días (por fecha de reporte), más recientes primero */
    async listRecent(orchardId: string, days = 7): Promise<RejectedScanRow[]> {
        const since = new Date(Date.now() - days * 86_400_000).toISOString();
        const { data, error } = await supabase
            .from('rejected_scans')
            .select('id, kind, reason, picker_code, scanned_at, created_at, pickers(name), users(full_name)')
            .eq('orchard_id', orchardId)
            .gte('created_at', since)
            .order('created_at', { ascending: false })
            .limit(200);
        if (error) throw error;
        const rows = (data ?? []) as unknown as {
            id: string; kind: 'rejected' | 'flagged'; reason: string; picker_code: string;
            scanned_at: string | null; created_at: string;
            pickers: { name: string | null } | null; users: { full_name: string | null } | null;
        }[];
        const now = await savedNow(rows.map(r => r.id));
        // Rechazada, enviada otra vez y guardada (día reabierto): ya cuenta. Diciendo que no, se pagaría dos veces.
        // Con la hora dudosa y quitada de la paga (Corregir cubetas): ya no cuenta
        return rows.filter(r => (r.kind === 'rejected' ? !now.has(r.id) : !now.get(r.id)?.deleted_at)).map(r => ({
            id: r.id,
            kind: r.kind,
            reason: r.reason,
            pickerCode: r.picker_code,
            pickerName: now.get(r.id)?.pickers?.name ?? r.pickers?.name ?? null,
            reportedBy: r.users?.full_name ?? null,
            scannedAt: r.scanned_at,
            createdAt: r.created_at,
        }));
    },
};
