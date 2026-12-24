/**
 * RiskBadge — Visual risk indicator for picker alerts
 * Extracted from PickerProfileDrawer.tsx
 */
import React from 'react';
import { useTranslation } from '@/i18n';
import type { RiskBadge as Risk } from '@/services/picker-history.service';

const icons: Record<Risk['type'], string> = {
    fatigue: '🔋', chronic_topup: '💸', quality_drop: '📉'
};
const bgColors: Record<Risk['severity'], string> = {
    warning: 'bg-amber-50 border-amber-200 text-amber-800',
    critical: 'bg-red-50 border-red-200 text-red-800',
};

const RiskBadge: React.FC<{ badge: Risk }> = ({ badge }) => {
    const { t } = useTranslation();
    return (
        <div className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-medium ${bgColors[badge.severity]}`}>
            <span className="text-base">{icons[badge.type]}</span>
            <div>
                <p className="font-bold">{t(`panel.risk.${badge.type}`)}</p>
                <p className="opacity-70 text-[10px]">{t(`panel.risk.${badge.type}_detail`, badge.facts)}</p>
            </div>
        </div>
    );
};

export default RiskBadge;
