/**
 * RemoveShiftModal — quitar el turno de quien no vino (se tocó otro nombre). Nunca se
 * borra: queda fuera de la paga con su motivo en la auditoría. Si esa persona tiene
 * cubetas ese día, el servidor no lo quita hasta que se confirma otra vez.
 */
import React, { useState } from 'react';
import ModalOverlay from '@/components/ui/ModalOverlay';
import { attendanceService } from '@/services/attendance.service';
import { formatTime, reasonProblem, type AttendanceRow } from '@/components/views/manager/timesheet-utils';
import { useTranslation } from '@/i18n';
import { serverErrorText } from '@/i18n/serverErrorText';
import { formatNZDate } from '@/utils/nzFormat';

interface RemoveShiftModalProps {
    record: AttendanceRow;
    onClose: () => void;
    onRemoved: () => void;
}

const RemoveShiftModal: React.FC<RemoveShiftModalProps> = ({ record, onClose, onRemoved }) => {
    const { t, locale } = useTranslation();
    const [reason, setReason] = useState('');
    const [buckets, setBuckets] = useState(0);
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    const remove = async () => {
        const problem = reasonProblem(reason);
        if (problem) { setError(t(problem)); return; }
        setError(null);
        setSaving(true);
        try {
            const result = await attendanceService.removeShift(record.id, reason.trim(), { seenAt: record.updated_at, withBuckets: buckets > 0 });
            if (!result.removed && result.buckets > 0) {
                setBuckets(result.buckets);
                setSaving(false);
                return;
            }
            onRemoved();
        } catch (err) {
            setError(serverErrorText(t, err));
            setSaving(false);
        }
    };

    return (
        <ModalOverlay onClose={onClose} isStatic={saving} ariaLabel={t('tse.remove')}>
            <div className="p-4 space-y-3">
                <h3 className="text-lg font-bold text-text-main">{record.picker?.name || t('common.unknown')}</h3>
                <p className="text-sm font-semibold text-text-sub">
                    {formatNZDate(record.date, 'medium', locale)} · <span className="font-mono">{formatTime(record.check_in)} – {formatTime(record.check_out)}</span>
                </p>
                <p className="text-sm text-text-sub">{t('tse.remove.body')}</p>
                <input
                    value={reason}
                    onChange={e => setReason(e.target.value)}
                    maxLength={500}
                    placeholder={t('tse.reason_placeholder')}
                    aria-label={t('tse.reason_placeholder')}
                    className="w-full min-h-[44px] rounded-lg border border-border-light bg-white px-3 text-sm outline-none focus:ring-2 focus:ring-amber-500"
                />
                {(error || buckets > 0) && (
                    <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
                        {error ?? t('tse.remove.buckets', { n: buckets, fix_tab: t('nav.buckets') })}
                    </p>
                )}
                <div className="flex gap-2">
                    <button type="button" onClick={onClose} disabled={saving} className="flex-1 min-h-[48px] rounded-xl border border-border-light bg-white px-2 text-sm font-bold text-text-sub">
                        {t('common.cancel')}
                    </button>
                    <button type="button" onClick={() => void remove()} disabled={saving} className="flex-1 min-h-[48px] rounded-xl bg-red-600 px-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50">
                        {t(buckets > 0 ? 'tse.remove.anyway' : 'tse.remove')}
                    </button>
                </div>
            </div>
        </ModalOverlay>
    );
};

export default RemoveShiftModal;
