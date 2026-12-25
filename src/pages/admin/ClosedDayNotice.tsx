/**
 * ClosedDayNotice — el día elegido está cerrado: reabrirlo con un motivo (solo un admin
 * puede; la BD lo comprueba) y, reabierto, recordar que hay que volver a cerrarlo.
 * De un día que nadie cerró no dice nada.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { dayClosureRepository, type DayClosureRow } from '@/repositories/day-closure.repository';
import { DayClosureButton } from '@/components/views/manager/DayClosureButton';
import { CouldNotLoad } from '@/components/common/LoadState';
import { useTranslation } from '@/i18n';
import { serverErrorText } from '@/i18n/serverErrorText';
import { logger } from '@/utils/logger';

const REASON_MIN = 5;

/** Con `key` de huerto y día: el estado de un día nunca se enseña bajo otro */
const ClosedDayNotice: React.FC<{ orchardId: string; date: string }> = ({ orchardId, date }) => {
    const { t } = useTranslation();
    const [status, setStatus] = useState<DayClosureRow['status'] | 'none' | 'failed'>('none');
    const [asking, setAsking] = useState(false);
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(async () => {
        try {
            setStatus((await dayClosureRepository.getForDate(orchardId, date))?.status ?? 'none');
        } catch (e) {
            logger.warn('[ClosedDay] Could not read the closure:', e);
            setStatus('failed');
        }
    }, [orchardId, date]);
    useEffect(() => { void load(); }, [load]);

    const reopen = async () => {
        setBusy(true);
        setError(null);
        try {
            await dayClosureRepository.reopen(orchardId, date, reason.trim());
            setAsking(false);
            setReason('');
            setStatus('open');
        } catch (e) {
            const weekClosed = /PAY_WEEK_CLOSED/.test((e as { message?: string })?.message ?? '');
            setError(weekClosed ? t('day.week_closed') : serverErrorText(t, e));
        } finally {
            setBusy(false);
        }
    };

    if (status === 'none') return null;
    if (status === 'failed') return <CouldNotLoad onRetry={load} />;

    if (status === 'open') {
        return (
            <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
                <p role="status" className="text-sm font-medium text-amber-900">{t('day.reopened')}</p>
                <DayClosureButton other={{ orchardId, date, onClosed: () => setStatus('closed') }} />
            </div>
        );
    }

    return (
        <div data-testid="closed-day" className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="flex items-center gap-2 text-sm font-bold text-emerald-900">
                    <span aria-hidden="true" className="material-symbols-outlined text-[20px]">lock</span>
                    {t('close.already_closed')}
                </p>
                {!asking && (
                    <button type="button" onClick={() => setAsking(true)} className="min-h-[44px] rounded-lg border border-emerald-300 px-3 text-sm font-bold text-emerald-800 hover:bg-emerald-100">
                        {t('day.reopen')}
                    </button>
                )}
            </div>
            <p className="text-sm text-emerald-900">{t('day.closed_notice')}</p>
            {asking && (
                <div className="space-y-2">
                    <input
                        value={reason}
                        onChange={e => setReason(e.target.value)}
                        maxLength={500}
                        placeholder={t('pay.close.reason_placeholder')}
                        aria-label={t('pay.close.reason_placeholder')}
                        className="w-full min-h-[44px] rounded-lg border border-emerald-300 bg-white px-3 text-sm text-slate-800"
                    />
                    <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => { setAsking(false); setError(null); }} disabled={busy} className="min-h-[44px] rounded-lg border border-border-light bg-white px-3 text-sm font-bold text-text-sub">
                            {t('common.cancel')}
                        </button>
                        <button type="button" onClick={() => void reopen()} disabled={busy || reason.trim().length < REASON_MIN} className="min-h-[44px] rounded-lg bg-amber-600 px-3 text-sm font-bold text-white disabled:opacity-40">
                            {busy ? '…' : t('pay.close.confirm_reopen')}
                        </button>
                    </div>
                </div>
            )}
            {error && <p role="alert" className="text-sm font-medium text-red-800">{error}</p>}
        </div>
    );
};

export default ClosedDayNotice;
