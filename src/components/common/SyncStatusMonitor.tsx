import { logger } from '@/utils/logger';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useHarvestStore } from '../../stores/useHarvestStore';
import { offlineService } from '../../services/offline.service';
import { syncService } from '../../services/sync.service';
import { JUST_SAVED_MS, waitingChanges, type WaitingChanges } from '../../services/pendingWork.service';
import { useAuth } from '@/context/AuthContext';
import { sendEverything } from '../../services/sendNow';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import { announce } from '../../services/announcer';
import { useTranslation } from '@/i18n';
import type { FailedChange } from './FailedChangesBanner';
import { onLocalDbChange } from '../../services/dbChanges';
import { OTHER_ORCHARD } from '../../services/sync-queue/failureReasons';
import { heldScans } from '../../services/sync-queue/ownerRules';

/** Casi nunca hace falta: no va con la primera pantalla (está en el precache, abre sin señal) */
const FailedChangesBanner = React.lazy(() => import('./FailedChangesBanner'));

const SyncStatusMonitor: React.FC = () => {
    const { t } = useTranslation();
    const { isAuthenticated, isLoading } = useAuth();
    const signedOut = !isAuthenticated && !isLoading;
    const buckets = useHarvestStore((state) => state.buckets);
    const currentUser = useHarvestStore(s => s.currentUser);
    const userId = currentUser?.id;
    const role = currentUser?.role;
    // Los rechazados no están "pendientes": antes dejaban el aviso de sincronizando para siempre
    const storePending = buckets.filter(b => !b.synced && !b.failed).length;
    const [vaultPending, setVaultPending] = useState<number>(0);
    // Fichajes, inspecciones, bins, mensajes…
    const [changes, setChanges] = useState<WaitingChanges>({ sending: 0, fresh: 0, retries: 0, held: [] });
    const maxRetries = changes.retries;
    // Lo de otra persona del mismo móvil que esta cuenta no puede enviar
    const heldNames = [...heldScans(buckets, currentUser).map(b => b.owner_name), ...changes.held];
    const [lastSyncAgoSec, setLastSyncAgoSec] = useState<number | null>(null);
    const [showSuccess, setShowSuccess] = useState(false);
    const [isSyncing, setIsSyncing] = useState(false);
    // Cambios que no se pudieron enviar (dead letter queue de este móvil)
    const [deadLetters, setDeadLetters] = useState<FailedChange[]>([]);
    const [retryingFailed, setRetryingFailed] = useState(false);
    const [refusedAgain, setRefusedAgain] = useState(false);
    // Mientras se reintentan siguen en pantalla: salen de la lista y pueden volver enseguida
    const retryingRef = useRef(false);

    const { isOnline, wasOffline, clearWasOffline } = useNetworkStatus();

    // Handle reconnection from offline → online (with jitter to prevent thundering herd)
    useEffect(() => {
        if (wasOffline && isOnline) {
            // Stagger sync by 0-30s to prevent hundreds of devices
            // from DDoS-ing Supabase when Wi-Fi returns at end of shift
            const delay = Math.floor(Math.random() * 30_000);
            const timer = setTimeout(() => syncService.processQueue(), delay);
            clearWasOffline();
            return () => clearTimeout(timer);
        }
    }, [wasOffline, isOnline, clearWasOffline]);

    const loadDeadLetters = useCallback(async (): Promise<FailedChange[]> => {
        // El runner ve sus cubetas rechazadas en Logística; a quien además del huerto
        // le cambiaron el rol, aquí: si no, no las veía en ninguna pantalla
        const scans = role === 'runner' ? [] : await offlineService.getScansOfOtherOrchard(userId);
        const dead: FailedChange[] = [
            ...(await syncService.getDeadLetters(Infinity, userId)),
            ...scans.map(b => {
                const at = Date.parse(b.timestamp);
                return { id: b.id, type: 'SCAN', failureReason: OTHER_ORCHARD, movedAt: at, madeAt: at, noRetry: true };
            }),
        ];
        if (!retryingRef.current) {
            setDeadLetters(prev =>
                prev.length === dead.length && prev.every((d, i) => d.id === dead[i].id && d.movedAt === dead[i].movedAt && d.heldFor === dead[i].heldFor)
                    ? prev : dead
            );
        }
        return dead;
    }, [userId, role]);

    // Pendientes reales en Dexie + metadatos: se relee cuando cambia la BD local (no cada 5 s)
    useEffect(() => {
        let again: ReturnType<typeof setTimeout> | undefined;
        const checkStatus = async () => {
            try {
                const count = await offlineService.getPendingCount();
                setVaultPending(count);

                const waiting = await waitingChanges(userId, isOnline);
                setChanges(waiting);
                // Uno recién guardado que no acaba de salir no avisa: se vuelve a mirar
                clearTimeout(again);
                if (waiting.fresh > 0) again = setTimeout(checkStatus, JUST_SAVED_MS);
                await loadDeadLetters();

                // Update "last synced" relative time (now async — Dexie)
                const lastSync = await syncService.getLastSyncTime();
                // Se guarda la antigüedad en segundos; el texto se traduce al pintar
                if (lastSync) setLastSyncAgoSec(Math.floor((Date.now() - lastSync) / 1000));
            } catch (error) {
                logger.error('Failed to check sync status:', error);
            }
        };

        checkStatus();
        const stop = onLocalDbChange(checkStatus);
        return () => { stop(); clearTimeout(again); };
    }, [userId, isOnline, loadDeadLetters]);

    const heldBuckets = heldNames.length - changes.held.length;
    const displayCount = Math.max(storePending, vaultPending) - heldBuckets + changes.sending;

    // Aviso verde cuando sale lo que esperaba, no cuando pasa a esperar a otra persona
    const before = useRef({ waiting: displayCount, held: heldNames.length });
    const heldCount = heldNames.length;
    useEffect(() => {
        const { waiting, held } = before.current;
        before.current = { waiting: displayCount, held: heldCount };
        if (displayCount > 0) setShowSuccess(false);
        else if (waiting > 0 && heldCount <= held && isOnline) setShowSuccess(true);
    }, [displayCount, heldCount, isOnline]);
    useEffect(() => {
        if (!showSuccess) return;
        const timer = setTimeout(() => setShowSuccess(false), 3000);
        return () => clearTimeout(timer);
    }, [showSuccess]);

    // Manual sync trigger
    const handleManualSync = useCallback(async () => {
        if (!isOnline || isSyncing) return;
        setIsSyncing(true);
        try {
            await sendEverything();
        } finally {
            setIsSyncing(false);
        }
    }, [isOnline, isSyncing]);

    // Volver a enviar lo que el servidor no aceptó
    const handleRetryFailed = useCallback(async (ids?: string[]) => {
        if (retryingRef.current) return;
        const before = new Map(deadLetters.map(d => [d.id, d.movedAt]));
        retryingRef.current = true;
        setRetryingFailed(true);
        setRefusedAgain(false);
        try {
            await syncService.retryDeadLetters(userId, ids);
        } catch (error) {
            logger.error('Failed to retry refused changes:', error);
        } finally {
            retryingRef.current = false;
            setRetryingFailed(false);
            const refused = (await loadDeadLetters()).some(d => before.has(d.id) && before.get(d.id) !== d.movedAt);
            setRefusedAgain(refused);
            if (refused) announce(t('sync.dead_still'), 'assertive');
        }
    }, [userId, deadLetters, loadDeadLetters, t]);

    // Calcular si ultima sync fue hace mas de 30 minutos
    const [lastSyncMs, setLastSyncMs] = useState<number | null>(null);
    useEffect(() => {
        const checkSyncAge = async () => {
            try {
                const lastSync = await syncService.getLastSyncTime();
                setLastSyncMs(lastSync);
            } catch {
                // Silenciar error — no critico
            }
        };
        checkSyncAge();
        const interval = setInterval(checkSyncAge, 15_000);
        return () => clearInterval(interval);
    }, []);

    const isStaleSync = lastSyncMs !== null && (Date.now() - lastSyncMs) > 30 * 60 * 1000;
    const lastSyncAgo = lastSyncAgoSec === null ? null
        : lastSyncAgoSec < 60 ? t('sync.just_now')
        : lastSyncAgoSec < 3600 ? t('sync.minutes_ago', { n: Math.floor(lastSyncAgoSec / 60) })
        : t('sync.hours_ago', { n: Math.floor(lastSyncAgoSec / 3600) });
    const hasSyncError = maxRetries >= 10;

    // Lector de pantalla: avisar de los cambios de estado por las regiones persistentes
    const prevOnline = React.useRef(isOnline);
    useEffect(() => {
        if (prevOnline.current === isOnline) return;
        prevOnline.current = isOnline;
        announce(
            isOnline ? t('sync.sr_back_online') : t('sync.sr_offline'),
            isOnline ? 'polite' : 'assertive'
        );
        // Solo cuando cambia la conexión
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOnline]);
    const syncErrorShown = hasSyncError && displayCount > 0 && !signedOut;
    useEffect(() => {
        if (syncErrorShown) announce(t('sync.sr_error', { n: displayCount }), 'assertive');
        // Solo al entrar en error, no en cada cambio del contador
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [syncErrorShown]);
    useEffect(() => {
        if (showSuccess) announce(t('sync.sr_all_synced'));
        // Solo al pasar a "todo sincronizado"
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [showSuccess]);

    // 1. Offline Warning (High Priority)
    if (!isOnline) {
        return (
            <div
                className="bg-red-50 border-b border-red-100 px-4 py-2 flex items-center justify-between shrink-0 z-50 animate-in slide-in-from-top"
            >
                <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-red-600 text-lg" aria-hidden="true">wifi_off</span>
                    <p className="text-red-800 text-xs font-bold uppercase tracking-wide">{t('sync.offline')}</p>
                </div>
                <div className="flex items-center gap-2">
                    {displayCount > 0 && (
                        <span className="text-[10px] font-bold bg-white/50 px-2 py-0.5 rounded text-red-700">
                            {t('sync.queued_n', { n: displayCount })}
                        </span>
                    )}
                    {lastSyncAgo && (
                        <span className="text-[10px] text-red-500">
                            {t('sync.last_sync', { ago: lastSyncAgo })}
                        </span>
                    )}
                </div>
            </div>
        );
    }

    const refusedNotice = deadLetters.length > 0 && (
        <React.Suspense fallback={null}>
            <FailedChangesBanner
                items={deadLetters}
                retrying={retryingFailed}
                refusedAgain={refusedAgain}
                onRetry={ids => { void handleRetryFailed(ids); }}
            />
        </React.Suspense>
    );
    const waitingNotice = (text: string) => (
        <div className="bg-amber-50 border-b border-amber-100 px-4 py-2 shrink-0 z-50" role="status" data-testid="held-banner">
            <p className="flex items-center gap-2 text-amber-800 text-xs font-bold">
                <span className="material-symbols-outlined text-amber-600 text-lg" aria-hidden="true">lock_clock</span>
                {text}
            </p>
        </div>
    );

    // 1b. Sin nadie dentro no sale nada: ni «enviando» ni botones que no harían nada
    if (signedOut) {
        const waiting = displayCount + heldCount;
        return refusedNotice || (waiting > 0 ? waitingNotice(t('sync.waiting_sign_in', { n: waiting })) : null);
    }

    // 2. Sync error: demasiados reintentos — boton de retry visible
    if (syncErrorShown) {
        return (
            <div
                className="bg-red-50 border-b border-red-200 px-4 py-2 flex items-center justify-between shrink-0 z-50 animate-in slide-in-from-top"
            >
                <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-red-600 text-lg" aria-hidden="true">sync_problem</span>
                    <div>
                        <p className="text-red-800 text-xs font-bold uppercase tracking-wide">{t('sync.error')}</p>
                        <p className="text-[10px] text-red-600">{t('sync.items_failed', { n: displayCount, retries: maxRetries })}</p>
                    </div>
                </div>
                <button
                    onClick={handleManualSync}
                    disabled={isSyncing}
                    className="text-[10px] font-bold bg-red-600 hover:bg-red-700 text-white px-3 py-1 rounded-lg transition-colors disabled:opacity-50 flex items-center gap-1"
                    aria-label={t('sync.retry_sync')}
                >
                    <span aria-hidden="true" className="material-symbols-outlined text-xs">refresh</span>
                    {isSyncing ? t('sync.retrying') : t('sync.retry_now')}
                </button>
            </div>
        );
    }

    // 2b. Cambios que no se enviaron (no se reintentan solos): visibles, con motivo
    if (refusedNotice) return refusedNotice;

    // 3. Success Toast (auto-dismiss)
    if (showSuccess) {
        return (
            <div
                className="bg-green-50 border-b border-green-100 px-4 py-2 flex items-center justify-between shrink-0 z-50 animate-in slide-in-from-top"
            >
                <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-green-600 text-lg" aria-hidden="true">check_circle</span>
                    <p className="text-green-800 text-xs font-bold uppercase tracking-wide">{t('sync.all_synced')}</p>
                </div>
                {lastSyncAgo && (
                    <span className="text-[10px] text-green-600">
                        {lastSyncAgo}
                    </span>
                )}
            </div>
        );
    }

    // 3b. Lo que dejó otra persona en este móvil y no se envía con esta cuenta
    if (heldCount > 0 && displayCount === 0) {
        const [name, ...others] = new Set(heldNames);
        return waitingNotice(
            name && others.length === 0
                ? t('sync.held_other_user', { n: heldCount, name })
                : t('sync.held_other_people', { n: heldCount })
        );
    }

    // 4. Stale sync warning: ultima sync > 30 min
    if (isStaleSync && displayCount === 0) {
        return (
            <div
                className="bg-amber-50 border-b border-amber-100 px-4 py-2 flex items-center justify-between shrink-0 z-50 animate-in slide-in-from-top"
            >
                <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-amber-600 text-lg" aria-hidden="true">schedule</span>
                    <div>
                        <p className="text-amber-800 text-xs font-bold uppercase tracking-wide">{t('sync.stale')}</p>
                        <p className="text-[10px] text-amber-600">{t('sync.last_synced', { ago: lastSyncAgo ?? '' })}</p>
                    </div>
                </div>
                <button
                    onClick={handleManualSync}
                    disabled={isSyncing}
                    className="text-[10px] font-bold bg-amber-200 hover:bg-amber-300 px-3 py-1 rounded text-amber-800 transition-colors disabled:opacity-50 flex items-center gap-1"
                    aria-label={t('sync.sync_now')}
                >
                    <span aria-hidden="true" className="material-symbols-outlined text-xs">sync</span>
                    {isSyncing ? t('sync.syncing') : t('sync.sync_now')}
                </button>
            </div>
        );
    }

    // 5. Syncing State / Pending Queue
    if (displayCount > 0) {
        return (
            <div
                className="bg-orange-50 border-b border-orange-100 px-4 py-2 flex items-center justify-between shrink-0 z-50 animate-in slide-in-from-top"
            >
                <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-orange-600 text-lg" aria-hidden="true">cloud_sync</span>
                    <p className="text-orange-800 text-xs font-bold uppercase tracking-wide">
                        {t('sync.syncing_n', { n: displayCount })}
                        {maxRetries > 0 && (
                            <span className="text-[10px] opacity-75 ml-1">{t('sync.retry_of', { n: maxRetries, max: 50 })}</span>
                        )}
                    </p>
                </div>

                <div className="flex items-center gap-3">
                    <button
                        onClick={handleManualSync}
                        disabled={isSyncing}
                        className="text-[10px] font-bold bg-orange-200 hover:bg-orange-300 px-2 py-0.5 rounded text-orange-800 transition-colors disabled:opacity-50"
                        aria-label={isSyncing ? t('sync.in_progress') : t('sync.sync_now')}
                    >
                        {isSyncing ? t('sync.syncing') : t('sync.sync_now')}
                    </button>
                    <div className="size-4 border-2 border-orange-200 border-t-orange-600 rounded-full animate-spin" aria-hidden="true" />
                </div>
            </div>
        );
    }

    return null;
};

export default SyncStatusMonitor;