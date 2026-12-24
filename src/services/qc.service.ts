/**
 * qc.service.ts — Quality Control Service
 *
 * Handles picker quality inspections: logging grades (with the six picking
 * criteria and the wellbeing questions), fetching history, and computing
 * grade distributions. Works with the qc_inspections table.
 */
import { logger } from '@/utils/logger';
import { syncService } from './sync.service';
import type { QCInspectionPayload } from './sync-processors/types';
import { processQCInspection } from './sync-processors/qc-inspection.processor';
import { todayNZST, nzMidnight, nzEndOfDay } from '@/utils/nzst';
import { qcRepository } from '@/repositories/qc.repository';
import { distributionOf } from './qcDistribution';
import { QcInspectionInsertSchema, safeParse } from '@/schemas/zod.schemas';
import type { QcCriteria, QcGrade } from './qcCriteria';

export interface QCInspection {
    id: string;
    orchard_id: string;
    picker_id: string;
    picker_name?: string;
    inspector_id: string;
    grade: QcGrade;
    notes?: string | null;
    photo_url?: string | null;
    /** Cuándo se hizo (hora del móvil). created_at es cuándo llegó al servidor */
    inspected_at?: string;
    created_at: string;
    /** Criterios marcados; null/undefined en inspecciones solo con nota */
    criteria?: QcCriteria | null;
    /** 0-100 calculado de los criterios */
    score?: number | null;
    /** Fila donde estaba la persona al inspeccionarla */
    row_number?: number | null;
    /** Bienestar (aparte de la nota): ¿sabe qué y cómo recoge? null = sin respuesta */
    informed?: boolean | null;
    /** Bienestar: ¿está a gusto en el equipo? null = sin respuesta */
    comfortable?: boolean | null;
    wellbeing_notes?: string | null;
}

export interface GradeDistribution {
    A: number;
    B: number;
    C: number;
    reject: number;
    total: number;
}

/** Datos de la inspección además de la nota (todos opcionales) */
export interface InspectionDetails {
    criteria?: QcCriteria | null;
    score?: number | null;
    rowNumber?: number | null;
    informed?: boolean | null;
    comfortable?: boolean | null;
    wellbeingNotes?: string | null;
}

export const qcService = {
    /**
     * Log a new quality inspection
     */
    async logInspection(params: {
        /** id del móvil: la cola puede reintentar sin duplicar */
        id?: string;
        /** Foto guardada en el móvil (pending_files): la cola la sube antes que la inspección */
        pendingPhoto?: { fileId: string; path: string };
        orchardId: string;
        pickerId: string;
        inspectorId: string;
        grade: QcGrade;
        notes?: string;
        photoUrl?: string;
        /** Cuándo se hizo (ISO). Sin ella, ahora */
        at?: string;
    } & InspectionDetails): Promise<QCInspection | null> {
        const candidate: QCInspectionPayload = {
            ...(params.id ? { id: params.id } : {}),
            orchard_id: params.orchardId,
            picker_id: params.pickerId,
            inspector_id: params.inspectorId,
            grade: params.grade,
            notes: params.notes || null,
            photo_url: params.photoUrl || null,
            criteria: params.criteria ?? null,
            score: params.score ?? null,
            row_number: params.rowNumber ?? null,
            informed: params.informed ?? null,
            comfortable: params.comfortable ?? null,
            wellbeing_notes: params.wellbeingNotes?.trim() || null,
            // Sin cobertura llega horas después: sin esto contaba en el día en que llegaba
            inspected_at: params.at ?? new Date().toISOString(),
        };

        const checked = safeParse(QcInspectionInsertSchema, candidate);
        if (!checked.success) {
            logger.error('[QCService] Invalid inspection:', checked.error);
            return null;
        }
        const payload: QCInspectionPayload = {
            ...checked.data,
            ...(params.pendingPhoto ? { photo_file_id: params.pendingPhoto.fileId, photo_path: params.pendingPhoto.path } : {}),
        };

        // Primero en el móvil y luego al servidor: con la petición en el aire, Android puede
        // cerrar la app. La cola la envía ya, y otra vez si falla (mismo id: no duplica)
        try {
            await syncService.addToQueue('QC_INSPECTION', payload);
        } catch (e) {
            // El móvil no deja guardar (lleno): se envía ya, que es la única copia
            logger.warn('[QCService] Inspection could not be stored on this phone, sending it now:', e);
            try {
                await processQCInspection(payload);
            } catch (sendError) {
                logger.error('[QCService] Failed to log inspection:', sendError);
                return null;
            }
        }
        return {
            ...checked.data,
            // id propio por inspección: varias en cola no pueden compartir clave en la lista
            id: payload.id ?? `pending-${crypto.randomUUID()}`,
            photo_url: payload.photo_path ?? payload.photo_url,
            created_at: new Date().toISOString(),
        } as QCInspection;
    },

    /**
     * Get inspections for a specific orchard and date.
     * Si no se pueden leer lanza: [] significa «no hay inspecciones».
     */
    async getInspections(
        orchardId: string,
        date?: string
    ): Promise<QCInspection[]> {
        // 🔧 L31: Use NZST for date boundaries (prevents missing morning inspections)
        const targetDate = date || todayNZST();
        // Día NZ real, sea cual sea la zona horaria del móvil
        const startISO = nzMidnight(targetDate);
        const endISO = nzEndOfDay(targetDate);

        const data = await qcRepository.getByOrchardAndDateRange(orchardId, startISO, endISO);
        return (data || []) as QCInspection[];
    },

    /**
     * Get grade distribution for today
     */
    async getGradeDistribution(
        orchardId: string,
        date?: string
    ): Promise<GradeDistribution> {
        return distributionOf(await this.getInspections(orchardId, date));
    },

    /**
     * Get inspections for a specific picker
     */
    async getPickerInspections(
        pickerId: string,
        limit = 20
    ): Promise<QCInspection[]> {
        const data = await qcRepository.getByPicker(pickerId, limit);
        return (data || []) as QCInspection[];
    },
};
