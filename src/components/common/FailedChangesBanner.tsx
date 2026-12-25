/**
 * Aviso rojo: cambios que el servidor no aceptó y siguen solo en este móvil. Dice de
 * quién y de cuándo son y por qué, y los vuelve a enviar quien los hizo (p. ej. el
 * manager ya reabrió el día). No se pueden borrar desde aquí: puede ser un fichaje.
 * Sin sesión (pantalla de entrada) no enseña nombres ni envía: solo qué cambio y por qué.
 */
import React, { useState } from 'react';
import { useHarvestStore } from '../../stores/useHarvestStore';
import { useAuth } from '@/context/AuthContext';
import type { syncService } from '../../services/sync.service';
import { useTranslation } from '@/i18n';
import { formatNZDateTime } from '@/utils/nzFormat';
import { syncTypeLabel, syncFailureReason } from './syncTypeLabel';

export type FailedChange = Awaited<ReturnType<typeof syncService.getDeadLetters>>[number] & {
    /** Se ve pero no se vuelve a enviar: cubetas de otro huerto (el manager pudo apuntarlas ya a mano) */
    noRetry?: boolean;
};

interface Props {
    items: FailedChange[];
    retrying: boolean;
    /** Se reintentó y el servidor volvió a decir que no */
    refusedAgain: boolean;
    /** Sin ids: todos los de esta persona */
    onRetry: (ids?: string[]) => void;
}

const retryButton = 'shrink-0 min-h-[44px] px-3 rounded-lg text-xs font-bold bg-red-600 text-white hover:bg-red-700 disabled:opacity-50';

const FailedChangesBanner: React.FC<Props> = ({ items, retrying, refusedAgain, onRetry }) => {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const crew = useHarvestStore(s => s.crew);
    const { isAuthenticated } = useAuth();
    const personOf = (d: FailedChange) => (isAuthenticated ? d.personName ?? crew.find(p => p.id === d.personId)?.name : undefined);
    const canSend = (d: FailedChange) => isAuthenticated && !d.heldFor && !d.noRetry;
    const own = items.filter(canSend).length;

    return (
        <div className="bg-red-50 border-b border-red-200 px-4 py-2 shrink-0 z-50" role="alert" data-testid="dead-letter-banner">
            <button
                type="button"
                onClick={() => setOpen(v => !v)}
                aria-expanded={open}
                className="w-full flex items-center justify-between gap-2 text-left"
            >
                <span className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-red-600 text-lg" aria-hidden="true">sync_problem</span>
                    <span className="text-red-800 text-xs font-bold">
                        {t(items.length === 1 ? 'sync.dead_one' : 'sync.dead_other', { n: items.length })}
                    </span>
                </span>
                <span className="material-symbols-outlined text-red-600 text-base" aria-hidden="true">
                    {open ? 'expand_less' : 'expand_more'}
                </span>
            </button>
            {open && (
                <div className="mt-2 max-h-[50vh] overflow-y-auto text-xs text-red-800">
                    <div className="flex items-center justify-between gap-3">
                        {isAuthenticated && <p className={refusedAgain ? 'font-bold' : ''}>{t(refusedAgain ? 'sync.dead_still' : 'sync.dead_hint')}</p>}
                        {own > 1 && (
                            <button type="button" disabled={retrying} onClick={() => onRetry()} className={retryButton}>
                                {t('sync.dead_retry_all', { n: own })}
                            </button>
                        )}
                    </div>
                    <ul className="mt-1 divide-y divide-red-100">
                        {items.map(d => (
                            <li key={d.id} className="py-1.5 flex items-center justify-between gap-3">
                                <span>
                                    {[syncTypeLabel(t, d.type), personOf(d), syncFailureReason(t, d.failureReason, d.type)].filter(Boolean).join(' — ')}
                                    {d.madeAt ? ` (${formatNZDateTime(d.madeAt)})` : ''}
                                    {isAuthenticated && d.heldFor && <span className="block font-bold">{t('sync.dead_held', { name: d.heldFor })}</span>}
                                </span>
                                {canSend(d) && (
                                    <button type="button" disabled={retrying} onClick={() => onRetry([d.id])} className={retryButton}>
                                        {retrying ? t('sync.retrying') : t('sync.dead_retry')}
                                    </button>
                                )}
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </div>
    );
};

export default FailedChangesBanner;
