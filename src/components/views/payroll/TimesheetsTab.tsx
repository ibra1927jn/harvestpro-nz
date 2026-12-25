/**
 * Pestaña de hojas de horas: aprobar o rechazar los turnos de la semana de pago elegida.
 * - Salen todos los que impiden cerrarla (misma regla que el cierre: review_issue), de
 *   cualquier día y huerto que se pueda leer, también rechazados, abiertos y de más de
 *   14 h; y quien tiene cubetas y ningún turno. «Todas aprobadas» es la semana entera.
 * - Abierto o de más de 14 h sin corregir no se aprueba: «Aprobar todas» lo salta y lo
 *   dice (el servidor también lo rechaza: SHIFT_OPEN, LONG_SHIFT).
 * - Rechazar pide el motivo (3–200 caracteres): vuelve a quien corrige.
 */
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { payrollService, type MissingShift, type PickerBreakdown, type WeekTimesheet } from '@/services/payroll.service';
import { missingShiftsOf, withPayrollHours } from '@/services/payroll/timesheetLogic';
import { loadOrchardNames } from '@/repositories/pay-rates.repository';
import { savedCopyAt } from '@/services/savedCopy';
import { logger } from '@/utils/logger';
import { addDaysYMD, todayNZST } from '@/utils/nzst';
import { formatNZDate } from '@/utils/nzFormat';
import { matchesSearch } from '@/utils/searchText';
import { canApprove, correctionTabs, nzClock } from './payrollTabsLogic';
import { TimesheetCard } from './TimesheetCard';
import { useTranslation } from '@/i18n';
import { useLeaveOnDay } from '@/hooks/useLeave';
import { useAttendanceLiveRefresh } from '@/hooks/useAttendanceLiveRefresh';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { isPayWeekClosing } from '@/utils/payWeekClosing';
import { useOrchardLoad } from '@/hooks/useOrchardLoad';
import Toast from '@/components/ui/Toast';
import { useToast } from '@/hooks/useToast';
import { NotReadYet, SavedCopyNotice, isUnread } from '@/components/common/LoadState';

/** Hojas a la vez en pantalla: una semana de 120 personas son más de 700 */
const PAGE_SIZE = 50;
const PANEL = 'bg-white/80 backdrop-blur-xl rounded-3xl p-4 sm:p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-white/60';
const FIELD = 'min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800';
const NO_PEOPLE: PickerBreakdown[] = [];

interface TimesheetsTabProps {
    week: { start: string; end: string };
    /** Huerto abierto (las ausencias de hoy son las suyas) */
    orchardId?: string;
    /** Manager: solo su huerto. Si no, los de toda la empresa, como el cierre */
    orchardOnly?: boolean;
    /** La nómina de esa semana: de ella salen las horas y quién no tiene turno */
    payroll: { status: string; pickers: PickerBreakdown[]; reload: () => unknown };
}

const byDayAndName = (a: { date: string; picker_name: string }, b: { date: string; picker_name: string }) =>
    a.date.localeCompare(b.date) || a.picker_name.localeCompare(b.picker_name);

