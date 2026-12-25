/**
 * AdminTimesheetsTab — las horas de cualquier huerto y día para el admin: la misma hoja
 * que usa el manager, más lo que solo puede un admin (reabrir un día cerrado y quitar un
 * turno que no existió). Los avisos de la app mandaban aquí y no había pantalla.
 */
import React, { useState } from 'react';
import TimesheetEditor from '@/components/views/manager/TimesheetEditor';
import type { AttendanceRow } from '@/components/views/manager/timesheet-utils';
import ComponentErrorBoundary from '@/components/ui/ComponentErrorBoundary';
import EmptyState from '@/components/ui/EmptyState';
import Toast from '@/components/ui/Toast';
import { useToast } from '@/hooks/useToast';
import { useTranslation } from '@/i18n';
import ClosedDayNotice from './ClosedDayNotice';
import RemoveShiftModal from './RemoveShiftModal';

interface AdminTimesheetsTabProps {
    orchards: { id: string; name: string }[];
}

const AdminTimesheetsTab: React.FC<AdminTimesheetsTabProps> = ({ orchards }) => {
    const { t } = useTranslation();
    const [orchardId, setOrchardId] = useState<string | null>(null);
    const [removing, setRemoving] = useState<{ record: AttendanceRow; done: () => void } | null>(null);
    const { toast, showToast, hideToast } = useToast();
    const current = orchards.find(o => o.id === orchardId) ?? orchards[0];

    if (!current) return <EmptyState icon="apartment" title={t('admin.no_orchards')} compact />;
    return (
        <ComponentErrorBoundary componentName="Timesheets">
            <div className="space-y-4">
                {toast && <Toast message={toast.message} type={toast.type} onClose={hideToast} />}
                <label className="flex items-center gap-2 text-sm text-text-primary">
                    {t('admin.structure_pick')}
                    <select
                        value={current.id}
                        onChange={e => setOrchardId(e.target.value)}
                        className="min-w-0 flex-1 sm:flex-none px-3 py-1.5 rounded-lg border border-border-light bg-white dark:bg-slate-800 text-sm"
                    >
                        {orchards.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
                    </select>
                </label>
                <TimesheetEditor
                    orchardId={current.id}
                    dayNotice={date => <ClosedDayNotice key={`${current.id}|${date}`} orchardId={current.id} date={date} />}
                    rowAction={{ label: t('tse.remove'), run: (record, done) => setRemoving({ record, done }) }}
                />
                {removing && (
                    <RemoveShiftModal
                        record={removing.record}
                        onClose={() => setRemoving(null)}
                        onRemoved={() => {
                            showToast(t('tse.remove.done', { name: removing.record.picker?.name ?? '' }), 'success');
                            removing.done();
                            setRemoving(null);
                        }}
                    />
                )}
            </div>
        </ComponentErrorBoundary>
    );
};

export default AdminTimesheetsTab;
