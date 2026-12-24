/**
 * useQC — Data loading for the QualityControl page
 *
 * Extracts inspection loading, grade submission, and photo upload logic
 * from QualityControl.tsx following the usePayroll pattern.
 */
import { announce } from '@/services/announcer';
import { useState, useCallback, useEffect, useRef } from 'react';
import { qcService, QCInspection, GradeDistribution, InspectionDetails } from '@/services/qc.service';
import { distributionOf } from '@/services/qcDistribution';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { useAuth } from '@/context/AuthContext';
import { Picker } from '@/types';
import { logger } from '@/utils/logger';
import { qcRepository } from '@/repositories/qc.repository';
import { pendingFiles } from '@/services/pending-uploads.service';
import { useTranslation } from '@/i18n';
import { todayNZST } from '@/utils/nzst';
import { canViewWellbeing } from '@/services/qcAlerts';
import { savedCopyAt } from '@/services/savedCopy';
import { useOrchardLoad } from './useOrchardLoad';

type QualityGrade = 'A' | 'B' | 'C' | 'reject';


export interface UseQCResult {
  inspections: QCInspection[];
  distribution: GradeDistribution;
  selectedPicker: Picker | null;
  notes: string;
  isSubmitting: boolean;
  isLoading: boolean;
  /** Las inspecciones de hoy no se han podido leer (lo que haya en la lista es lo último leído) */
  loadFailed: boolean;
  lastGrade: { grade: QualityGrade; picker: string } | null;
  gradeError: string | null;
  /** Aviso si la foto se perdió (no cabía en el móvil sin cobertura) */
  photoWarning: string | null;
  crew: Picker[];
  orchardId: string | undefined;
  /** El usuario puede ver las respuestas de bienestar de las inspecciones */
  canViewWellbeing: boolean;
  setSelectedPicker: (picker: Picker | null) => void;
  setNotes: (notes: string) => void;
  /** Guarda la inspección: nota + (opcional) criterios, puntuación, fila y bienestar */
  handleGrade: (grade: QualityGrade, photoBlob?: Blob | null, details?: InspectionDetails) => Promise<boolean>;
  loadInspections: () => Promise<void>;
}