export const TimesheetsTab: React.FC<TimesheetsTabProps> = ({ week, orchardId, orchardOnly = false, payroll }) => {
    const [rows, setRows] = useState<WeekTimesheet[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [loadFailed, setLoadFailed] = useState(false);
    const orchardLoad = useOrchardLoad('team');
    const { t, locale } = useTranslation();
    const { toast, showToast: show, hideToast } = useToast();
    const today = todayNZST();
    const weekIsLive = week.start <= today && today <= week.end;
    // Ausencias aprobadas de hoy: se marcan (el pago de la ausencia lo hace el programa de nóminas).
    // El tipo, solo a Nómina, RRHH y admin: al manager le basta con saber quién falta
    const withType = useHarvestStore(s => ['payroll_admin', 'hr_admin', 'admin'].includes(s.currentUser?.role ?? ''));
    const leaveToday = useLeaveOnDay(weekIsLive ? orchardId : undefined, { withType });
    const crew = useHarvestStore(s => s.crew);
    const leaveBadge = (ts: WeekTimesheet) => {
        const leave = ts.date === today ? leaveToday.get(ts.picker_id) : undefined;
        return leave ? (
            <span data-testid={`ts-on-leave-${ts.picker_id}`} className="ml-2 text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200">
                {leave.type ? t('comms.on_leave_type', { type: t(`leave.type.${leave.type}`) }) : t('comms.on_leave')}
            </span>
        ) : null;
    };
    const onLeaveNames = !weekIsLive ? [] : [...leaveToday.values()].map(l => ({
        id: l.picker_id,
        detail: [l.type && t(`leave.type.${l.type}`), l.half_day && t('hr.agenda.half_day')].filter(Boolean).join(' · '),
        name: (Array.isArray(crew) ? crew : []).find(p => p.id === l.picker_id)?.name || rows.find(ts => ts.picker_id === l.picker_id)?.picker_name || '—',
    }));

    const [orchards, setOrchards] = useState<Record<string, string>>({});
    useEffect(() => {
        loadOrchardNames().then(setOrchards).catch(() => setOrchards({}));
    }, []);
    const [search, setSearch] = useState('');
    const [day, setDay] = useState('');
    const [orchard, setOrchard] = useState('');
    const [limit, setLimit] = useState(PAGE_SIZE);
    const [showApproved, setShowApproved] = useState(false);

    const showToast = (message: string, type: 'success' | 'error' = 'success') => {
        show(message, type);
    };

    const ready = !orchardOnly || !!orchardId;
    // Solo cuenta la última petición: la de otra semana o huerto puede llegar tarde
    const request = useRef(0);
    /** soft: refresco en vivo, sin el indicador de carga (la lista sigue en pantalla) */
    const loadTimesheets = async (soft = false) => {
        const mine = ++request.current;
        if (!ready) { setIsLoading(false); return; }
        if (!soft) { setIsLoading(true); setRows([]); }
        try {
            const data = await payrollService.fetchWeekTimesheets(week, orchardOnly ? orchardId : undefined);
            if (mine !== request.current) return;
            setRows(data);
            setLoadFailed(!!savedCopyAt('daily_attendance'));
        } catch (err) {
            logger.warn('[Payroll] Timesheets could not be loaded:', err);
            if (mine === request.current) setLoadFailed(true);
        } finally {
            if (mine === request.current) setIsLoading(false);
        }
    };
    // No haber podido leer las hojas no es «todas aprobadas»
    // (sin huerto: o no se ha leído cuál es, o la empresa aún no tiene ninguno)
    const status = !ready ? (orchardLoad.status === 'stale' ? 'failed' : orchardLoad.status)
        : isLoading ? 'loading' : !loadFailed ? 'ok' : rows.length > 0 ? 'stale' : 'failed';
    const unread = isUnread(status);

    useEffect(() => {
        setDay('');
        setLimit(PAGE_SIZE);
        void loadTimesheets();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [week.start, orchardOnly, orchardOnly ? orchardId : null]);
    // En vivo: un fichaje nuevo o corregido (realtime de daily_attendance) o volver a la pestaña
    useAttendanceLiveRefresh(() => { void loadTimesheets(true); }, { enabled: ready });

    const payUnread = isUnread(payroll.status);
    const people = payUnread ? NO_PEOPLE : payroll.pickers;
    const timesheets = useMemo(() => withPayrollHours(rows, people).sort(byDayAndName), [rows, people]);
    const missing = useMemo(() => missingShiftsOf(people), [people]);

    const visible = (x: { date: string; orchard_id: string | null; picker_name: string }) =>
        (!day || x.date === day) && (!orchard || x.orchard_id === orchard) && matchesSearch(search, x.picker_name);
    const toReview = timesheets.filter(ts => ts.review_issue);
    // La semana entera, no lo filtrado; sin la nómina no se sabe si a alguien le falta el turno
    const weekApproved = toReview.length === 0 && missing.length === 0;
    const pending = toReview.filter(ts => !ts.is_rejected && visible(ts));
    const rejected = toReview.filter(ts => ts.is_rejected && visible(ts));
    const approved = timesheets.filter(ts => !ts.review_issue && visible(ts));
    const missingShown = missing.filter(visible);

    const days = Array.from({ length: 7 }, (_, i) => addDaysYMD(week.start, i));
    const countOn = (date: string) => [...toReview, ...missing].filter(x => x.date === date).length;
    const orchardIds = [...new Set([...timesheets, ...missing].flatMap(x => x.orchard_id ?? []))]
        .sort((a, b) => (orchards[a] ?? a).localeCompare(orchards[b] ?? b));

    /**
     * Las horas cambiaron después de cargar la lista (no se decide nada sobre ellas).
     * Se recarga para verlas: si no, volver a pulsar mandaba siempre la versión vieja.
     */
    const reloadIfChanged = (reason: string): boolean => {
        const changed = /modified[ _]since/i.test(reason);
        if (changed) void loadTimesheets(true);
        return changed;
    };

    /** Semana de pago cerrada o cerrándose, u horas cambiadas: mensaje propio (si no, el genérico) */
    const failureMessage = (err: unknown, fallbackKey: 'pay.ts.approve_failed' | 'pay.ts.reject_failed', name: string) => {
        if (isPayWeekClosing(err)) return t('pay.week_closing');
        if (err instanceof Error && reloadIfChanged(err.message)) return t('tse.changed_meanwhile');
        return err instanceof Error && err.message.includes('PAY_WEEK_CLOSED')
            ? t('pay.ts.week_closed', { name })
            : t(fallbackKey, { name });
    };

    const markApproved = (byId: Map<string, string | undefined>) => setRows(prev => prev.map(ts => byId.has(ts.id)
        ? { ...ts, is_verified: true, is_rejected: false, verified_by: 'current_user', review_issue: null, updated_at: byId.get(ts.id) ?? ts.updated_at }
        : ts));

    const handleApprove = async (ts: WeekTimesheet) => {
        const name = ts.picker_name;
        try {
            const res = await payrollService.approveTimesheet(ts.id, 'current_user', ts.updated_at);
            markApproved(new Map([[ts.id, res?.updated_at]]));
            showToast(t('pay.ts.approved_for', { name }));
        } catch (err) {
            logger.error('[Payroll] Failed to approve timesheet:', err);
            showToast(failureMessage(err, 'pay.ts.approve_failed', name), 'error');
        }
    };

    // Rechazar: en el servidor (approve-timesheet, decision 'reject'). Antes se
    // escribían columnas inexistentes con la sesión del usuario y siempre fallaba.
    const handleReject = async (ts: WeekTimesheet, reason: string): Promise<boolean> => {
        const name = ts.picker_name;
        try {
            const res = await payrollService.rejectTimesheet(ts.id, ts.updated_at, reason);
            setRows(prev => prev.map(r => r.id === ts.id
                ? { ...r, is_verified: false, is_rejected: true, verified_by: null, rejection_reason: reason, review_issue: r.review_issue === 'needs_correction' ? r.review_issue : 'rejected', updated_at: res?.updated_at ?? r.updated_at }
                : r));
            showToast(t('pay.ts.rejected_for', { name }), 'error');
            return true;
        } catch (err) {
            logger.error('[Payroll] Failed to reject timesheet:', err);
            showToast(failureMessage(err, 'pay.ts.reject_failed', name), 'error');
            return false;
        }
    };

    // «Aprobar todas»: las cerradas de lo que se ve (con el filtro puesto, solo esas);
    // una por una eran cientos de clics al día con una cuadrilla grande
    const completePending = pending.filter(canApprove);
    // Turnos abiertos y de más de 14 h sin corregir: no se aprueban todavía
    const openPending = pending.length - completePending.length;
    const [isApprovingAll, setIsApprovingAll] = useState(false);
    const handleApproveAll = async () => {
        if (completePending.length === 0 || isApprovingAll) return;
        const skippedNote = openPending > 0 ? `\n${t('pay.ts.approve_all_skipped', { count: openPending })}` : '';
        if (!window.confirm(t('pay.ts.approve_all_confirm', { count: completePending.length }) + skippedNote)) return;
        setIsApprovingAll(true);
        try {
            const { approved, failed } = await payrollService.approveTimesheets(
                completePending.map(ts => ({ id: ts.id, updated_at: ts.updated_at }))
            );
            markApproved(new Map(approved.map(a => [a.id, a.updated_at])));
            if (approved.length > 0) {
                const skipped = openPending > 0 ? ` · ${t('pay.ts.approve_all_skipped', { count: openPending })}` : '';
                showToast(t('pay.ts.approved_all', { count: approved.length }) + skipped);
            }
            if (failed.length > 0) {
                const why = failed.some(f => isPayWeekClosing(f.reason)) ? `. ${t('pay.week_closing')}`
                    : reloadIfChanged(failed.map(f => f.reason).join(' ')) ? `. ${t('tse.changed_meanwhile')}` : '';
                showToast(t('pay.ts.approve_all_failed', { count: failed.length }) + why, 'error');
            }
        } catch (err) {
            logger.error('[Payroll] Failed to approve all timesheets:', err);
            showToast(t('pay.ts.approve_all_failed', { count: completePending.length }), 'error');
        } finally {
            setIsApprovingAll(false);
        }
    };

    const orchardName = (id: string | null) => (id ? orchards[id] : undefined);
    const showMore = (total: number) => total > limit && (
        <button type="button" onClick={() => setLimit(n => n + PAGE_SIZE)} className="mt-3 w-full min-h-11 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-700">
            {t('hr.docs.show_more', { shown: limit, total })}
        </button>
    );

    return (
        <div className="space-y-4 relative">
            {toast && <Toast message={toast.message} type={toast.type} onClose={hideToast} />}

            {onLeaveNames.length > 0 && (
                <div data-testid="ts-on-leave-today" className="bg-amber-50/80 border border-amber-200/60 rounded-2xl px-5 py-3">
                    <p className="text-sm font-extrabold text-amber-900 flex items-center gap-2">
                        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">event_busy</span>
                        {t('comms.ts_on_leave_title', { n: onLeaveNames.length })}
                    </p>
                    <p className="text-xs text-amber-800 mt-1">
                        {onLeaveNames.map(p => p.detail ? `${p.name} (${p.detail})` : p.name).join(', ')}
                    </p>
                    <p className="text-[11px] text-amber-700/80 mt-1">{t('comms.ts_on_leave_hint')}</p>
                </div>
            )}

            {!unread && (timesheets.length > 0 || missing.length > 0) && (
                <div className="grid grid-cols-2 gap-2">
                    <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder={t('staff.search')} aria-label={t('staff.search')} className={`${FIELD} col-span-2`} />
                    <select value={day} onChange={e => setDay(e.target.value)} aria-label={t('pay.ts.day')} className={`${FIELD} ${orchardIds.length > 1 ? '' : 'col-span-2'}`}>
                        <option value="">{t('pay.ts.whole_week')}</option>
                        {days.map(d => <option key={d} value={d}>{`${formatNZDate(d, 'weekdayDay', locale)} (${countOn(d)})`}</option>)}
                    </select>
                    {orchardIds.length > 1 && (
                        <select value={orchard} onChange={e => setOrchard(e.target.value)} aria-label={t('pay.col.orchard')} className={FIELD}>
                            <option value="">{t('admin.all_orchards')}</option>
                            {orchardIds.map(id => <option key={id} value={id}>{orchards[id] ?? id.slice(0, 8)}</option>)}
                        </select>
                    )}
                </div>
            )}

            {missingShown.length > 0 && <MissingShifts items={missingShown} orchardName={orchardName} onRecheck={payroll.reload} />}

            <div className={PANEL}>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <h3 className="font-extrabold text-slate-800 text-lg tracking-tight">{t('pay.ts.pending_approval')}</h3>
                    {!unread && <span className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-orange-50 text-orange-600 border border-orange-100 uppercase tracking-widest">{t('pay.ts.pending_count', { n: pending.length })}</span>}
                    {completePending.length > 1 && (
                        <button
                            type="button"
                            onClick={handleApproveAll}
                            disabled={isApprovingAll}
                            className="w-full min-h-11 px-4 rounded-xl bg-emerald-600 text-white text-xs font-bold uppercase tracking-widest hover:bg-emerald-700 disabled:opacity-50 transition-colors sm:w-auto"
                        >
                            {t('pay.ts.approve_all', { count: completePending.length })}
                        </button>
                    )}
                    {completePending.length > 1 && openPending > 0 && (
                        <span className="text-xs font-bold text-slate-500">{t('pay.ts.approve_all_skipped', { count: openPending })}</span>
                    )}
                </div>
                {status === 'stale' && <SavedCopyNotice onRetry={() => loadTimesheets(true)} className="mb-3" />}
                {status === 'failed' ? (
                    <NotReadYet status={status} onRetry={ready ? () => loadTimesheets() : orchardLoad.retry} />
                ) : unread || (weekApproved && payroll.status === 'loading') ? (
                    <div className="text-center py-8 text-text-muted">
                        <div className="w-8 h-8 border-3 border-orange-200 border-t-orange-600 rounded-full animate-spin mx-auto mb-2" />
                        <p className="text-xs">{t('pay.ts.loading')}</p>
                    </div>
                ) : weekApproved && payUnread ? (
                    <NotReadYet status="failed" onRetry={payroll.reload} title={t('pay.err.calc')} />
                ) : weekApproved ? (
                    <div className="text-center py-8 text-text-muted">
                        <span aria-hidden="true" className="material-symbols-outlined text-4xl mb-2 block">task_alt</span>
                        <p className="font-medium">{t(timesheets.length > 0 ? 'pay.ts.all_approved' : 'pay.exp.empty')}</p>
                    </div>
                ) : pending.length === 0 ? (
                    (search || day || orchard) && <p className="text-center py-6 text-sm text-slate-500">{t('ui.no_results')}</p>
                ) : (
                    <>
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                            {pending.slice(0, limit).map(ts => (
                                <TimesheetCard key={ts.id} ts={ts} orchard={orchardName(ts.orchard_id)} badge={leaveBadge(ts)} onApprove={() => handleApprove(ts)} onReject={reason => handleReject(ts, reason)} />
                            ))}
                        </div>
                        {showMore(pending.length)}
                    </>
                )}
            </div>

            {rejected.length > 0 && (
                <div className={PANEL}>
                    <h3 className="font-extrabold text-slate-800 text-lg tracking-tight">{t('status.rejected')} <span className="text-slate-500 font-medium ml-1">({rejected.length})</span></h3>
                    <p className="mt-1 mb-4 text-xs text-slate-600">{t('pay.ts.rejected_hint', correctionTabs(t))}</p>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                        {rejected.slice(0, limit).map(ts => (
                            <TimesheetCard key={ts.id} ts={ts} orchard={orchardName(ts.orchard_id)} badge={leaveBadge(ts)} onApprove={() => handleApprove(ts)} />
                        ))}
                    </div>
                    {showMore(rejected.length)}
                </div>
            )}

            {approved.length > 0 && (
                <div className={PANEL}>
                    <h3>
                        <button type="button" aria-expanded={showApproved} onClick={() => setShowApproved(v => !v)} className="flex w-full min-h-11 items-center justify-between font-extrabold text-slate-800 text-lg tracking-tight">
                            <span>{t('status.approved')} <span className="text-slate-500 font-medium ml-1">({approved.length})</span></span>
                            <span aria-hidden="true" className="material-symbols-outlined text-slate-500">{showApproved ? 'expand_less' : 'expand_more'}</span>
                        </button>
                    </h3>
                    {showApproved && (
                        <>
                            <ul className="mt-3 divide-y divide-slate-100">
                                {approved.slice(0, limit).map(ts => (
                                    <li key={ts.id} className="flex items-start justify-between gap-2 py-2 text-xs text-slate-600">
                                        <span className="min-w-0">
                                            <b className="block text-sm text-slate-800 break-words">{ts.picker_name}{leaveBadge(ts)}</b>
                                            {[formatNZDate(ts.date, 'weekdayShort', locale), orchardName(ts.orchard_id), `${nzClock(ts.check_in, '—')} → ${nzClock(ts.check_out, t('common.active'))}`].filter(Boolean).join(' · ')}
                                        </span>
                                        <b className="shrink-0 text-slate-700">{ts.hours_worked.toFixed(1)} {t('pay.ts.hrs')}</b>
                                    </li>
                                ))}
                            </ul>
                            {showMore(approved.length)}
                        </>
                    )}
                </div>
            )}
        </div>
    );
};

/** Días con cubetas y ningún turno: aquí no se puede añadir; dice quién puede y dónde */
const MissingShifts: React.FC<{ items: MissingShift[]; orchardName: (id: string | null) => string | undefined; onRecheck: () => unknown }> = ({ items, orchardName, onRecheck }) => {
    const { t, locale } = useTranslation();
    return (
        <div data-testid="ts-no-shift" className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
            <p id="ts-no-shift-title" className="text-sm font-extrabold">{t(items.length === 1 ? 'pay.ts.no_shift_one' : 'pay.ts.no_shift_other', { n: items.length })}</p>
            <p className="mt-1 text-xs">{t('pay.ts.no_shift_who', { ...correctionTabs(t), button: t('tse.add_missing') })}</p>
            <ul tabIndex={0} aria-labelledby="ts-no-shift-title" className="mt-2 max-h-60 overflow-y-auto space-y-1 text-sm">
                {items.map(m => (
                    <li key={`${m.picker_id}|${m.date}`}>
                        <b>{m.picker_name}</b> · {[formatNZDate(m.date, 'weekdayShort', locale), orchardName(m.orchard_id)].filter(Boolean).join(' · ')}
                    </li>
                ))}
            </ul>
            <button type="button" onClick={() => void onRecheck()} className="mt-1 min-h-11 text-sm font-bold underline">{t('pay.ts.check_again')}</button>
        </div>
    );
};
