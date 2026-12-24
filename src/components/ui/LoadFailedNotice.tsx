/**
 * LoadFailedNotice — «no se ha podido leer» con reintentar. Se pone donde, sin
 * el dato, la pantalla diría 0 o «no hay nada» como si fuera verdad.
 */
import React, { useState } from 'react';
import { useTranslation } from '@/i18n';

interface LoadFailedNoticeProps {
    /** Si devuelve una promesa, el botón espera a que termine */
    onRetry?: () => void | Promise<unknown>;
    /** Qué falló, si el texto general no basta */
    message?: string;
    className?: string;
}

const LoadFailedNotice: React.FC<LoadFailedNoticeProps> = ({ onRetry, message, className = '' }) => {
    const { t } = useTranslation();
    const [busy, setBusy] = useState(false);
    const retry = async (): Promise<void> => {
        setBusy(true);
        try {
            await onRetry?.();
        } finally {
            setBusy(false);
        }
    };
    return (
        <div role="alert" className={`flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 ${className}`}>
            <span className="flex-1 min-w-[12rem]">{message ?? t('common.load_failed')}</span>
            {onRetry && (
                <button type="button" onClick={() => void retry()} disabled={busy} className="min-h-[40px] disabled:opacity-50 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100">
                    {t('common.retry')}
                </button>
            )}
        </div>
    );
};

export default LoadFailedNotice;
