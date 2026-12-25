/**
 * useRunnerData — Data loading + scan handlers for the Runner page
 *
 * Extracts store access, polling, scan logic, and quality submission
 * from Runner.tsx following the usePayroll pattern.
 */
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { isDayClosed } from '@/stores/dayClosed';
import { useAuth } from '@/context/AuthContext';
import { offlineService } from '@/services/offline.service';
import type { QueuedBucket } from '@/services/db';
import { OTHER_ORCHARD } from '@/services/sync-queue/failureReasons';
import { heldScans, isHeldForOwner, scannerOf } from '@/services/sync-queue/ownerRules';
import { onLocalDbChange } from '@/services/dbChanges';
import { feedbackService } from '@/services/feedback.service';
import { nowNZST } from '@/utils/nzst';
import { correctedNow } from '@/utils/phoneClock';
import { logger } from '@/utils/logger';
import { type Bin, type Picker } from '@/types/app.types';
import { createTransportRequest } from '@/services/logistics-dept.service';
import { binService, bucketsInBin } from '@/services/bin.service';
import { MAX_BUCKETS_PER_BIN } from '@/types/app.types';
import { isForeignCode, looksLikePerson, matchCode, type BatchRow, type ScanVerdict } from '@/services/scanLookup';
import { bucketSavedAnnouncement, isOnlineNow } from './runnerAnnouncements';
import { useTranslation } from '@/i18n';

export interface DisplayInventory {
  [key: string]: unknown;
  full_bins: number;
  empty_bins: number;
  in_progress: number;
  total: number;
  raw: Bin[];
}

export interface RejectedScan {
  id: string;
  picker_id: string;
  timestamp: string;
  reason: string;
  /** Quién la escaneó, si fue otra persona en este mismo móvil */
  scannedBy?: string;
}

export interface UseRunnerDataResult {
  inventory: DisplayInventory;
  orchard: { id: string; name?: string; total_rows?: number } | null;
  crew: Picker[];
  selectedBinId: string | undefined;
  pendingUploads: number;
  /** Escaneos que el servidor no aceptó (semana/día cerrado, tarjeta desconocida…) */
  rejectedScans: RejectedScan[];
  /** Cubetas sin enviar de un ID que nadie en este móvil tiene */
  unknownScans: { id: string; picker_id: string; timestamp: string }[];
  /** Pegatinas del lote en curso, la última primero */
  batch: BatchRow[];
  showScanner: boolean;
  scanType: 'BIN' | 'BUCKET';
  toast: { message: string; type: 'success' | 'error' | 'info' | 'warning'; announcement?: string } | null;
  setSelectedBinId: (id: string | undefined) => void;
  setToast: (
    toast: { message: string; type: 'success' | 'error' | 'info' | 'warning'; announcement?: string } | null
  ) => void;
  handleScanClick: (type?: 'BIN' | 'BUCKET') => void;
  handleRequestRefill: () => Promise<void>;
  /** Un código leído (o escrito a mano: `typed`): la cubeta se guarda ya; el bin queda activo */
  handleScan: (code: string, typed?: boolean) => ScanVerdict;
  /** Otra cubeta de alguien que ya está en el lote */
  addOne: (code: string) => void;
  /** Cierra el escáner (botón, X, Atrás o Escape) y dice qué se ha guardado */
  closeScanner: () => void;
}

interface BatchSession {
  rows: Map<string, BatchRow>;
  saving: Promise<void>[];
}
const newSession = (): BatchSession => ({ rows: new Map(), saving: [] });
const personCodes = (p: Picker) => [p.picker_id, p.id];

/** Hora de un cambio de bin: al segundo y corregida, como la de las cubetas */
const scanTime = (clockSkew: number | undefined) =>
  correctedNow(clockSkew || 0, Math.floor(Date.now() / 1000) * 1000);

