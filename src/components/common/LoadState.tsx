/**
 * LoadState — qué se enseña cuando algo no se ha podido leer (sin señal, servidor
 * caído). Quien ve «no hay nada» o un cero actúa: vuelve a meter las horas, manda
 * a la gente a casa.
 *  - CouldNotLoad: no hay nada guardado que enseñar; ocupa el sitio de la lista.
 *  - SavedCopyNotice: se ve lo último que se leyó, dicho con calma (sin señal es
 *    lo normal en el huerto, no una alarma). Con `text` dice otra cosa.
 *  - NotReadYet: una lista que está vacía porque aún no se ha leído (cargando) o
 *    no se ha podido leer.
 */
import React, { useState } from 'react';
import EmptyState from '@/components/ui/EmptyState';
import { useTranslation } from '@/i18n';

/** Reintentar: mientras dura no se pide dos veces; si vuelve a fallar lo dice quien carga */
function useRetry(onRetry?: () => unknown): { busy: boolean; retry: () => void } {
    const [busy, setBusy] = useState(false);
    const retry = () => {
        if (busy) return;
        setBusy(true);
        void (async () => onRetry?.())().catch(() => undefined).finally(() => setBusy(false));
    };
    return { busy, retry };
}

export const CouldNotLoad: React.FC<{ onRetry?: () => unknown; title?: string; compact?: boolean }> = ({ onRetry, title, compact = true }) => {
    const { t } = useTranslation();
    const { busy, retry } = useRetry(onRetry);
    return (
        <div role="alert" data-testid="could-not-load">
            <EmptyState
                icon="cloud_off"
                title={title ?? t('common.load_failed')}
                subtitle={t('common.load_failed_desc')}
                action={onRetry && { label: t(busy ? 'common.loading' : 'common.retry'), onClick: retry, icon: 'refresh' }}
                compact={compact}
            />
        </div>
    );
};

export const SavedCopyNotice: React.FC<{ onRetry?: () => unknown; className?: string; text?: string }> = ({ onRetry, className = '', text }) => {
    const { t } = useTranslation();
    const { busy, retry } = useRetry(onRetry);
    return (
        <div role="status" data-testid="saved-copy" className={`flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700 ${className}`}>
            <span aria-hidden="true" className="material-symbols-outlined text-base text-slate-500">cloud_off</span>
            <span className="flex-1">{text ?? t('common.saved_copy')}</span>
            {onRetry && (
                <button type="button" onClick={retry} className="min-h-11 px-2 font-bold underline">
                    {t(busy ? 'common.loading' : 'common.retry')}
                </button>
            )}
        </div>
    );
};

/** ¿Está vacía porque no hay nada, o porque no se ha leído? Solo en el segundo caso va NotReadYet */
export const isUnread = (status: string): boolean => status === 'loading' || status === 'failed';

export const NotReadYet: React.FC<{ status: string; onRetry?: () => unknown; title?: string }> = ({ status, onRetry, title }) => {
    const { t } = useTranslation();
    if (status === 'failed') return <CouldNotLoad onRetry={onRetry} title={title} />;
    return (
        <div className="flex justify-center py-12" role="status" aria-busy="true" aria-label={t('common.loading')} data-testid="not-read-yet">
            <div className="w-8 h-8 border-3 border-slate-200 border-t-primary rounded-full animate-spin" />
        </div>
    );
};