export function useQC(): UseQCResult {
  const { t } = useTranslation();
  const { crew, orchard, clockSkew } = useHarvestStore();
  const { appUser } = useAuth();
  const orchardId = orchard?.id;

  const [inspections, setInspections] = useState<QCInspection[]>([]);
  const [distribution, setDistribution] = useState<GradeDistribution>({
    A: 0,
    B: 0,
    C: 0,
    reject: 0,
    total: 0,
  });
  const [selectedPicker, setSelectedPicker] = useState<Picker | null>(null);
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  // Sin huerto porque no se pudo leer: tampoco se sabe si hay inspecciones
  const { status: orchardStatus, retry: reloadOrchard } = useOrchardLoad('team');
  const [lastGrade, setLastGrade] = useState<{ grade: QualityGrade; picker: string } | null>(null);
  const [gradeError, setGradeError] = useState<string | null>(null);
  /** La foto no se pudo subir ni guardar en el móvil (la inspección sí se guardó) */
  const [photoWarning, setPhotoWarning] = useState<string | null>(null);

  const loadedFor = useRef<string | undefined>(undefined);
  const loadInspections = useCallback(async () => {
    if (!orchardId) {
      setIsLoading(false);
      if (orchardStatus === 'failed') await reloadOrchard();
      return;
    }
    // Al reintentar no se vacía la pantalla (la pestaña y lo que se está anotando siguen)
    if (loadedFor.current !== orchardId) {
      setIsLoading(true);
      setInspections([]);
    }
    loadedFor.current = orchardId;
    try {
      // Una consulta: el reparto sale de las mismas inspecciones (antes se pedían dos veces)
      const data = await qcService.getInspections(orchardId);
      setInspections(data);
      setLoadFailed(!!savedCopyAt('qc_inspections'));
    } catch (err) {
      logger.warn('[QC] Failed to load inspections:', err);
      setLoadFailed(true);
    } finally {
      setIsLoading(false);
    }
  }, [orchardId, orchardStatus, reloadOrchard]);

  // El reparto de notas siempre sale de la lista que hay en pantalla
  useEffect(() => {
    setDistribution(distributionOf(inspections));
  }, [inspections]);

  const handleGrade = useCallback(
    async (grade: QualityGrade, photoBlob?: Blob | null, details?: InspectionDetails): Promise<boolean> => {
      if (!selectedPicker || !orchardId || !appUser?.id) return false;
      setIsSubmitting(true);
      setGradeError(null);
      setPhotoWarning(null);

      // La hora de la nota, no la de cuando acabe de subir la foto (corregida, como la de las cubetas)
      const at = new Date(Date.now() + (clockSkew || 0)).toISOString();
      // id del móvil: la foto se llama igual y la cola puede reintentar sin duplicar
      const inspectionId = crypto.randomUUID();
      let photoUrl: string | undefined;
      let pendingPhoto: { fileId: string; path: string } | undefined;

      if (photoBlob) {
        const path = `${orchardId}/${todayNZST()}/${inspectionId}.webp`;
        try {
          if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new TypeError('Failed to fetch (offline)');
          // Bucket privado: se guarda la ruta; se muestra con enlace firmado (useQcPhotoUrl)
          photoUrl = await qcRepository.uploadPhoto(path, photoBlob);
        } catch (err) {
          // Sin cobertura (o fallo al subir): la foto espera cifrada en el móvil
          // con la inspección y la cola la sube al volver la red
          logger.warn('[QC] Photo not uploaded now, keeping it on the phone:', err);
          try {
            await pendingFiles.put(inspectionId, 'qc', photoBlob, 'image/webp');
            pendingPhoto = { fileId: inspectionId, path };
          } catch (storeErr) {
            logger.error('[QC] Photo could not be kept on this phone:', storeErr);
            setPhotoWarning(t('qc.photo_not_kept'));
          }
        }
      }

      const result = await qcService.logInspection({
        id: inspectionId,
        ...(pendingPhoto ? { pendingPhoto } : {}),
        orchardId,
        pickerId: selectedPicker.id,
        inspectorId: appUser.id,
        grade,
        notes: notes.trim() || undefined,
        photoUrl,
        at,
        ...details,
        // La fila es la del picker en ese momento, salvo que la pantalla diga otra
        rowNumber: details?.rowNumber ?? (selectedPicker.current_row > 0 ? selectedPicker.current_row : null),
      }).catch((err: unknown) => {
        // Ni en la cola del móvil (sin sitio): se dice, en vez de quedarse «guardando»
        logger.error('[QC] Inspection not saved:', err);
        return null;
      });

      if (result) {
        setLastGrade({ grade, picker: selectedPicker.name });
        // El toast de la pantalla lo anuncia al lector de pantalla
        // Con red lenta puede haber ya notas de la persona siguiente
        setNotes(now => (now === notes ? '' : now));
        // Se añade la inspección guardada sin volver a bajar todas las del día
        // (antes, cada nota recargaba la lista dos veces)
        setInspections(prev => [result, ...prev.filter(i => i.id !== result.id)]);
        setTimeout(() => setLastGrade(null), 3000);
      } else {
        // Antes no se avisaba y parecía guardado
        const msg = t('qc.not_saved', { name: selectedPicker.name });
        setGradeError(msg);
        announce(msg, 'assertive');
      }

      setIsSubmitting(false);
      return !!result;
    },
    [selectedPicker, orchardId, appUser?.id, notes, clockSkew, t]
  );

  return {
    inspections,
    distribution,
    selectedPicker,
    notes,
    isSubmitting,
    isLoading: isLoading || (!orchardId && orchardStatus === 'loading'),
    loadFailed: loadFailed || (!orchardId && orchardStatus === 'failed'),
    lastGrade,
    gradeError,
    photoWarning,
    crew,
    orchardId,
    canViewWellbeing: canViewWellbeing(appUser?.role),
    setSelectedPicker,
    setNotes,
    handleGrade,
    loadInspections,
  };
}
