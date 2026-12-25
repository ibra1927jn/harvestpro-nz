/** Pase de lista del team leader: su equipo, y las ausencias que pide */
import { useAuth } from '../../../context/AuthContext';
import { useAttendance } from '../../../hooks/useAttendance';
import Toast from '@/components/ui/Toast';
import { useTranslation } from '@/i18n';
import { useState, useMemo } from 'react';
import { useMyLeaveRequests } from '@/hooks/useLeave';
import { useRollCallActions } from '@/components/common/rollcall/useRollCallActions';
import { RollCallCard } from '@/components/common/rollcall/RollCallCard';
import { RollCallSummary } from '@/components/common/rollcall/RollCallSummary';
import RequestLeaveModal from './RequestLeaveModal';
import { MyLeaveRequests } from './MyLeaveRequests';
import { CouldNotLoad, SavedCopyNotice } from '@/components/common/LoadState';

const AttendanceView = () => {
    const { t } = useTranslation();
    const { appUser } = useAuth();
    const roll = useAttendance(appUser ?? undefined);
    const { loading, mergedList, status, attendanceKnown, refresh } = roll;
    const { toast, showToast, hideToast, onLeaveCount, cardProps } = useRollCallActions(appUser?.orchard_id ?? undefined, roll);
    const myLeave = useMyLeaveRequests(appUser?.id);
    const [leaveFor, setLeaveFor] = useState<{ id: string; name: string } | null>(null);
    const names = useMemo(() => new Map(mergedList.map(i => [i.id, i.name])), [mergedList]);

    return (
        <div className="bg-slate-50 min-h-screen pb-24">
            {toast && <Toast message={toast.message} type={toast.type} onClose={hideToast} />}
            {/* Header */}
            <div className="bg-white px-6 py-6 border-b border-slate-200 sticky top-0 z-20 shadow-sm">
                <RollCallSummary roll={roll} onLeaveCount={onLeaveCount} />
            </div>

            {/* List */}
            <div className="px-4 mt-6 space-y-3">
                {status === 'stale' && (attendanceKnown === false
                    ? <CouldNotLoad title={t('tl.attendance.unknown')} onRetry={refresh} />
                    : <SavedCopyNotice onRetry={refresh} />)}
                {mergedList.map(item => <RollCallCard key={item.id} {...cardProps(item)} onRequestLeave={setLeaveFor} />)}

                {status === 'failed' && <CouldNotLoad onRetry={refresh} />}
                {mergedList.length === 0 && !loading && status !== 'failed' && (
                    <div className="text-center py-12 text-slate-400">
                        <span aria-hidden="true" className="material-symbols-outlined text-4xl mb-2">group_off</span>
                        <p>{t('tl.attendance.empty')}</p>
                    </div>
                )}

                <MyLeaveRequests items={myLeave.items} names={names} failed={myLeave.failed} onRetry={myLeave.refetch} />
            </div>

            {leaveFor && appUser?.orchard_id && (
                <RequestLeaveModal
                    picker={{ id: leaveFor.id, name: leaveFor.name }}
                    orchardId={appUser.orchard_id}
                    requestedBy={appUser.id}
                    onClose={() => setLeaveFor(null)}
                    onDone={state => {
                        const name = leaveFor.name;
                        setLeaveFor(null);
                        showToast(t(state === 'queued' ? 'comms.leave_queued' : 'comms.leave_sent', { name }), state === 'queued' ? 'info' : 'success');
                        myLeave.refetch();
                    }}
                    onError={message => showToast(message, 'error')}
                />
            )}
        </div>
    );
};

export default AttendanceView;
