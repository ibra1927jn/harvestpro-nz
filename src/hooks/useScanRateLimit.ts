/**
 * useScanRateLimit — Intelligent scan rate limiting
 * 
 * Problem: Workers with trembling hands (fatigue/tremors) generate spam scans.
 * But experts can legitimately scan different buckets rapidly.
 * 
 * Solution:
 * - Different codes: 500ms global debounce (prevents mechanical spam)
 * - Same exact code: 3s cooldown while it stays in view (prevents tremor-induced duplicates)
 * - Haptic feedback on success/rejection: onScan puede devolver false (código que no
 *   vale o ya está en el lote) y entonces vibra como rechazo
 */
import { useCallback, useEffect, useRef } from 'react';
import { logger } from '@/utils/logger';

/** Sin verla este rato, la misma pegatina se ha vuelto a escanear a propósito: onScan decide */
const OUT_OF_VIEW_MS = 1000;

interface ScanRateLimitOptions {
    /** Cooldown for same code in ms (default: 3000ms) */
    sameScanCooldownMs?: number;
    /** Global debounce for any scan in ms (default: 500ms) */
    globalDebounceMs?: number;
}

interface ScanRateLimitResult {
    handleScan: (code: string) => void;
    /** Acepta ya los códigos leídos que esperaban su turno (antes de cerrar el escáner) */
    flush: () => void;
}

export function useScanRateLimit(
    onScan: (code: string) => boolean | void,
    options: ScanRateLimitOptions = {},
): ScanRateLimitResult {
    const {
        sameScanCooldownMs = 3000,
        globalDebounceMs = 500,
    } = options;

    // performance.now(), no Date.now(): si el móvil corrige su hora con el escáner abierto
    // (2 minutos atrás), nada se aceptaba hasta que el reloj volvía a pasar por ahí
    const lastScanTime = useRef<number>(-Infinity);
    // Por código, no solo el último: con dos pegatinas a la vista la cámara lee A, B, A, B…
    const times = useRef(new Map<string, { accepted: number; seen: number }>());
    // Los que esperan su turno, una vez cada uno: la cámara lee ~10 veces por segundo y el
    // mismo código se programaba, y se aceptaba, varias veces
    const waiting = useRef(new Map<string, ReturnType<typeof setTimeout>>());
    // El último onScan: cambia en cada render
    const onScanRef = useRef(onScan);
    onScanRef.current = onScan;

    const accept = useCallback((code: string) => {
        waiting.current.delete(code);
        const now = performance.now();
        lastScanTime.current = now;
        times.current.set(code, { accepted: now, seen: now });
        logger.info(`[Scanner] Scan accepted: "${code}"`);
        const ok = onScanRef.current(code) !== false;
        if (navigator.vibrate) navigator.vibrate(ok ? [200] : [50, 50, 50]);
    }, []);

    const handleScan = useCallback((code: string) => {
        const now = performance.now();
        const known = times.current.get(code);
        const stillInView = !!known && now - known.seen < OUT_OF_VIEW_MS;
        if (known) known.seen = now;

        // Case 1: Same code scanned again within long cooldown → REJECT (trembling hand)
        if (known && stillInView && now - known.accepted < sameScanCooldownMs) {
            logger.info(`[Scanner] Duplicate scan blocked: "${code}" (${now - known.accepted}ms ago)`);
            // Haptic rejection feedback: short triple vibration
            if (navigator.vibrate) {
                navigator.vibrate([50, 50, 50]);
            }
            return;
        }

        // Case 2: Too soon after another scan → después del antirrebote
        const timeSinceLastScan = now - lastScanTime.current;
        if (timeSinceLastScan < globalDebounceMs) {
            if (waiting.current.has(code)) return;
            logger.info(`[Scanner] Debounce: code "${code}" too fast (${timeSinceLastScan}ms)`);
            waiting.current.set(code, setTimeout(() => accept(code), globalDebounceMs - timeSinceLastScan));
            return;
        }

        // Case 3: Legitimate scan → ACCEPT
        accept(code);
    }, [accept, sameScanCooldownMs, globalDebounceMs]);

    const flush = useCallback(() => {
        for (const [code, timer] of [...waiting.current]) {
            clearTimeout(timer);
            accept(code);
        }
    }, [accept]);

    // Cerrado el escáner no se acepta nada más (con un bin, el segundo código a la vista)
    useEffect(() => {
        const timers = waiting.current;
        return () => { timers.forEach(clearTimeout); timers.clear(); };
    }, []);

    return { handleScan, flush };
}