export function useRunnerData(): UseRunnerDataResult {
  const { t } = useTranslation();
  const rawInventory = useHarvestStore(state => state.inventory);
  const orchard = useHarvestStore(state => state.orchard);
  const crew = useHarvestStore(state => state.crew);
  const addBuckets = useHarvestStore(state => state.addBuckets);
  const dayClosed = useHarvestStore(state => state.dayClosed);
  const dayClosedOn = useHarvestStore(state => state.dayClosedOn);
  const setGlobalState = useHarvestStore(state => state.setGlobalState);

  // Cambia el estado de un bin en pantalla al momento; al servidor va por la cola offline
  const setBinStatus = useCallback(
    (binId: string, status: Bin['status']) => {
      const { inventory: inv, clockSkew } = useHarvestStore.getState();
      const at = scanTime(clockSkew);
      setGlobalState({
        inventory: inv.map(b =>
          b.id === binId
            ? {
                ...b,
                status,
                ...(status === 'full' ? { sunExposureStart: Date.now() } : {}),
                // Estaba vacío: empieza otro llenado y las cubetas de antes ya no cuentan
                ...(b.status === 'empty' ? { fillStartedAt: Date.parse(at) } : {}),
              }
            : b
        ),
      });
      binService.updateBinStatus(binId, status, at).catch(e =>
        logger.warn('[Runner] Bin status not queued:', e)
      );
    },
    [setGlobalState]
  );

  const [selectedBinId, setSelectedBinId] = useState<string | undefined>(undefined);
  const [pendingUploads, setPendingUploads] = useState<number>(0);
  const [refused, setRefused] = useState<QueuedBucket[]>([]);
  const [showScanner, setShowScanner] = useState<boolean>(false);
  const [scanType, setScanType] = useState<'BIN' | 'BUCKET'>('BUCKET');
  const [toast, setToast] = useState<{
    message: string;
    type: 'success' | 'error' | 'info' | 'warning';
    /** Texto completo para lector de pantalla (nombre del picker, sin cobertura) */
    announcement?: string;
  } | null>(null);

  // Poll for pending uploads — 5s interval, pauses when tab is hidden
  useEffect(() => {
    const poll = async () => {
      if (document.visibilityState === 'visible') {
        const count = await offlineService.getPendingCount();
        setPendingUploads(count);
        // Rechazados: siguen en el móvil (también tras reabrir la app) y se enseñan
        const errors = await offlineService.getErrorItems().catch(() => null);
        if (!errors) return;
        setRefused(prev => (prev.length === errors.length && prev.every((p, i) => p.id === errors[i].id) ? prev : errors));
      }
    };
    poll();
    // Se relee cuando cambia la BD local (escaneo, sincronización), no cada 5 s
    return onLocalDbChange(poll);
  }, []);

  // Móvil compartido: también hay cubetas de otras personas
  const me = useHarvestStore(state => state.currentUser);
  const waitingForOthers = useHarvestStore(state => heldScans(state.buckets, state.currentUser).length);
  const rejectedScans = useMemo<RejectedScan[]>(() => refused.flatMap(b => {
    const byAnother = isHeldForOwner({ owner_id: scannerOf(b) }, me?.id);
    // La del huerto anterior de otra persona solo la arregla ella: la ve cuando vuelve a entrar
    if (byAnother && b.failure_reason === OTHER_ORCHARD) return [];
    return [{
      id: b.id,
      picker_id: b.picker_id,
      timestamp: b.timestamp,
      reason: b.failure_reason || 'Rejected',
      ...(byAnother ? { scannedBy: b.owner_name } : {}),
    }];
  }), [refused, me?.id]);

  // Lote en curso. En un ref: la cámara lee varias pegatinas entre dos renders
  const session = useRef<BatchSession>(newSession());
  const [batch, setBatch] = useState<BatchRow[]>([]);
  const paintBatch = useCallback(() => setBatch([...session.current.rows.values()].reverse()), []);

  const handleScanClick = useCallback((type: 'BIN' | 'BUCKET' = 'BUCKET') => {
    feedbackService.vibrate(50);
    session.current = newSession();
    paintBatch();
    setScanType(type);
    setShowScanner(true);
  }, [paintBatch]);

  // Pedir bins vacíos: crea una petición de transporte que Logística ve en
  // "Requests" (funciona sin conexión: se sube al volver la red) y avisa.
  const { appUser } = useAuth();
  const currentUser = appUser ? { id: appUser.id, name: appUser.full_name } : null;
  const handleRequestRefill = useCallback(async () => {
    feedbackService.vibrate(50);
    if (!orchard?.id || !currentUser?.id) {
      setToast({ message: t('runner.toast.no_orchard_for_request'), type: 'error' });
      return;
    }
    const me = crew.find(p => p.id === currentUser.id);
    const row = me?.current_row && me.current_row > 0 ? me.current_row : undefined;
    // zone se guarda en la petición (dato para Logística); en pantalla va traducida
    const zone = row ? `Row ${row}` : (orchard.name || 'Orchard');
    const zoneLabel = row ? t('runner.row_n', { n: row }) : (orchard.name || t('runner.orchard'));
    try {
      await createTransportRequest({
        orchard_id: orchard.id,
        requested_by: currentUser.id,
        requester_name: currentUser.name || 'Runner',
        zone,
        bins_count: 1,
        priority: 'normal',
        notes: 'Empty bins requested from runner app',
      });
      setToast({ message: t('runner.toast.bin_request_sent', { zone: zoneLabel }), type: 'success' });
      // Logística la ve al momento por realtime (transport_requests). Ya no se
      // manda además un aviso: los avisos son solo de manager/admin (RLS) y el
      // del runner fallaba siempre con 403 (prueba de carga 2026-10-21).
    } catch (e) {
      logger.error('[Runner] Refill request failed:', e);
      setToast({ message: t('runner.toast.bin_request_failed'), type: 'error' });
    }
  }, [orchard?.id, orchard?.name, currentUser?.id, currentUser?.name, crew, t]);

  // Fila del picker: la que tiene asignada en el mapa, o su fila actual
  const rowAssignments = useHarvestStore(s => s.rowAssignments);
  const rowOf = useCallback(
    (pickerId: string, currentRow?: number): number | undefined => {
      const assigned = rowAssignments.find(r => r.assigned_pickers?.includes(pickerId));
      const row = assigned?.row_number ?? currentRow;
      return row && row > 0 ? row : undefined;
    },
    [rowAssignments]
  );

  /**
   * Guarda una cubeta en el móvil en cuanto se lee: cerrar el escáner, Atrás o que el
   * sistema mate la app no la pierden. Con un ID que nadie tiene en este móvil también:
   * puede ser alguien dado de alta hoy; si no es de nadie, el servidor la devuelve
   * rechazada con su hora y la ven el runner y el manager.
   */
  const saveBucket = useCallback((code: string, picker: Picker | undefined): BatchRow => {
    const { rows, saving } = session.current;
    const row = rows.get(code) ?? { code, name: picker ? picker.name || code : undefined, count: 0, failed: 0, repeat: false };
    row.count += 1;
    row.repeat = false;
    if (row.failed > 0) row.failed -= 1; // vuelta a escanear tras un fallo
    rows.set(code, row);
    // La nota de calidad la da QC (inspecciones de qc_inspections), no el runner:
    // la cubeta se guarda con 'A' y el runner no califica (decisión 2026-10-23;
    // el QualityRatingModal nunca se mostraba y se quitó).
    const saved = addBuckets([{
      picker_id: code,
      quality_grade: 'A',
      timestamp: nowNZST(),
      orchard_id: orchard?.id || 'offline_pending',
      row_number: picker && rowOf(picker.id, picker.current_row),
      bin_id: selectedBinId || null,
    }]);
    // Si el guardado se rompe del todo, no está guardada y hay que decirlo
    saving.push(Promise.resolve(saved).catch(() => [false]).then(([ok]) => {
      if (ok === true) return;
      row.count -= 1;
      row.failed += 1;
      feedbackService.triggerError();
      paintBatch();
    }));
    paintBatch();
    return row;
  }, [addBuckets, orchard?.id, rowOf, selectedBinId, paintBatch]);

  const addOne = useCallback((code: string) => {
    // El manager puede cerrar el día con el escáner abierto
    if (isDayClosed({ dayClosed, dayClosedOn })) {
      feedbackService.triggerError();
      setToast({ message: t('close.scan_blocked'), type: 'error' });
      return;
    }
    const [picker] = matchCode(crew, code, personCodes);
    feedbackService.vibrate(200);
    saveBucket(code, picker);
  }, [crew, saveBucket, dayClosed, dayClosedOn, t]);

  /**
   * "Saving…" al momento y "Saved" solo cuando las cubetas ya están en el
   * móvil (IndexedDB). Si la app se cierra antes, el runner no vio "Saved".
   */
  const closeScanner = useCallback(() => {
    setShowScanner(false);
    const { rows, saving } = session.current;
    session.current = newSession();
    if (rows.size === 0) return;
    setToast({ message: t('runner.toast.saving', { n: saving.length }), type: 'info' });
    void Promise.all(saving).then(() => {
      const all = [...rows.values()];
      const ok = all.reduce((n, r) => n + r.count, 0);
      const notSaved = all.reduce((n, r) => n + r.failed, 0);
      const unknown = all.filter(r => r.name === undefined && r.count > 0);
      const savedFor = all.flatMap(r => Array<string>(r.count).fill(r.name ?? r.code));
      if (ok > 0) feedbackService.triggerSuccess();
      if (notSaved === 0 && unknown.length === 0) {
        setToast({
          message: t('runner.toast.saved', { n: ok }),
          type: 'success',
          announcement: bucketSavedAnnouncement(savedFor, isOnlineNow(), t),
        });
        return;
      }
      const problems: string[] = [];
      if (notSaved > 0) {
        problems.push(ok > 0
          ? t('runner.toast.not_saved_some', { n: notSaved, ok })
          : t('runner.toast.not_saved', { n: notSaved }));
      }
      // La lista entera se queda en la pantalla del runner (unknownScans)
      if (unknown.length > 0) {
        const ids = unknown.slice(0, 3).map(r => r.code).join(', ') + (unknown.length > 3 ? '…' : '');
        if (notSaved === 0) problems.push(t('runner.toast.saved', { n: ok }));
        problems.push(`${t('runner.unknown_ids', { n: unknown.reduce((n, r) => n + r.count, 0) })} ${ids}`);
      }
      setToast({ message: problems.join('. '), type: notSaved > 0 ? 'error' : 'warning' });
    });
  }, [t]);

  /** Varios con el mismo código (cambian las mayúsculas): no se elige por el runner */
  const askWhich = useCallback((names: string[]): ScanVerdict =>
    ({ state: 'refused', message: t('runner.scanner.several', { names: names.join(', ') }) }), [t]);

  const scanBin = useCallback((code: string, isNew = false): ScanVerdict => {
    const bins = rawInventory ?? [];
    const [bin, another] = matchCode(bins, code, b => [b.bin_code, b.id]);
    if (another) return askWhich([bin, another].map(b => b.bin_code ?? b.id));
    if (bin) {
      setShowScanner(false);
      if (bin.status === 'full' || bin.status === 'collected') {
        setToast({
          message: t(bin.status === 'full' ? 'runner.toast.bin_is_full' : 'runner.toast.bin_is_collected', { code: bin.bin_code || '' }),
          type: 'warning',
        });
        return { state: 'done' };
      }
      setSelectedBinId(bin.id);
      feedbackService.vibrate(100);
      setToast({ message: t('runner.toast.bin_active', { code: bin.bin_code || '' }), type: 'info' });
      // Vacío → en uso
      if (bin.status === 'empty') setBinStatus(bin.id, 'in-progress');
      return { state: 'done' };
    }
    if (isForeignCode(code)) return { state: 'refused', message: t('runner.scanner.not_ours') };
    const [person] = matchCode(crew, code, personCodes);
    if (person) {
      return {
        state: 'refused',
        message: t('runner.scanner.is_person', { code, name: person.name || code }),
        action: { label: t('runner.scanner.add_one'), run: () => { addOne(person.picker_id || person.id); closeScanner(); } },
      };
    }
    if (!isNew && looksLikePerson(code, crew.map(p => p.picker_id || ''), bins.map(b => b.bin_code || ''))) {
      return {
        state: 'refused',
        message: t('runner.scanner.new_bin', { code }),
        action: { label: t('runner.scanner.register_bin'), run: () => { scanBin(code, true); } },
      };
    }
    setShowScanner(false);
    if (!orchard?.id) {
      setToast({ message: t('runner.toast.bin_not_found'), type: 'error' });
      return { state: 'done' };
    }
    // Bin nuevo (pegatina sin registrar): se da de alta ya en uso
    void binService.registerBin(orchard.id, code, scanTime(useHarvestStore.getState().clockSkew)).then(newBin => {
      setGlobalState({ inventory: [...useHarvestStore.getState().inventory, newBin] });
      setSelectedBinId(newBin.id);
      feedbackService.vibrate(100);
      setToast({ message: t('runner.toast.bin_registered', { code }), type: 'info' });
    });
    return { state: 'done' };
  }, [rawInventory, crew, orchard?.id, setBinStatus, setGlobalState, askWhich, addOne, closeScanner, t]);

  const handleScan = useCallback((scanned: string, typed = false): ScanVerdict => {
    const code = scanned.trim();
    if (scanType === 'BIN') return scanBin(code);

    // Día cerrado por el manager: la BD rechazaría las cubetas. Se avisa claro
    // («El día está cerrado») en vez de «guardada» y luego «escaneo rechazado»
    if (isDayClosed({ dayClosed, dayClosedOn })) return { state: 'refused', message: t('close.scan_blocked') };

    const [picker, another] = matchCode(crew, code, personCodes);
    if (another) return askWhich(matchCode(crew, code, personCodes).map(p => `${p.name} (${p.picker_id})`));
    // El ID tal como está registrado, no como se ha escrito
    const id = picker && picker.id !== code ? picker.picker_id || picker.id : code;
    const inBatch = session.current.rows.get(id);
    if (inBatch && inBatch.count > 0) {
      inBatch.repeat = true;
      paintBatch();
      return { state: 'repeat', code: id };
    }
    if (!picker) {
      if (isForeignCode(code)) return { state: 'refused', message: t('runner.scanner.not_ours') };
      if (matchCode(rawInventory ?? [], code, b => [b.bin_code]).length > 0) {
        return { state: 'refused', message: t('runner.scanner.is_bin', { code }) };
      }
      // Escrito a mano suele ser una errata, y una cubeta rechazada no se puede quitar: se pregunta
      // (sin la cuadrilla leída no se sabe: se guarda)
      if (typed && crew.length > 0) {
        return {
          state: 'refused',
          message: t('runner.scanner.typed_unknown', { code }),
          action: { label: t('runner.scanner.keep'), run: () => addOne(code) },
        };
      }
      logger.warn('[Runner] Sticker of nobody on this phone: kept for review');
    }
    saveBucket(id, picker);
    const n = [...session.current.rows.values()].reduce((sum, r) => sum + r.count, 0);
    return { state: 'added', code: id, known: !!picker, n };
  }, [scanType, scanBin, dayClosed, dayClosedOn, crew, rawInventory, askWhich, saveBucket, addOne, paintBatch, t]);

  // Calculate real inventory data from context
  // Llenado del bin activo: al llegar a la capacidad pasa a lleno y se suelta
  const localBuckets = useHarvestStore(state => state.buckets);
  const bucketRecords = useHarvestStore(state => state.bucketRecords);
  // Al abrir la app el equipo tarda en llegar: entonces nadie es «desconocido»
  const unknownScans = useMemo(() => {
    const known = new Set(crew.flatMap(personCodes));
    return known.size === 0 ? [] : localBuckets.filter(b => !b.synced && !b.failed && !known.has(b.picker_id));
  }, [localBuckets, crew]);
  const activeFillStart = rawInventory?.find(b => b.id === selectedBinId)?.fillStartedAt;
  const bucketsInActiveBin = useMemo(
    () => bucketsInBin(selectedBinId, localBuckets, bucketRecords, activeFillStart),
    [selectedBinId, localBuckets, bucketRecords, activeFillStart]
  );
  useEffect(() => {
    if (!selectedBinId || bucketsInActiveBin < MAX_BUCKETS_PER_BIN) return;
    const bin = useHarvestStore.getState().inventory.find(b => b.id === selectedBinId);
    setBinStatus(selectedBinId, 'full');
    setSelectedBinId(undefined);
    feedbackService.triggerSuccess();
    setToast({ message: t('runner.toast.bin_now_full', { code: bin?.bin_code || '', max: MAX_BUCKETS_PER_BIN }), type: 'info' });
  }, [selectedBinId, bucketsInActiveBin, setBinStatus, t]);

  const inventory = useMemo<DisplayInventory>(() => {
    const full = (rawInventory || []).filter(b => b.status === 'full').length;
    const empty = (rawInventory || []).filter(b => b.status === 'empty').length;
    const inProgress = (rawInventory || []).filter(b => b.status === 'in-progress').length;

    return {
      full_bins: full,
      empty_bins: empty,
      in_progress: inProgress,
      total: (rawInventory || []).length || 50,
      raw: rawInventory || [],
    };
  }, [rawInventory]);

  return {
    inventory,
    orchard,
    crew,
    selectedBinId,
    pendingUploads: Math.max(0, pendingUploads - waitingForOthers),
    rejectedScans,
    unknownScans,
    batch,
    showScanner,
    scanType,
    toast,
    setSelectedBinId,
    setToast,
    handleScanClick,
    handleRequestRefill,
    handleScan,
    addOne,
    closeScanner,
  };
}
