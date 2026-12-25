/**
 * Payroll Page — Payroll Admin Department
 *
 * Refactored architecture:
 *   Payroll.tsx              — Thin orchestrator (~60 lines)
 *   usePayroll.ts            — Data hook (loading, summaries)
 *   payroll/
 *     └── PayrollTabs.tsx    — SummaryCard, PayrollDashboard, TimesheetsTab, WageCalculatorTab, ExportTab
 *   payroll/ExportHistoryTab — (existing) Export history component
 */
import '@/i18n/office';
import React, { useState } from 'react';
import ResponsiveLayout from '@/components/common/ResponsiveLayout';
import type { NavItem } from '@/components/common/DesktopLayout';
import { usePayroll } from '@/hooks/usePayroll';
import { SummaryCard, PayrollDashboard, TimesheetsTab, WageCalculatorTab, ExportTab } from '@/components/views/payroll/PayrollTabs';
import ExportHistoryTab from '@/components/views/payroll/ExportHistoryTab';
import { PayWeekCloseBar } from '@/components/views/payroll/PayWeekCloseBar';
import { PayWeekChanges } from '@/components/views/payroll/PayWeekChanges';
import { correctionTabs } from '@/components/views/payroll/payrollTabsLogic';
import { LateBucketsNotice, MissingRulesNotice, WeekendHolidayNotice } from '@/components/views/payroll/WeekendHolidayNotice';
import LoadingSkeleton from '@/components/ui/LoadingSkeleton';
import ComponentErrorBoundary from '@/components/ui/ComponentErrorBoundary';
import { UnclosedShiftsAlert } from '@/components/common/UnclosedShiftsAlert';
import { formatNZNumber, formatNZD, formatNZDate } from '@/utils/nzFormat';
import { totalHourlyPay } from '@/services/payroll/hourlyPay';
import { useTranslation } from '@/i18n';
import { useMessaging } from '@/context/MessagingContext';
import { CHAT_NAV_ITEM, CHAT_TAB_ID, withChatBadge } from '@/config/navigation/chat.nav';
import ChatTabView from '@/components/common/messaging/ChatTabView';
import { CouldNotLoad, NotReadYet, SavedCopyNotice, isUnread } from '@/components/common/LoadState';

/** Pestañas solo de Nómina: la exportación es la paga entera de cada persona */
const EXPORT_TABS = new Set(['export', 'history']);

const PAYROLL_NAV: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', labelKey: 'nav.dashboard', icon: 'dashboard' },
    { id: 'timesheets', label: 'Timesheets', labelKey: 'nav.timesheets', icon: 'schedule' },
    { id: 'wages', label: 'Wage Calculator', labelKey: 'nav.wage_calculator', icon: 'calculate' },
    { id: 'export', label: 'Export', labelKey: 'nav.export', icon: 'download' },
    { id: 'history', label: 'History', labelKey: 'nav.history', icon: 'history' },
    CHAT_NAV_ITEM,
];

