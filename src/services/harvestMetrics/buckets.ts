/**
 * harvestMetrics/buckets.ts — Qué cubeta cuenta, y ritmo, filas y peso con ellas
 *
 * Pure helper — sin React.
 */
import type { BucketRecord } from '@/types';

const HOUR = 3_600_000;

/**
 * Peso de una cubeta (~25 kg). Un solo sitio: el panel enseñaba las toneladas
 * con 25 kg y «lo que falta» con 72 cubetas por tonelada, que es lo que cabe en
 * un bin, no en una tonelada.
 */
const KG_PER_BUCKET = 25;
export const bucketsToTons = (buckets: number): number => (buckets * KG_PER_BUCKET) / 1000;
export const tonsToBuckets = (tons: number): number => Math.round((tons * 1000) / KG_PER_BUCKET);

/** Objetivo de una fila sin el suyo: el que pone la base de datos (block_rows.target_buckets) */
export const DEFAULT_ROW_TARGET = 100;

/** Las que cuentan en pantalla y se pagan: ni borradas ni rechazadas por QC */
export function countsAsBucket(r: { quality_grade?: string | null; deleted_at?: string | null }): boolean {
    return r.quality_grade !== 'reject' && !r.deleted_at;
}

/** Cuándo se recogió. created_at es cuándo llegó al servidor: sin cobertura, horas después */
export const scannedMs = (r: Pick<BucketRecord, 'scanned_at' | 'created_at'>): number =>
    Date.parse(r.scanned_at || r.created_at || '');

/**
 * Cubetas por hora de las últimas 2 h. Al empezar el día se divide por lo que se
 * lleva (media hora como mínimo): entre 2 h fijas, a los 45 min salía un tercio.
 */
export function bucketsPerHour(records: BucketRecord[], now: Date = new Date()): number {
    const times = records.filter(countsAsBucket).map(scannedMs).filter(Number.isFinite);
    if (times.length === 0) return 0;
    const first = times.reduce((a, b) => Math.min(a, b));
    const hours = Math.min(2, Math.max(0.5, (now.getTime() - first) / HOUR));
    const recent = times.filter(ms => ms > now.getTime() - hours * HOUR - 1).length;
    return Math.round(recent / hours);
}

/** Cubetas por fila (las que no llevan fila no están en ninguna) */
export function bucketsByRow(records: BucketRecord[]): Map<number, number> {
    const rows = new Map<number, number>();
    for (const r of records) {
        if (r.row_number == null || !countsAsBucket(r)) continue;
        rows.set(r.row_number, (rows.get(r.row_number) ?? 0) + 1);
    }
    return rows;
}
