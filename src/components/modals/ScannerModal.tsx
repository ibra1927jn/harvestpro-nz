import { logger } from '@/utils/logger';
import React, { useEffect, useRef, useState, useCallback } from 'react';
import QrScanner from 'qr-scanner';
import { useScanRateLimit } from '@/hooks/useScanRateLimit';
import { useBackCloses } from '@/hooks/useBackCloses';
import { nativeScannerService, type CameraProblem } from '@/services/native-scanner.service';
import type { BatchRow, ScanVerdict } from '@/services/scanLookup';
import { useDialogA11y } from '@/hooks/useDialogA11y';
import { announce } from '@/services/announcer';
import { useTranslation } from '@/i18n';

// qr-scanner 1.4 carga su worker con import() (Vite lo emite como chunk): no hace
// falta WORKER_PATH (es un setter vacío que solo avisa) ni una copia ?url del worker

interface ScannerModalProps {
  /** Cierra (botón, X, Atrás, Escape). Las cubetas leídas ya están en el móvil */
  onClose: () => void;
  /** Qué hacer con un código: lo decide quien guarda (useRunnerData) */
  onScan: (code: string, typed?: boolean) => ScanVerdict;
  scanType: 'BIN' | 'BUCKET';
  /** Pegatinas del lote en curso, la última primero */
  batch?: BatchRow[];
  /** Otra cubeta de alguien que ya está en el lote */
  onAddOne?: (code: string) => void;
}

const NO_ROWS: BatchRow[] = [];

