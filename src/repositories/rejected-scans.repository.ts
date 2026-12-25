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

/** De estas cubetas rechazadas, las que ya están guardadas. Sin poder mirarlo, ninguna */
async function savedAfterwards(ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    try {
        const saved = await fetchInChunks<{ id: string }>(ids, (chunk, from, to) =>
            supabase.from('bucket_records').select('id').in('id', chunk).order('id').range(from, to));
        return new Set(saved.map(b => b.id));
    } catch (e) {
        logger.warn('[RejectedScans] Could not check which ones were saved afterwards:', e);
        return new Set();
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
        // Enviada otra vez y guardada (día reabierto): ya cuenta. Diciendo que no, se pagaría dos veces
        const saved = await savedAfterwards(rows.filter(r => r.kind === 'rejected').map(r => r.id));
        return rows.filter(r => r.kind !== 'rejected' || !saved.has(r.id)).map(r => ({
            id: r.id,
            kind: r.kind,
            reason: r.reason,
            pickerCode: r.picker_code,
            pickerName: r.pickers?.name ?? null,
            reportedBy: r.users?.full_name ?? null,
            scannedAt: r.scanned_at,
            createdAt: r.created_at,
        }));
    },
};
