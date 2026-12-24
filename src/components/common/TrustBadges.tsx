/**
 * TrustBadges — cubetas de hoy que están en el servidor, arriba del panel.
 *
 * Antes decía también «RLS Security Active», «Compliant» y «Live» sin comprobar
 * nada, y «N alerts» contaba descansos que nadie apunta. Quién no llega al mínimo
 * sale en el panel de salarios, con nombre e importe.
 */
import React from 'react';
import { useTranslation } from '@/i18n';
import { useHarvestStore } from '../../stores/useHarvestStore';
import { formatNZNumber } from '@/utils/nzFormat';

export const TrustBadges: React.FC = () => {
    const { t } = useTranslation();
    const recordCount = useHarvestStore(s => s.bucketRecords?.length ?? 0);
    const unread = useHarvestStore(s => s.dataStatus === 'loading' || s.dataStatus === 'failed');
    if (unread) return null;

    return (
        <div className="mb-4 inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold border rounded-full bg-sky-50 text-sky-700 border-sky-200">
            <span aria-hidden="true" className="material-symbols-outlined text-sm">database</span>
            <span>{t('dashboard.trust.records').replace('{n}', formatNZNumber(recordCount))}</span>
        </div>
    );
};

export default TrustBadges;