/** Una persona del lote. La repetida ofrece otra cubeta; la que nadie conoce, en ámbar */
const BatchLine: React.FC<{ row: BatchRow; onAddOne?: (code: string) => void }> = ({ row, onAddOne }) => {
  const { t } = useTranslation();
  const lineRef = useRef<HTMLLIElement>(null);
  const known = row.name !== undefined;
  const lost = row.failed > 0;
  // La repetida puede estar más abajo en la lista
  useEffect(() => {
    if (row.repeat) lineRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [row.repeat]);
  return (
    <li
      ref={lineRef}
      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border ${lost ? 'bg-red-900 border-red-400' : known ? 'bg-emerald-500/20 border-emerald-500/30' : 'bg-amber-900 border-amber-400'}`}
    >
      <span className="min-w-0 text-white text-sm">
        <span className="font-mono font-bold tracking-widest break-all">{row.code}</span>
        {row.count > 1 && <span className="ml-2 font-bold">×{row.count}</span>}
        {row.name && row.name !== row.code && <span className="block text-xs text-white/80 truncate">{row.name}</span>}
        {!known && <span className="block text-xs font-bold text-amber-200">{t('runner.scanner.unknown')}</span>}
        {lost && <span className="block text-xs font-bold text-red-200">{t('runner.toast.not_saved', { n: row.failed })}</span>}
        {row.repeat && <span className="block text-xs font-bold text-amber-200">{t('runner.scanner.repeat')}</span>}
      </span>
      {row.repeat ? (
        <button
          type="button"
          onClick={() => onAddOne?.(row.code)}
          aria-label={`${t('runner.scanner.add_one')}: ${row.name ?? row.code}`}
          className="shrink-0 min-h-11 px-3 rounded-lg bg-white text-slate-900 text-sm font-bold"
        >
          {t('runner.scanner.add_one')}
        </button>
      ) : (
        <span aria-hidden="true" className={`material-symbols-outlined text-sm ${lost ? 'text-red-300' : known ? 'text-emerald-400' : 'text-amber-300'}`}>
          {lost ? 'error' : known ? 'check_circle' : 'help'}
        </span>
      )}
    </li>
  );
};

const PROBLEM_TEXT: Record<CameraProblem, string | null> = {
  none: 'runner.scanner.no_camera',
  denied: 'runner.scanner.denied',
  cancelled: 'runner.scanner.cancelled',
  other: null,
};

const ScannerModal: React.FC<ScannerModalProps> = ({ onClose, onScan, scanType, batch = NO_ROWS, onAddOne }) => {
  const { t } = useTranslation();
  const isBin = scanType === 'BIN';
  const [manualCode, setManualCode] = useState('');
  const [showManual, setShowManual] = useState(false);
  const [cameraError, setCameraError] = useState<CameraProblem | null>(null);
  const [showSuccess, setShowSuccess] = useState(false);
  /** Un código que no se ha apuntado: por qué, y qué se puede hacer */
  const [refused, setRefused] = useState<Extract<ScanVerdict, { state: 'refused' }> | null>(null);
  // El lector nativo solo si está instalado; si no, la cámara web, también en la app de Android
  const [isNative, setIsNative] = useState(() => nativeScannerService.isNativePlatform());
  const [nativeScanning, setNativeScanning] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const count = batch.reduce((n, r) => n + r.count, 0);

  // 🔊 Audio Feedback helper
  const playSuccessFeedback = useCallback(() => {
    try {
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioContextClass();
      const oscillator = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();
      oscillator.connect(gainNode);
      gainNode.connect(audioCtx.destination);
      oscillator.type = 'sine';
      oscillator.frequency.value = 800; // 800Hz beep
      gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime);
      oscillator.start();
      gainNode.gain.exponentialRampToValueAtTime(0.00001, audioCtx.currentTime + 0.1);
      oscillator.stop(audioCtx.currentTime + 0.1);
    } catch (_e) {
      // Silence if audio context blocked
    }
  }, []);

  // 🔧 Intelligent rate limiting — same code = 3s block, different code = 500ms debounce.
  // false = no se ha apuntado: vibra como rechazo
  const { handleScan: rateLimitedScan, flush } = useScanRateLimit((code: string) => {
    const verdict = onScan(code, showManual); // con el teclado abierto no hay cámara
    setRefused(verdict.state === 'refused' ? verdict : null);
    if (verdict.state === 'refused') return false;
    if (verdict.state === 'repeat') {
      announce(`${verdict.code}. ${t('runner.scanner.repeat')}`, 'assertive');
      return false;
    }
    if (verdict.state === 'added' && !verdict.known) {
      announce(`${verdict.code}. ${t('runner.scanner.unknown')}`, 'assertive');
      return false;
    }
    playSuccessFeedback();
    setShowSuccess(true);
    setTimeout(() => setShowSuccess(false), 500);
    announce(verdict.state === 'done'
      ? t('runner.scanner.sr_scanned', { code })
      : t(verdict.n === 1 ? 'runner.scanner.sr_batch_added_one' : 'runner.scanner.sr_batch_added_other', { code: verdict.code, n: verdict.n }));
    return true;
  }, { sameScanCooldownMs: 3000, globalDebounceMs: 500 });

  // Lo leído que esperaba su turno también se guarda
  const close = useCallback(() => {
    if (!isBin) flush();
    onClose();
  }, [isBin, flush, onClose]);
  // Teclado / lector de pantalla: foco dentro, Tab atrapado, Escape cierra, foco de vuelta
  useDialogA11y(dialogRef, { onClose: close });
  useBackCloses(close);

  // El callback cambia en cada render (lote, aviso de éxito…). La cámara lee
  // siempre el último desde un ref: si fuera dependencia del efecto, la cámara
  // se apagaba y volvía a arrancar tras cada escaneo y en lote se quedaba parada.
  const scanHandlerRef = useRef(rateLimitedScan);
  useEffect(() => {
    scanHandlerRef.current = rateLimitedScan;
  }, [rateLimitedScan]);

  // ── Native Scanner Flow ──────────────────────
  // Una lectura; con cubetas sigue con la siguiente. Denegado o cancelado: espera a la persona
  const startNativeScan = useCallback(async () => {
    setNativeScanning(true);
    setCameraError(null);
    let result = await nativeScannerService.scanNative();
    while (dialogRef.current && result.status === 'scanned') {
      scanHandlerRef.current(result.code);
      if (isBin) break;
      result = await nativeScannerService.scanNative();
    }
    if (!dialogRef.current) return; // cerrado mientras tanto
    setNativeScanning(false);
    if (result.status === 'unavailable') setIsNative(false);
    else if (result.status !== 'scanned') setCameraError(result.status);
  }, [isBin]);

  useEffect(() => {
    if (!isNative || showManual) return;
    void startNativeScan();
    return () => { void nativeScannerService.stopNativeScan(); };
  }, [isNative, showManual, startNativeScan]);

  // ── Web Scanner Flow (qr-scanner — CSP-compatible, sin eval()) ──────────
  useEffect(() => {
    // Skip web scanner if native or manual mode
    if (isNative || showManual) return;
    if (!videoRef.current) return;

    let scanner: QrScanner | null = null;
    let closed = false;

    const initScanner = async () => {
      try {
        scanner = new QrScanner(videoRef.current!, result => scanHandlerRef.current(result.data), {
          preferredCamera: 'environment',
          highlightScanRegion: true,
          highlightCodeOutline: true,
          maxScansPerSecond: 10,
          // Desactivar overlay de debug para mantener UI limpia
          returnDetailedScanResult: true,
        });
        await scanner.start();
      } catch (e) {
        // FIX H2: Camera init failure — auto-switch to manual
        logger.error('[Scanner] Camera init failed:', e);
        const problem = await nativeScannerService.cameraProblem();
        if (closed) return;
        setCameraError(problem);
        setShowManual(true);
      }
    };

    initScanner();

    return () => {
      closed = true;
      scanner?.stop();
      // El marco amarillo se mueve sin fin: quitarlo de la página no lo para y el
      // navegador seguía recalculando 60 veces por segundo hasta cerrar la app
      scanner?.$overlay?.getAnimations?.({ subtree: true }).forEach(a => a.cancel());
      scanner?.destroy();
    };
  }, [showManual, isNative]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (manualCode.trim()) {
      rateLimitedScan(manualCode.trim());
      setManualCode('');
    }
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={t(isBin ? 'runner.scanner.title_bin' : 'runner.scanner.title_bucket')}
      className="fixed inset-0 z-[100] bg-black flex flex-col animate-in fade-in duration-200"
    >
      {/* Header */}
      {/* En el flujo (antes absolute): con poca altura — landscape o teclado abierto — se pisaba con el formulario */}
      <div className="shrink-0 p-4 flex justify-between items-center z-10 bg-gradient-to-b from-black/80 to-transparent">
        <div className="text-white">
          <h2 className="text-lg font-bold flex items-center gap-2">
            {t(isBin ? 'runner.scanner.title_bin' : 'runner.scanner.title_bucket')}
            {isNative && (
              <span className="px-1.5 py-0.5 bg-emerald-500/20 border border-emerald-500/30 rounded text-[10px] font-bold text-emerald-400">
                {t('scanner.native')}
              </span>
            )}
          </h2>
          <p className="text-xs text-text-disabled">
            {isNative ? t('scanner.hardware_accelerated') : t('scanner.align_qr')}
          </p>
        </div>
        <button
          onClick={close}
          aria-label={t('runner.scanner.close')}
          className="size-10 bg-white/10 backdrop-blur-md rounded-full flex items-center justify-center text-white"
        >
          <span aria-hidden="true" className="material-symbols-outlined">close</span>
        </button>
      </div>

      {/* Camera Error Banner: en el flujo, no encima del campo */}
      {cameraError && (
        <div role="alert" className="shrink-0 mx-4 bg-red-700 text-white px-4 py-3 rounded-xl flex items-center gap-3">
          <span aria-hidden="true" className="material-symbols-outlined text-xl">videocam_off</span>
          <div>
            <p className="text-sm font-bold">{t('scanner.camera_unavailable')}</p>
            {PROBLEM_TEXT[cameraError] && <p className="text-sm">{t(PROBLEM_TEXT[cameraError])}</p>}
            {showManual && <p className="text-xs opacity-80">{t('runner.scanner.use_manual')}</p>}
          </div>
        </div>
      )}

      {/* Un código que no se ha apuntado: se queda hasta la siguiente lectura */}
      {refused && (
        <div role="alert" className="shrink-0 mx-4 mt-2 bg-amber-100 text-amber-950 px-4 py-3 rounded-xl">
          <p className="text-sm font-bold break-words">{refused.message}</p>
          {refused.action && (
            <button
              type="button"
              onClick={() => { setRefused(null); refused.action?.run(); }}
              className="mt-2 min-h-11 px-4 rounded-lg bg-amber-900 text-white text-sm font-bold"
            >
              {refused.action.label}
            </button>
          )}
        </div>
      )}

      {/* ✅ Scan Success Feedback */}
      {showSuccess && (
        <div className="absolute top-20 left-4 right-4 z-20 bg-emerald-500/90 backdrop-blur-md text-white px-4 py-3 rounded-xl flex items-center gap-3 animate-slide-down">
          <span aria-hidden="true" className="material-symbols-outlined text-xl">check_circle</span>
          <div>
            <p className="text-sm font-bold">{t('scanner.scanned')}</p>
            <p className="text-xs opacity-80">{t('scanner.code_registered')}</p>
          </div>
        </div>
      )}

      {/* Contenido con scroll propio: lista del lote + cámara / entrada manual */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="min-h-full flex flex-col justify-center gap-3 py-2">
          {/* Scanner Area */}
          <div className="w-full max-w-lg mx-auto relative px-4">
            {showManual ? (
              <form
                onSubmit={handleManualSubmit}
                className="bg-black/80 backdrop-blur-md p-6 rounded-2xl border border-white/10"
              >
                <label htmlFor="scanner-manual-code" className="block text-sm font-medium text-text-muted mb-2">
                  {t(isBin ? 'runner.scanner.enter_code_bin' : 'runner.scanner.enter_code_bucket')}
                </label>
                <input
                  id="scanner-manual-code"
                  type="text"
                  autoComplete="off"
                  autoCapitalize="none"
                  value={manualCode}
                  onChange={e => setManualCode(e.target.value)}
                  className="w-full bg-black/50 border border-white/20 rounded-xl px-4 py-3 text-white font-mono text-lg focus:border-primary outline-none mb-4"
                  placeholder={t('runner.scanner.code_example', { code: isBin ? 'BIN-07' : 'P101001' })}
                  autoFocus
                />
                <button
                  type="submit"
                  className="w-full bg-primary text-white font-bold py-3 rounded-xl active:scale-95 transition-transform"
                >
                  {t('scanner.submit_code')}
                </button>
              </form>
            ) : isNative ? (
              /* Native scanner — Capacitor handles the camera feed */
              <div className="bg-black/80 backdrop-blur-md p-8 rounded-2xl border border-white/10 text-center">
                {nativeScanning ? (
                  <>
                    <div className="w-16 h-16 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
                    <p className="text-white font-semibold">{t('runner.scanner.native_active')}</p>
                    <p className="text-sm text-white/60 mt-1">{t('runner.scanner.point_camera')}</p>
                  </>
                ) : (
                  <>
                    <span aria-hidden="true" className="material-symbols-outlined text-5xl text-emerald-400 mb-4 block">
                      qr_code_scanner
                    </span>
                    <button
                      onClick={startNativeScan}
                      className="bg-emerald-500 text-white font-bold py-3 px-8 rounded-xl active:scale-95 transition-transform"
                    >
                      {t('scanner.scan_again')}
                    </button>
                  </>
                )}
              </div>
            ) : (
              /* Web scanner — qr-scanner (CSP-compatible, sin eval) */
              <div className="rounded-2xl overflow-hidden bg-black border border-white/20 shadow-2xl relative">
                <video
                  ref={videoRef}
                  className="w-full h-full object-cover rounded-2xl"
                  style={{ minHeight: 280 }}
                />
              </div>
            )}
          </div>
          {/* Batch List UI: debajo del campo, para que el campo quede a la vista */}
          {batch.length > 0 && (
            <div className="mx-4 max-h-56 overflow-y-auto bg-black/60 backdrop-blur-md rounded-xl border border-white/20 p-3 custom-scrollbar">
              <h3 className="text-white text-xs font-bold mb-2 px-1 uppercase tracking-wider">
                {t('runner.scanner.batch_count', { n: count })}
              </h3>
              <ul className="flex flex-col gap-1.5">
                {batch.map(row => (
                  <BatchLine key={row.code} row={row} onAddOne={onAddOne} />
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* Footer Actions: en el flujo, siempre debajo del contenido */}
      <div className="shrink-0 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col items-center gap-3 z-30">
        <button
          onClick={() => {
            setShowManual(!showManual);
            setCameraError(null);
          }}
          className="text-sm font-medium text-white/80 underline decoration-white/30 underline-offset-4 pointer-events-auto"
        >
          {showManual ? t('scanner.switch_camera') : t('scanner.problem_scanning')}
        </button>
        {/* Batch Done Button */}
        {batch.length > 0 && (
          <div className="w-full">
            <button
              onClick={close}
              className="w-full bg-emerald-500 hover:bg-emerald-600 text-white font-black text-lg py-4 rounded-xl shadow-[0_0_20px_rgba(16,185,129,0.3)] active:scale-95 transition-all flex items-center justify-center gap-2"
            >
              <span aria-hidden="true" className="material-symbols-outlined">done_all</span>
              {t('runner.scanner.complete_batch', { n: count })}
            </button>
          </div>
        )}
      </div>

      <style>{`
                /* Native scanner: transparent body for camera preview */
                body.scanner-active { background: transparent !important; }
                body.scanner-active > *:not(.scanner-overlay) { opacity: 0.1; }
            `}</style>
    </div>
  );
};

export default ScannerModal;
