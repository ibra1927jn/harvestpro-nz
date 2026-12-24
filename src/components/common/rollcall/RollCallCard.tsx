/** Pase de lista: la tarjeta de una persona, con su turno de hoy y sus botones */
import React from 'react';
import type { LeaveOnDay } from '@/services/leave.service';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { useTranslation } from '@/i18n';
import { formatNZTime } from '@/utils/nzFormat';
import type { RollCallPerson } from './useRollCallActions';

interface RollCallCardProps {
    person: RollCallPerson;
    /** Ausencia aprobada de hoy */
    leave?: LeaveOnDay;
    /** No se ha podido leer quién ha fichado hoy: nadie es «no ha fichado» */
    unknown: boolean;
    /** Acaba de cambiar: sus botones descansan un momento */
    resting: boolean;
    busy: boolean;
    onCheckIn: (person: RollCallPerson) => void;
    onCheckOut: (person: RollCallPerson) => void;
    onBreak: (person: RollCallPerson) => void;
    onRequestLeave?: (person: RollCallPerson) => void;
    /** Lo que distingue a esta persona en la lista («De otro huerto») */
    tag?: string;
}

export const RollCallCard: React.FC<RollCallCardProps> = ({ person: item, leave, unknown, resting, busy, onCheckIn, onCheckOut, onBreak, onRequestLeave, tag }) => {
    const { t } = useTranslation();
    // Tocar el nombre abre el cajón de perfil (el mismo que el manager); el fichaje va en su botón
    const openPickerProfile = useHarvestStore(s => s.openPickerProfile);
    const shift = item.attendanceRecord;
    // Con permiso y sin turno hoy. Con turno manda lo que está pasando
    const isOff = !!leave && !shift;
    const checkIn = isOff && !leave.half_day ? (
        <button
            type="button"
            disabled={resting}
            aria-label={`${t('tl.attendance.came_anyway')}: ${item.name}`}
            onClick={() => onCheckIn(item)}
            className="disabled:opacity-40 min-h-[44px] px-2 text-xs font-bold text-amber-800 underline underline-offset-2"
        >
            {t('tl.attendance.came_anyway')}
        </button>
    ) : (
        <button
            disabled={resting}
            aria-label={t('tl.attendance.check_in_name', { name: item.name })}
            onClick={() => onCheckIn(item)}
            className="disabled:opacity-40 bg-green-700 text-white px-4 py-2 rounded-xl text-sm font-bold shadow-lg shadow-green-200 dark:shadow-none hover:bg-green-800 transition-all flex items-center gap-1"
        >
            <span aria-hidden="true" className="material-symbols-outlined text-lg">login</span>
            {t('tl.attendance.check_in')}
        </button>
    );

    return (
        <div
            data-testid={`roll-${item.id}`}
            className={`p-4 rounded-xl border flex flex-wrap gap-3 items-center justify-between transition-all ${item.isPresent
                ? 'bg-white border-green-200 shadow-sm'
                : isOff ? 'bg-amber-50 border-amber-200'
                : 'bg-slate-100 border-slate-200'
                }`}
        >
            <button
                type="button"
                onClick={() => openPickerProfile(item.id)}
                aria-label={t('tl.picker.open_profile', { name: item.name })}
                className="flex flex-1 basis-40 items-center gap-4 min-w-0 text-left rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
                <div className={`size-12 shrink-0 rounded-full flex items-center justify-center text-sm font-bold border ${item.isPresent ? 'bg-green-100 text-green-700 border-green-200' : 'bg-slate-200 text-slate-600 border-slate-300'
                    }`}>
                    {item.avatar || (item.name ? item.name.substring(0, 2).toUpperCase() : '??')}
                </div>
                <span className="block min-w-0">
                    <span className={`block font-bold text-base ${item.isPresent ? 'text-slate-900' : 'text-slate-700'}`}>
                        {item.name}
                    </span>
                    {tag && <span className="block text-xs font-bold text-amber-700">{tag}</span>}
                    {leave && (
                        <span className="block text-xs font-bold text-amber-700" data-testid={`on-leave-${item.id}`}>
                            {leave.half_day ? t('comms.on_leave_type', { type: t('hr.agenda.half_day') }) : t('comms.on_leave')}
                        </span>
                    )}
                    <span className="block text-xs font-semibold text-slate-600">
                        {shift?.check_in
                            ? t('tl.attendance.in_at', { time: formatNZTime(shift.check_in) })
                            : !unknown && t('tl.attendance.not_checked_in')
                        }
                        {shift?.check_out && ` · ${t('tl.attendance.out_at', { time: formatNZTime(shift.check_out) })}`}
                    </span>
                    {item.onBreak && shift?.break_start && (
                        <span className="block text-xs font-bold text-blue-700" data-testid={`on-break-${item.id}`}>
                            {t('tl.attendance.on_break', { time: formatNZTime(shift.break_start) })}
                        </span>
                    )}
                    {item.isPresent && !item.onBreak && shift?.break_end && (
                        <span className="block text-xs font-semibold text-slate-500">
                            {t('tl.attendance.break_done', { minutes: shift.break_minutes ?? 0 })}
                        </span>
                    )}
                    {item.pending && (
                        <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-bold text-blue-700" data-testid={`pending-${item.id}`}>
                            <span aria-hidden="true" className="material-symbols-outlined text-sm">cloud_upload</span>
                            {t('tl.attendance.pending')}
                        </span>
                    )}
                    {item.breakMissing && (
                        <span className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-amber-700" title={t('tl.attendance.break_missing_hint')}>
                            <span aria-hidden="true" className="material-symbols-outlined text-sm">warning</span>
                            {t('tl.attendance.break_missing')}
                            <span className="sr-only">. {t('tl.attendance.break_missing_hint')}</span>
                        </span>
                    )}
                </span>
            </button>

            {/* Action Button */}
            <div className="flex items-center gap-2">
                {!item.left && onRequestLeave && <button
                    type="button"
                    onClick={() => onRequestLeave(item)}
                    aria-label={t('comms.leave_request_for', { name: item.name })}
                    title={t('comms.leave_request_for', { name: item.name })}
                    className="size-9 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-blue-600 hover:border-blue-200 flex items-center justify-center"
                >
                    <span aria-hidden="true" className="material-symbols-outlined text-lg">event_busy</span>
                </button>}
                {busy ? (
                    <span aria-hidden="true" className="material-symbols-outlined animate-spin text-slate-400">progress_activity</span>
                ) : item.isPresent ? (
                    <>
                    {shift?.id && (item.onBreak || !shift.break_start) && (
                        <button
                            type="button"
                            disabled={resting}
                            aria-label={t(item.onBreak ? 'tl.attendance.break_end_name' : 'tl.attendance.break_start_name', { name: item.name })}
                            onClick={() => onBreak(item)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors disabled:opacity-40 ${item.onBreak ? 'bg-blue-600 text-white border-blue-600 hover:bg-blue-700' : 'bg-blue-50 text-blue-700 border-blue-100 hover:bg-blue-100'}`}
                        >
                            {t(item.onBreak ? 'tl.attendance.break_end' : 'tl.attendance.break_start')}
                        </button>
                    )}
                    <button
                        aria-label={t('tl.attendance.check_out_name', { name: item.name })}
                        disabled={resting}
                        onClick={() => onCheckOut(item)}
                        className="disabled:opacity-40 bg-red-50 text-red-600 px-3 py-1.5 rounded-lg text-xs font-bold border border-red-100 hover:bg-red-100 transition-colors"
                    >
                        {t('tl.attendance.check_out')}
                    </button>
                    </>
                ) : item.left ? null : checkIn}
            </div>
        </div>
    );
};
