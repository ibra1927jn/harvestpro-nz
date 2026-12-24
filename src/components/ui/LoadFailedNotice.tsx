/**
 * LoadFailedNotice — «no se ha podido leer» con reintentar. Se pone donde, sin
 * el dato, la pantalla diría 0 o «no hay nada» como si fuera verdad.
 */
import React from 'react';
import { useTranslation } from '@/i18n';

interface LoadFailedNoticeProps {
    onRetry?: () => void;
    /** Qué falló, si el texto general no basta */
    message?: string;
    className?: string;
}

const LoadFailedNotice: React.FC<LoadFailedNoticeProps> = ({ onRetry, message, className = '' }) => {
    const { t } = useTranslation();
    return (
        <div role="alert" className={`flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 ${className}`}>
            <span className="flex-1 min-w-[12rem]">{message ?? t('common.load_failed')}</span>
            {onRetry && (
                <button type="button" onClick={onRetry} className="min-h-[40px] rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100">
                    {t('common.retry')}
                </button>
            )}
        </div>
    );
};

export default LoadFailedNotice;
