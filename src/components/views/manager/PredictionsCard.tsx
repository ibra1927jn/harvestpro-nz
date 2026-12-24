/**
 * PredictionsCard — Previsión a 7 días: cubetas, gente necesaria y tendencia de calidad.
 * Lo que no se puede leer o calcular se dice; no sale como 0 ni como «Estable».
 *
 * @module components/views/manager/PredictionsCard
 */
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from '@/i18n';
import { useAuth } from '@/context/AuthContext';
import { predictionsService, type PredictionDashboard } from '@/services/predictions.service';
import { Tab } from '@/types';
import { formatNZDate, formatNZNumber } from '@/utils/nzFormat';
import LoadFailedNotice from '@/components/ui/LoadFailedNotice';

interface PredictionsCardProps {
  setActiveTab: (tab: Tab) => void;
}

export default function PredictionsCard({ setActiveTab }: PredictionsCardProps) {
  const { t } = useTranslation();
  const { orchardId } = useAuth();
  const [dashboard, setDashboard] = useState<PredictionDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!orchardId) return;
    let cancelled = false;
    setLoading(true);
    predictionsService
      .getDashboard(orchardId)
      .then(d => { if (!cancelled) setDashboard(d); })
      .catch(() => { if (!cancelled) setDashboard(null); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [orchardId, attempt]);

  if (loading) {
    return (
      <div className="bg-white rounded-2xl p-5 border border-border-light shadow-sm animate-pulse">
        <div className="h-5 bg-slate-200 rounded w-40 mb-4" />
        <div className="grid grid-cols-2 gap-3">
          {[1, 2, 3, 4].map(i => (
            <div key={i} className="h-16 bg-slate-100 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  const trajectory = dashboard?.summary.quality_trajectory ?? null;
  const trajectoryLabel = trajectory ? t(`dashboard.predictions.${trajectory}`) : '—';
  const card = (body: ReactNode) => (
    <div className="bg-white rounded-2xl p-5 border border-border-light shadow-sm">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-base font-bold text-text-main flex items-center gap-2">
          <span aria-hidden="true" className="material-symbols-outlined text-indigo-500">analytics</span>
          {t('dashboard.predictions.title')}
        </h3>
        <button
          onClick={() => setActiveTab('analytics')}
          className="w-7 h-7 rounded-full bg-orange-100 hover:bg-orange-200 flex items-center justify-center transition-colors"
          aria-label={t('mgr.view_insights')}
        >
          <span aria-hidden="true" className="material-symbols-outlined text-orange-500 text-sm">arrow_forward</span>
        </button>
      </div>
      {body}
    </div>
  );

  if (!dashboard) return card(<LoadFailedNotice onRetry={() => setAttempt(n => n + 1)} />);

  const { summary, yield_predictions } = dashboard;
  if (yield_predictions.length === 0) return card(<p className="text-sm text-text-muted">{t('dashboard.predictions.not_enough')}</p>);

  return card(
    <>
      <div className="grid grid-cols-2 gap-3 mb-4">
        <div className="bg-indigo-50 rounded-xl p-3 text-center">
          <p className="text-2xl font-bold text-indigo-700">{formatNZNumber(summary.predicted_total_7d)}</p>
          <p className="text-xs text-indigo-500">{t('dashboard.predictions.buckets_7d')}</p>
        </div>
        <div className="bg-emerald-50 rounded-xl p-3 text-center">
          <p className="text-2xl font-bold text-emerald-700">{formatNZNumber(summary.avg_daily_yield)}</p>
          <p className="text-xs text-emerald-500">{t('dashboard.predictions.avg_day')}</p>
        </div>
        <div className="bg-blue-50 rounded-xl p-3 text-center">
          <p className="text-2xl font-bold text-blue-700">{summary.recommended_crew_size ?? '—'}</p>
          <p className="text-xs text-blue-500">{t('dashboard.predictions.crew_needed')}</p>
        </div>
        <div
          className={`${trajectory === 'improving' ? 'bg-emerald-50' : trajectory === 'declining' ? 'bg-red-50' : 'bg-slate-50'} rounded-xl p-3 text-center`}
        >
          <p className={`text-lg font-bold capitalize ${trajectory === 'improving' ? 'text-emerald-500' : trajectory === 'declining' ? 'text-red-500' : 'text-slate-500'}`}>
            {trajectoryLabel}
          </p>
          <p className="text-xs text-slate-500">{t('dashboard.predictions.quality')}</p>
        </div>
      </div>

      {/* Mini sparkline of daily predictions */}
      <div className="flex items-end gap-1 h-12">
        {yield_predictions.map((yp, i) => {
          const maxBuckets = Math.max(...yield_predictions.map(p => p.predicted_buckets), 1);
          const height = Math.max(4, (yp.predicted_buckets / maxBuckets) * 48);
          return (
            <div key={i} className="flex-1 flex flex-col items-center gap-0.5">
              <div
                className="w-full rounded-t bg-indigo-400"
                style={{ height: `${height}px`, opacity: yp.confidence }}
              />
              <span className="text-[9px] text-slate-400">
                {formatNZDate(yp.date, 'dayMonthNumeric')}
              </span>
            </div>
          );
        })}
      </div>
    </>
  );
}
