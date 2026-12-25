/**
 * Aviso al manager: cubetas que el servidor no aceptó (no cuentan para la paga)
 * o que aceptó con la hora dudosa, de cualquier móvil del huerto. Antes solo
 * las veía el runner en su propio móvil.
 */
import React, { useEffect, useState } from 'react';
import { rejectedScansRepository, type RejectedScanRow } from '@/repositories/rejected-scans.repository';
import { logger } from '@/utils/logger';
import { useTranslation, type Locale, type TFunction } from '@/i18n';
import { formatNZDate, formatNZTime } from '@/utils/nzFormat';
import { syncFailureReason } from './syncTypeLabel';

/** Lo que el manager lee distinto de quien escaneó, y las que cuentan con la hora dudosa (solo las ve él) */
const REASONS: [RegExp, string][] = [
    [/UNKNOWN_BADGE|Unknown badge ID/, 'rejected.unknown_badge'],
    [/SCAN_(TIME_)?IN_FUTURE|INVALID_SCAN_TIME/, 'rejected.phone_clock'],
    [/^PHONE_CLOCK_AHEAD\D+(\d+) min/, 'rejected.clock_corrected'],
    [/^PHONE_CLOCK_OFF\D+(\d+) min/, 'rejected.clock_off'],
    [/^OLD_SCAN\D+(\d+) days/, 'rejected.old_scan'],
    [/row-level security policy for/, 'rejected.not_allowed'],
];

const reasonText = (t: TFunction, reason: string): string => {
    const hit = REASONS.find(([re]) => re.test(reason));
    return hit ? t(hit[1], { n: hit[0].exec(reason)?.[1] ?? '' }) : syncFailureReason(t, reason, 'SCAN');
};

const nzDateTime = (iso: string | null, locale: Locale) =>
    iso ? `${formatNZDate(iso, 'dayMonth', locale)}, ${formatNZTime(iso)}` : '—';

export const RejectedScansAlert: React.FC<{ orchardId: string; days?: number }> = ({ orchardId, days = 7 }) => {
    const { t, locale } = useTranslation();
    const [rows, setRows] = useState<RejectedScanRow[]>([]);
    const [open, setOpen] = useState(false);

    useEffect(() => {
        let cancelled = false;
        rejectedScansRepository
            .listRecent(orchardId, days)
            .then(r => { if (!cancelled) setRows(r); })
            .catch(err => logger.warn('[RejectedScans] load failed', err));
        return () => { cancelled = true; };
    }, [orchardId, days]);

    if (rows.length === 0) return null;
    const rejected = rows.filter(r => r.kind === 'rejected').length;
    const flagged = rows.length - rejected;
    const parts = [
        rejected > 0 ? t(rejected === 1 ? 'rejected.summary_one' : 'rejected.summary_other', { n: rejected }) : '',
        flagged > 0 ? t('rejected.flagged_n', { n: flagged }) : '',
    ].filter(Boolean);

    return (
        <div role="alert" data-testid="rejected-scans-alert" className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
            <button type="button" onClick={() => setOpen(o => !o)} className="w-full flex items-center justify-between gap-3 text-left">
                <span className="text-sm font-bold flex items-center gap-2">
                    <span aria-hidden="true" className="material-symbols-outlined text-[20px]">report</span>
                    {parts.join(' · ')} — {t('rejected.last_days', { n: days })}
                </span>
                <span aria-hidden="true" className="material-symbols-outlined text-[18px]">{open ? 'expand_less' : 'expand_more'}</span>
            </button>
            {open && (
                <ul className="mt-2 text-sm list-disc pl-5 space-y-0.5">
                    {rows.map(r => (
                        <li key={r.id}>
                            {r.kind === 'rejected' ? t('rejected.kind_rejected') : t('rejected.kind_check')}: {r.pickerName ?? r.pickerCode} — {t('rejected.scanned_at', { time: nzDateTime(r.scannedAt, locale) })}
                            {r.reportedBy ? ` ${t('rejected.by', { name: r.reportedBy })}` : ''} — {reasonText(t, r.reason)}
                        </li>
                    ))}
                </ul>
            )}
            {open && rejected > 0 && <p className="mt-2 text-sm">{t('rejected.to_payroll')}</p>}
        </div>
    );
};

export default RejectedScansAlert;
