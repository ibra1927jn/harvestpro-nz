/**
 * bucketSlice - Bucket Scanning & Offline Sync
 * 
 * Manages local bucket state (offline-first), marking as synced,
 * and the bucket scan pipeline.
 */
import { StateCreator } from 'zustand';
// supabase import removed — direct inserts eliminated, Dexie is sole sync path
import { offlineService } from '@/services/offline.service';
import { analytics } from '@/config/analytics';
import { logger } from '@/utils/logger';
import { toNZST } from '@/utils/nzst';
import type { HarvestStoreState, BucketSlice, ScannedBucket } from '../storeTypes';

// Desfase del reloj a partir del cual se corrige la hora de los escaneos (2 min)
const CLOCK_CORRECTION_THRESHOLD = 2 * 60 * 1000;

// --- Slice Creator ---
export const createBucketSlice: StateCreator<
    HarvestStoreState,
    [],
    [],
    BucketSlice
> = (set, get) => ({
    buckets: [],
    isScanning: false,
    lastScanTime: null,
    bucketRecords: [],

    addBucket: async (bucketData) => (await get().addBuckets([bucketData]))[0],

    addBuckets: async (batch) => {
        // Reloj del móvil desfasado (medido con la hora del servidor al subir):
        // se corrige la hora del escaneo. Antes se descartaba la cubeta sin
        // avisar (y clockSkew nunca se medía, así que no pasaba nunca).
        const clockSkew = get().clockSkew || 0;
        const correct = Math.abs(clockSkew) > CLOCK_CORRECTION_THRESHOLD;
        if (correct) {
            logger.warn(`[Store] Phone clock off by ${Math.round(clockSkew / 1000)}s — correcting scan time`);
        }
        const crewById = new Map(get().crew.map(p => [p.id, p]));
        const me = get().currentUser;

        /** En el orden del lote; null = rechazada */
        const accepted = batch.map((bucketData): ScannedBucket | null => {
            // 🔴 VALIDATION: Reject if picker is archived
            const picker = crewById.get(bucketData.picker_id);
            if (picker?.status === 'archived') {
                logger.error(`[Store] Rejected bucket: picker ${bucketData.picker_id} is archived`);
                return null;
            }

            // ⚠️ SOFT WARNING: Picker may not be checked in (offline cross-device sync issue)
            // In offline scenarios, Team Leader's check-in may not have synced to Runner's device.
            // We allow the bucket but flag it for reconciliation.
            if (picker && !picker.checked_in_today) {
                logger.warn(`[Store] Bucket for picker ${bucketData.picker_id} who is NOT checked in — allowing with warning`);
            }

            const scannedMs = Date.parse(bucketData.timestamp);
            return {
                ...bucketData,
                ...(correct && !Number.isNaN(scannedMs)
                    ? { timestamp: toNZST(new Date(scannedMs + clockSkew)), clock_skew_ms: clockSkew }
                    : {}),
                ...(me?.id ? { scanned_by: me.id, owner_name: me.name } : {}),
                id: crypto.randomUUID(),
                synced: false,
            };
        });
        const added = accepted.filter(b => b !== null);
        if (added.length === 0) return batch.map(() => false);

        // Instant local update (la última escaneada, la primera)
        set(state => ({
            buckets: [...added].reverse().concat(state.buckets),
            lastScanTime: Date.now(),
        }));

        // Sin entrada de auditoría por cubeta: cada escaneo ya queda en el
        // servidor con quién lo escaneó (scanned_by), cuándo (scanned_at,
        // created_at) y, si hubo algo raro, en rejected_scans. La auditoría por
        // cubeta duplicaba la tabla más grande (audit_logs crecía al mismo
        // ritmo que bucket_records) y añadía una llamada a submit-audit-log
        // cada 5 s por móvil (prueba de carga 2026-10-21).

        // 📦 Persist to Dexie — SINGLE SOURCE OF TRUTH for offline sync
        // 🔧 V17: Include scanned_by to preserve authorship for offline audit trail
        // Lo PRIMERO es guardar, y todo el lote en una escritura: el cálculo de la
        // plantilla iba antes, por cada pegatina, y si el móvil cerraba la app en
        // esos segundos se perdía el lote. Se ESPERA a que esté en IndexedDB:
        // quien llama solo dice "Saved" después.
        const saving = offlineService.queueBuckets(added.map(b => ({
            id: b.id,
            picker_id: b.picker_id,
            quality_grade: b.quality_grade,
            timestamp: b.timestamp,
            orchard_id: b.orchard_id,
            scanned_by: b.scanned_by ?? 'unknown',
            ...(b.owner_name ? { owner_name: b.owner_name } : {}),
            ...(b.row_number ? { row_number: b.row_number } : {}),
            ...(b.bin_id ? { bin_id: b.bin_id } : {}),
            ...(b.clock_skew_ms ? { clock_skew_ms: b.clock_skew_ms } : {}),
        })));

        // 📊 PostHog: Track bucket scan event
        added.forEach(b => analytics.trackBucketScanned(b.quality_grade));

        const errors = await saving;
        // No quedaron en el móvil: se quitan (si no, se subirían desde memoria y al
        // escanear de nuevo habría dos) y quien llama avisa "no guardado". Las que
        // mientras tanto ya se subieron (servidor rápido) están a salvo.
        const uploaded = new Set(get().buckets.filter(b => b.synced).map(b => b.id));
        const lost = new Set(added.filter((b, i) => errors[i] && !uploaded.has(b.id)).map(b => b.id));
        if (lost.size > 0) {
            logger.error('Failed to save to Dexie:', errors.find(Boolean));
            set(state => ({ buckets: state.buckets.filter(b => !lost.has(b.id)) }));
        }

        // Un solo cálculo para todo el lote. Si fallara, lo guardado sigue guardado
        try {
            get().recalculateIntelligence();
        } catch (e) {
            logger.error('[Store] Recalculation after a scan failed:', e);
        }
        return accepted.map(b => b !== null && !lost.has(b.id));
    },

    markAsSynced: (id) => {
        set(state => ({
            buckets: state.buckets.map(b =>
                b.id === id ? { ...b, synced: true } : b
            )
        }));
        // Also mark in Dexie
        offlineService.markAsSynced(id)
            .catch(e => logger.error('Failed to mark synced in Dexie:', e));
    },

    markAsFailed: (id, reason) => {
        set(state => ({
            buckets: state.buckets.map(b =>
                b.id === id ? { ...b, failed: true, failure_reason: reason } : b
            )
        }));
        offlineService.markAsFailed(id, reason)
            .catch(e => logger.error('Failed to mark failed in Dexie:', e));
    },

    retryRefused: async () => {
        await offlineService.retryFailedItems();
        // Las de antes de reabrir la app solo están en la base del móvil
        const waiting = new Map((await offlineService.getPendingBuckets()).map(b => [String(b.id), b]));
        set(state => {
            const known = state.buckets.map(b => (waiting.has(b.id) && b.failed ? { ...b, failed: false, failure_reason: undefined } : b));
            known.forEach(b => waiting.delete(b.id));
            return { buckets: [...[...waiting].map(([id, b]) => ({ ...b, id, synced: false })), ...known] };
        });
    },

    clearSynced: () => {
        set(state => ({
            buckets: state.buckets.filter(b => !b.synced)
        }));
    },
});
