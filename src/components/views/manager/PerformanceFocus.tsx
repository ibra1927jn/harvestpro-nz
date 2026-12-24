/**
 * PerformanceFocus — Top performers + Needs attention panels
 * 
 * Replaces the plain crew list on the Dashboard with actionable
 * executive insights: who's leading and who needs help.
 */
import React, { useMemo } from 'react';
import { useTranslation } from '@/i18n';
import { Picker, BucketRecord } from '../../../types';
import { Tab } from '../../../types';
import { selectPickers } from '@/services/harvestMetrics/roster';
import { countsAsBucket } from '@/services/harvestMetrics/buckets';

interface PerformanceFocusProps {
    crew: Picker[];
    bucketRecords: BucketRecord[];
    setActiveTab: (tab: Tab) => void;
    onUserSelect?: (user: Partial<Picker>) => void;
}

const PerformanceFocus: React.FC<PerformanceFocusProps> = ({
    crew,
    bucketRecords,
    setActiveTab,
    onUserSelect,
}) => {
    // Cubetas de cada picker que trabaja o ha trabajado hoy aquí. `crew` es la plantilla
    // de toda la empresa: quien no ha venido no va «por debajo de la media» ni la baja.
    const rankedPickers = useMemo(() => {
        const counts = new Map<string, number>();
        for (const r of bucketRecords) {
            if (r.picker_id && countsAsBucket(r)) counts.set(r.picker_id, (counts.get(r.picker_id) ?? 0) + 1);
        }
        return selectPickers(crew)
            // La cubeta lleva el id de la persona o, si se escaneó sin conexión, su código corto
            .map(p => ({ id: p.id, name: p.name, count: counts.get(p.id) ?? counts.get(p.picker_id) ?? 0, came: !!(p.checked_in_today || p.check_in) }))
            .filter(p => p.count > 0 || p.came)
            .sort((a, b) => b.count - a.count);
    }, [crew, bucketRecords]);

    const avgBuckets = rankedPickers.length > 0
        ? Math.round(rankedPickers.reduce((s, p) => s + p.count, 0) / rankedPickers.length)
        : 0;

    const topPerformers = rankedPickers.slice(0, 3);
    const needsAttention = rankedPickers
        .filter(p => p.count < avgBuckets)
        .slice(-3)
        .reverse();

    const { t } = useTranslation();

    const handlePickerClick = (picker: { id: string; name: string }) => {
        if (onUserSelect) {
            onUserSelect({ id: picker.id, name: picker.name, role: 'picker' });
        }
    };

    if (rankedPickers.length === 0) return null;

    return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Top Performers */}
            <div className="bg-emerald-50/50 p-4 rounded-2xl border border-emerald-100 dash-card-enter anim-delay" style={{ '--delay': '300ms' } as React.CSSProperties}>
                <h4 className="text-sm font-bold text-emerald-800 mb-3 flex items-center gap-2">
                    <span aria-hidden="true" className="material-symbols-outlined text-base">trophy</span>
                    {t('dashboard.perf.top_today').replace('{n}', String(topPerformers.length))}
                </h4>
                {topPerformers.length > 0 ? (
                    <ul className="space-y-2">
                        {topPerformers.map((p, i) => (
                            <li key={p.id} className="-mx-2">
                                <button
                                    type="button"
                                    onClick={() => handlePickerClick(p)}
                                    className="w-full flex justify-between items-center text-sm text-left hover:bg-emerald-100/50 rounded-lg px-2 py-1.5 transition-colors"
                                >
                                <span className="flex items-center gap-2">
                                    <span className="w-5 h-5 rounded-full bg-emerald-200 text-emerald-800 text-[10px] font-bold flex items-center justify-center">
                                        {i + 1}
                                    </span>
                                    <span className="font-medium text-slate-700">{p.name}</span>
                                </span>
                                <span className="font-bold text-emerald-700">{p.count} 🪣</span>
                                </button>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className="text-sm text-emerald-600/60">{t('dashboard.perf.no_data')}</p>
                )}
            </div>

            {/* Needs Attention */}
            <div className="bg-amber-50/50 p-4 rounded-2xl border border-amber-100 dash-card-enter anim-delay" style={{ '--delay': '400ms' } as React.CSSProperties}>
                <h4 className="text-sm font-bold text-amber-800 mb-3 flex items-center gap-2">
                    <span aria-hidden="true" className="material-symbols-outlined text-base">help</span>
                    {t('dashboard.perf.below_avg').replace('{n}', String(avgBuckets))}
                </h4>
                {needsAttention.length > 0 ? (
                    <>
                        <ul className="space-y-2">
                            {needsAttention.map(p => (
                                <li key={p.id} className="-mx-2">
                                    <button
                                        type="button"
                                        onClick={() => handlePickerClick(p)}
                                        className="w-full flex justify-between items-center text-sm text-left hover:bg-amber-100/50 rounded-lg px-2 py-1.5 transition-colors"
                                    >
                                        <span className="font-medium text-slate-600">{p.name}</span>
                                        <span className="font-bold text-amber-700">{p.count} 🪣</span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                        <button
                            onClick={() => setActiveTab('teams')}
                            className="text-xs text-amber-700 font-bold mt-3 w-full text-right hover:text-amber-900 transition-colors"
                        >
                            {t('dashboard.perf.view_teams')}
                        </button>
                    </>
                ) : (
                    <p className="text-sm text-amber-600/60">{t('dashboard.perf.on_track')} 🎉</p>
                )}
            </div>
        </div>
    );
};

export default React.memo(PerformanceFocus);
