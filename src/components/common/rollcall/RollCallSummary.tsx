/** Pase de lista: el día, los tres recuentos, lo que espera señal y el reloj del móvil */
import React from 'react';
import { useTranslation } from '@/i18n';
import { formatNZDate } from '@/utils/nzFormat';
import type { RollCall } from './useRollCallActions';

export const RollCallSummary: React.FC<{ roll: RollCall; onLeaveCount: number }> = ({ roll, onLeaveCount }) => {
    const { t, locale } = useTranslation();
    const { loading, stats, queuedCount, clockSkewMinutes, attendanceKnown } = roll;
    // Sin haber leído los fichajes de hoy nadie está «ausente»: ni ceros ni «no ha fichado»
    const count = (n: number) => (attendanceKnown === false ? '—' : n);
    return (
        <>
            <div className="flex justify-between items-center mb-4">
                <div>
                    <h1 className="text-2xl font-black text-slate-900 tracking-tight">{t('tl.attendance.title')}</h1>
                    <p className="text-slate-500 text-sm font-medium">
                        {formatNZDate(new Date(), 'weekday', locale)}
                    </p>
                </div>
                {loading && <span aria-hidden="true" className="material-symbols-outlined animate-spin text-primary">sync</span>}
            </div>

            {/* Stats Cards */}
            <div className="grid grid-cols-3 gap-3">
                <div className="bg-green-50 p-3 rounded-2xl border border-green-100 flex flex-col items-center">
                    <span className="text-2xl font-black text-green-600">{count(stats.present)}</span>
                    <span className="text-xs font-bold text-green-700 uppercase">{t('tl.attendance.present')}</span>
                </div>
                <div className="bg-slate-100 p-3 rounded-2xl border border-slate-200 flex flex-col items-center">
                    <span className="text-2xl font-black text-slate-500">{count(stats.absent - onLeaveCount)}</span>
                    <span className="text-xs font-bold text-slate-500 uppercase">{t('tl.attendance.absent')}</span>
                </div>
                <div className="bg-amber-50 p-3 rounded-2xl border border-amber-100 flex flex-col items-center" data-testid="on-leave-count">
                    <span className="text-2xl font-black text-amber-600">{count(onLeaveCount)}</span>
                    <span className="text-xs font-bold text-amber-700 uppercase text-center">{t('comms.on_leave')}</span>
                </div>
            </div>
            {queuedCount > 0 && (
                <p data-testid="rollcall-queued" className="mt-3 flex items-center gap-1.5 text-xs font-bold text-blue-700 bg-blue-50 border border-blue-100 rounded-lg px-3 py-2">
                    <span aria-hidden="true" className="material-symbols-outlined text-sm">cloud_upload</span>
                    {t('tl.attendance.queued_count', { n: queuedCount })}
                </p>
            )}
            {clockSkewMinutes !== 0 && (
                <p role="alert" data-testid="clock-skew" className="mt-3 flex items-start gap-1.5 text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                    <span aria-hidden="true" className="material-symbols-outlined text-sm">schedule</span>
                    {/* clockSkew = servidor − móvil: positivo, el móvil va atrasado */}
                    {t(clockSkewMinutes > 0 ? 'tl.attendance.clock_behind' : 'tl.attendance.clock_ahead', { n: Math.abs(clockSkewMinutes) })}
                </p>
            )}
        </>
    );
};