const Payroll: React.FC = () => {
    const { t, locale } = useTranslation();
    const [activeTab, setActiveTab] = useState('dashboard');
    const onFirstTab = activeTab === 'dashboard';
    const pay = usePayroll();

    // Sin la semana leída: ni 0 $, ni «no hay datos», ni «sin cerrar»
    const unread = isUnread(pay.status);
    const figure = (text: string) => (unread ? '—' : text);
    const notRead = <NotReadYet status={pay.status} onRetry={pay.reload} title={t('pay.err.calc')} />;
    const hourlyPay = totalHourlyPay(pay.pickers);

    const { unreadCount } = useMessaging();
    const navItems = withChatBadge(PAYROLL_NAV.filter(item => pay.canExport || !EXPORT_TABS.has(item.id)).map(item => ({
        ...item,
        badge: item.id === 'dashboard' && pay.compliance.workers_below_minimum > 0 ? pay.compliance.workers_below_minimum : undefined,
    })), unreadCount);

    if (pay.isLoading && !pay.hasLoadedOnce) {
        return (
            <div className="min-h-screen bg-background-light p-6">
                <div className="max-w-6xl mx-auto space-y-4">
                    <div className="grid grid-cols-2 lg:grid-cols-5 gap-3"><LoadingSkeleton type="metric" count={5} /></div>
                    <LoadingSkeleton type="table" count={8} />
                </div>
            </div>
        );
    }

    return (
        <ResponsiveLayout navItems={navItems} mobileTabs={navItems} activeTab={activeTab} onTabChange={setActiveTab} title={t('pay.page_title')} subtitle={t('pay.page_subtitle')} accentColor="orange" titleIcon="payments">
            {/* Chat: sin la cabecera de la semana de pago */}
            {activeTab === CHAT_TAB_ID ? <ChatTabView /> : (<>
            {/* Semana de pago: la nómina es semanal y se cierra el lunes siguiente */}
            <div className="flex items-center justify-between gap-3 mb-4" data-testid="pay-week-selector">
                <button type="button" onClick={() => pay.goToWeek(-1)} aria-label={t('pay.prev_week')} className="p-2 rounded-xl hover:bg-slate-100">
                    <span aria-hidden="true" className="material-symbols-outlined">chevron_left</span>
                </button>
                <div className="text-center">
                    <p className="text-sm font-extrabold text-slate-800">{t('pay.week_range', { start: formatNZDate(pay.week.start, 'dayMonth', locale), end: formatNZDate(pay.week.end, 'medium', locale) })}</p>
                    <p className="text-[11px] uppercase tracking-widest font-bold text-slate-400">{t('pay.closes_monday', { date: formatNZDate(pay.week.closesOn, 'dayMonth', locale) })}</p>
                </div>
                <button type="button" onClick={() => pay.goToWeek(1)} aria-label={t('pay.next_week')} className="p-2 rounded-xl hover:bg-slate-100">
                    <span aria-hidden="true" className="material-symbols-outlined">chevron_right</span>
                </button>
            </div>

            {pay.orchardOnly && (
                <p data-testid="payroll-orchard-scope" className="mb-4 rounded-2xl border border-sky-200 bg-sky-50 px-5 py-3 text-sm font-semibold text-sky-900">
                    {t('pay.orchard_scope')}
                </p>
            )}

            <div className={onFirstTab ? '' : 'hidden md:block'}>
                <WeekendHolidayNotice start={pay.week.start} end={pay.week.end} />
                <MissingRulesNotice end={pay.week.end} />
                {!unread && <LateBucketsNotice pickers={pay.pickers} />}
            </div>

            {pay.status === 'stale' && <SavedCopyNotice onRetry={pay.reload} className="mb-4" />}

            {!unread && <PayWeekCloseBar
                weekEnd={pay.week.end}
                closedInfo={pay.closedInfo}
                canManageWeek={pay.canManageWeek}
                weekFinished={pay.weekFinished}
                closing={pay.closing}
                closeResult={pay.closeResult}
                onClose={pay.closeWeek}
                onReopen={pay.reopenWeek}
            />}

            {/* Se vuelve a leer con cada cierre. El manager solo ve su huerto y esto es la paga entera */}
            {!pay.orchardOnly && pay.closedInfo && (
                <div className={onFirstTab ? '' : 'hidden md:block'}>
                    <PayWeekChanges key={`${pay.week.start} ${pay.closedInfo.closed_at}`} weekStart={pay.week.start} />
                </div>
            )}

            <div className="mb-4">
                <UnclosedShiftsAlert hint={t('pay.unclosed_hint', correctionTabs(t))} />
            </div>

            {pay.error && (
                <div role="alert" className="bg-red-50 border border-red-200 rounded-2xl px-5 py-3 mb-4 text-sm font-bold text-red-700">{pay.error}</div>
            )}

            {/* En el móvil los totales van solo en la primera pestaña: en las demás tapaban lo que se abre */}
            <div className={`${onFirstTab ? 'grid' : 'hidden md:grid'} grid-cols-2 ${hourlyPay > 0 ? 'lg:grid-cols-3' : 'lg:grid-cols-5'} gap-3 mb-6`}>
                <SummaryCard icon="inventory_2" iconColor="text-indigo-500" label={t('pay.total_buckets')} value={figure(formatNZNumber(pay.summary.total_buckets))} />
                <SummaryCard icon="schedule" iconColor="text-sky-500" label={t('pay.total_hours')} value={figure(`${formatNZNumber(pay.summary.total_hours, 1)}h`)} />
                <SummaryCard icon="payments" iconColor="text-emerald-500" label={t('pay.piece_rate')} value={figure(formatNZD(pay.summary.total_piece_rate_earnings, 0))} />
                <SummaryCard icon="shield" iconColor="text-amber-500" label={t('pay.top_up_required')} value={figure(formatNZD(pay.summary.total_top_up - hourlyPay, 0))} />
                {hourlyPay > 0 && <SummaryCard icon="badge" iconColor="text-sky-500" label={t('pay.hourly')} value={figure(formatNZD(hourlyPay, 0))} />}
                <SummaryCard icon="account_balance" iconColor="text-orange-600" label={t('pay.total_payroll')} value={figure(formatNZD(pay.summary.total_earnings, 0))} highlight />
            </div>

            {(pay.summary.total_alternative_holidays_owed ?? 0) > 0 && (
                <div
                    data-testid="payroll-alt-days-banner"
                    className={`${onFirstTab ? 'flex' : 'hidden md:flex'} bg-violet-50/80 backdrop-blur-md border border-violet-200/60 rounded-2xl px-5 py-3 items-center gap-3 mb-5`}
                >
                    <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-violet-600">event_available</span>
                    <p className="text-sm font-bold text-violet-900">
                        {t((pay.summary.total_alternative_holidays_owed ?? 0) === 1 ? 'pay.alt_days_one' : 'pay.alt_days_other', { n: pay.summary.total_alternative_holidays_owed ?? 0 })}
                        <span className="ml-2 text-[11px] font-semibold uppercase tracking-widest text-violet-600">
                            {/* i18n-ignore: nombre de la ley, no se traduce */}
                            Holidays Act s.60
                        </span>
                    </p>
                </div>
            )}

            {pay.compliance.workers_below_minimum > 0 && (
                <div className={`${onFirstTab ? 'flex' : 'hidden md:flex'} bg-amber-50/80 backdrop-blur-md border border-amber-200/60 rounded-2xl px-5 py-4 items-center gap-4 mb-5 shadow-[0_4px_20px_rgb(245,158,11,0.06)] relative overflow-hidden`}>
                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-200/50 to-transparent"></div>
                    <div className="size-10 rounded-xl bg-amber-100/80 flex items-center justify-center shrink-0 shadow-inner border border-amber-200/50">
                        <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-amber-600">shield</span>
                    </div>
                    <div className="flex-1">
                        <p className="text-sm font-extrabold text-amber-900 tracking-tight">
                            {t('pay.wage_shield_active')}
                        </p>
                        <p className="text-[11px] font-bold text-amber-600/80 uppercase tracking-widest mt-0.5">
                            {t('pay.shield_stats', { n: pay.compliance.workers_below_minimum, total: pay.compliance.workers_total, pct: pay.compliance.compliance_rate.toFixed(0) })}
                        </p>
                    </div>
                </div>
            )}

            <div key={activeTab} className="animate-fade-in">
                {activeTab === 'dashboard' && <ComponentErrorBoundary componentName="Payroll Dashboard">{unread ? notRead : <PayrollDashboard pickers={pay.pickers} settings={pay.settings} />}</ComponentErrorBoundary>}
                {activeTab === 'timesheets' && <ComponentErrorBoundary componentName="Timesheets"><TimesheetsTab week={pay.week} orchardId={pay.orchardId} orchardOnly={pay.orchardOnly} payroll={pay} /></ComponentErrorBoundary>}
                {activeTab === 'wages' && <ComponentErrorBoundary componentName="Wage Calculator">{unread ? notRead : <WageCalculatorTab settings={pay.settings} />}</ComponentErrorBoundary>}
                {/* El fichero es lo que se paga: con cifras sin refrescar no sale */}
                {activeTab === 'export' && pay.canExport && <ComponentErrorBoundary componentName="Export">{unread ? notRead : pay.status === 'stale' ? <CouldNotLoad onRetry={pay.reload} title={t('pay.err.calc')} /> : <ExportTab pickers={pay.pickers} week={pay.week} isLoading={pay.isLoading} closedAt={pay.closedInfo?.closed_at ?? null} />}</ComponentErrorBoundary>}
                {activeTab === 'history' && pay.canExport && <ComponentErrorBoundary componentName="Export History"><ExportHistoryTab /></ComponentErrorBoundary>}
            </div>
            </>)}
        </ResponsiveLayout>
    );
};

export default Payroll;
