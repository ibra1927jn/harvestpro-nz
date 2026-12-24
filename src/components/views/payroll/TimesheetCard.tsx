/**
 * Un turno por revisar en Nómina → hojas de horas: quién, qué día, dónde, de qué hora
 * a qué hora, y Aprobar / Rechazar. Abierto o de más de 14 h sin corregir no se
 * aprueba: dice quién lo corrige y en qué pestaña.
 */
import React, { useState } from 'react';
import type { WeekTimesheet } from '@/services/payroll.service';
import { useTranslation } from '@/i18n';
import { formatNZDate } from '@/utils/nzFormat';
import { canApprove, correctionTabs, nzClock } from './payrollTabsLogic';

interface TimesheetCardProps {
    ts: WeekTimesheet;
    /** Nombre del huerto; sin él no se dice */
    orchard?: string;
    badge?: React.ReactNode;
    onApprove: () => Promise<void>;
    /** Dice si se rechazó. Una ya rechazada no lo tiene: se aprueba, o la corrigen */
    onReject?: (reason: string) => Promise<boolean>;
}

export const TimesheetCard: React.FC<TimesheetCardProps> = ({ ts, orchard, badge, onApprove, onReject }) => {
    const { t, locale } = useTranslation();
    const [reason, setReason] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    /** Un doble toque no manda dos decisiones (la segunda volvía como «alguien la cambió») */
    const once = async (action: () => Promise<unknown>) => {
        if (busy) return;
        setBusy(true);
        try { await action(); } finally { setBusy(false); }
    };
    const approvable = canApprove(ts);
    const why = !ts.check_out ? (ts.long_shift ? 'pay.ts.long_open_shift' : 'pay.ts.open_shift_no_approve')
        : ts.long_shift ? 'pay.ts.long_shift_no_approve' : null;

    return (
        <div data-testid={`ts-row-${ts.id}`} className={`rounded-2xl p-4 border ${ts.is_rejected ? 'border-red-100 bg-red-50/40' : 'border-slate-100 bg-white/60'}`}>
            <div className="flex items-start justify-between gap-2 mb-1">
                <h4 className="min-w-0 font-bold text-slate-800 text-sm tracking-tight break-words">{ts.picker_name}{badge}</h4>
                <p className="shrink-0 text-sm font-black text-slate-700">
                    {ts.hours_worked.toFixed(1)} <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">{t('pay.ts.hrs')}</span>
                </p>
            </div>
            <p className="mb-3 text-xs font-semibold text-slate-600">
                {[formatNZDate(ts.date, 'weekdayShort', locale), orchard, `${nzClock(ts.check_in, '—')} → ${nzClock(ts.check_out, t('common.active'))}`].filter(Boolean).join(' · ')}
            </p>
            {ts.is_rejected && ts.rejection_reason && <p className="mb-3 text-xs text-slate-700">{ts.rejection_reason}</p>}
            {why && (
                <p id={`no-approve-${ts.id}`} data-testid={ts.long_shift ? 'ts-long-shift' : undefined} className={`mb-3 text-xs font-medium ${ts.long_shift ? 'text-red-700' : 'text-amber-700'}`}>
                    {t(why, correctionTabs(t))}
                </p>
            )}
            {ts.break_unfinished && (
                <p data-testid="ts-break-unfinished" className="mb-3 text-xs font-medium text-amber-700">
                    {t('pay.ts.break_unfinished', { n: ts.break_minutes ?? 30, ...correctionTabs(t) })}
                </p>
            )}
            {reason !== null && onReject ? (
                <RejectReasonForm
                    id={ts.id}
                    reason={reason}
                    onChange={setReason}
                    onCancel={() => setReason(null)}
                    onConfirm={() => once(async () => { if (await onReject(reason.trim())) setReason(null); })}
                />
            ) : (
                <div className="flex gap-2">
                    <button
                        type="button"
                        onClick={() => once(onApprove)}
                        disabled={!approvable || busy}
                        aria-describedby={why ? `no-approve-${ts.id}` : undefined}
                        className="flex-1 min-h-11 rounded-xl bg-emerald-50 text-emerald-700 text-xs uppercase tracking-widest font-bold hover:bg-emerald-100 transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        <span aria-hidden="true" className="material-symbols-outlined text-[16px]">check</span>{t('pay.ts.approve')}
                    </button>
                    {onReject && (
                        <button type="button" onClick={() => setReason('')} className="flex-1 min-h-11 rounded-xl bg-red-50 text-red-600 text-xs uppercase tracking-widest font-bold hover:bg-red-100 transition-colors flex items-center justify-center gap-1.5">
                            <span aria-hidden="true" className="material-symbols-outlined text-[16px]">close</span>{t('pay.ts.reject')}
                        </button>
                    )}
                </div>
            )}
        </div>
    );
};

/** Motivo del rechazo (obligatorio, 3–200 caracteres): vuelve a quien corrige la hoja */
const REJECT_REASON_MIN = 3;
const REJECT_REASON_MAX = 200;

const RejectReasonForm: React.FC<{
    id: string;
    reason: string;
    onChange: (reason: string) => void;
    onCancel: () => void;
    onConfirm: () => void;
}> = ({ id, reason, onChange, onCancel, onConfirm }) => {
    const { t } = useTranslation();
    const length = reason.trim().length;
    const valid = length >= REJECT_REASON_MIN && length <= REJECT_REASON_MAX;
    return (
        <div className="space-y-2">
            <label htmlFor={`reject-reason-${id}`} className="block text-[11px] font-bold text-slate-600">
                {t('pay.ts.reject_reason_label')}
            </label>
            <textarea
                id={`reject-reason-${id}`}
                value={reason}
                onChange={e => onChange(e.target.value)}
                maxLength={REJECT_REASON_MAX}
                rows={2}
                autoFocus
                placeholder={t('pay.ts.reject_reason_placeholder')}
                aria-describedby={`reject-reason-hint-${id}`}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-red-200"
            />
            <p id={`reject-reason-hint-${id}`} className={`text-[11px] ${valid || length === 0 ? 'text-slate-500' : 'text-red-600'}`}>
                {t('pay.ts.reject_reason_hint', { n: length, max: REJECT_REASON_MAX })}
            </p>
            <div className="flex gap-2">
                <button type="button" onClick={onCancel} className="flex-1 min-h-11 rounded-xl bg-slate-100 text-slate-600 text-xs uppercase tracking-widest font-bold hover:bg-slate-200 transition-colors">
                    {t('common.cancel')}
                </button>
                <button
                    type="button"
                    onClick={onConfirm}
                    disabled={!valid}
                    className="flex-1 min-h-11 rounded-xl bg-red-600 text-white text-xs uppercase tracking-widest font-bold hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                    {t('pay.ts.reject_confirm')}
                </button>
            </div>
        </div>
    );
};
