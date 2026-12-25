import { logger } from '@/utils/logger';
import { useEffect, useState } from 'react';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { isDayClosed } from '@/stores/dayClosed';
import { todayNZST } from '@/utils/nzst';
import { dayClosureRepository } from '@/repositories/day-closure.repository';
import { logAudit } from '@/services/audit.service';
import { payrollService, PayrollResult } from '@/services/payroll.service';
import { totalHourlyPay } from '@/services/payroll/hourlyPay';
import Toast from '@/components/ui/Toast';
import ModalOverlay from '@/components/ui/ModalOverlay';
import { useTranslation } from '@/i18n';
import { formatNZD } from '@/utils/nzFormat';
import { withBold } from '@/i18n/withBold';
import { serverErrorText } from '@/i18n/serverErrorText';
import { round2 } from '@/services/harvestMetrics/pay';

interface ClosureConfirmModalProps {
    summary: PayrollResult;
    onConfirm: () => void;
    onCancel: () => void;
    isLoading: boolean;
}

const ClosureConfirmModal = ({ summary, onConfirm, onCancel, isLoading }: ClosureConfirmModalProps) => {
    const { t } = useTranslation();
    const { total_earnings, total_piece_rate_earnings, total_top_up } = summary.summary;
    // En festivo las líneas no sumaban el total: faltaba el plus
    const premium = round2(total_earnings - total_piece_rate_earnings - total_top_up);
    const hourly = totalHourlyPay(summary.picker_breakdown);
    // Al aparecer, el botón rojo espera: un segundo toque del «Cerrar el día» no confirma
    const [armed, setArmed] = useState(false);
    useEffect(() => {
        const timer = setTimeout(() => setArmed(true), 1000);
        return () => clearTimeout(timer);
    }, []);

    const row = (label: string, value: string | number, strong = false) => (
        <div className={`flex items-baseline justify-between gap-4 py-2 ${strong ? 'text-base font-black' : 'text-sm font-bold'}`}>
            <span className={strong ? 'text-text-main' : 'font-medium text-text-sub'}>{label}</span>
            <span className="text-text-main tabular-nums">{value}</span>
        </div>
    );

    return (
        <ModalOverlay onClose={onCancel} isStatic={isLoading} ariaLabel={t('close.title')}>
            <div className="p-6 space-y-4">
                <h2 className="text-xl font-black text-text-main">🔒 {t('close.title')}</h2>

                <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                    <span aria-hidden="true" className="material-symbols-outlined text-amber-600">warning</span>
                    <p>{withBold(t('close.warning'))}</p>
                </div>

                <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-text-sub">{t('close.day_summary')}</h3>
                    <div className="divide-y divide-slate-200">
                        {row(t('pay.total_buckets'), summary.summary.total_buckets)}
                        {row(t('pay.calc.hours'), `${summary.summary.total_hours.toFixed(1)}h`)}
                        {row(t('pay.piece_rate'), formatNZD(total_piece_rate_earnings))}
                        {premium > 0 && row(t('insights.holiday.title'), formatNZD(premium))}
                        {hourly > 0 && row(t('pay.hourly'), formatNZD(hourly))}
                        {row(t('close.wage_top_up'), formatNZD(total_top_up - hourly))}
                        {row(t('close.total_cost'), `${formatNZD(total_earnings)} NZD`, true)}
                    </div>
                </div>

                <div className="text-sm font-medium text-text-sub">
                    <h4 className="text-xs font-bold uppercase tracking-wider">{t('admin.compliance')}</h4>
                    <p className="mt-1">{t('close.workers', { n: summary.compliance.workers_total })}</p>
                    <p>{t('close.required_top_up', { n: summary.compliance.workers_below_minimum })}</p>
                </div>

                <div className="flex gap-3">
                    <button
                        type="button"
                        onClick={onCancel}
                        disabled={isLoading}
                        className="flex-1 min-h-[48px] rounded-xl border-2 border-border-light px-3 text-sm font-bold text-text-main"
                    >
                        {t('common.cancel')}
                    </button>
                    <button
                        type="button"
                        onClick={onConfirm}
                        disabled={isLoading || !armed}
                        className="flex-1 min-h-[48px] rounded-xl bg-red-600 px-3 text-sm font-bold text-white hover:bg-red-700"
                    >
                        {isLoading ? t('close.closing') : `🔒 ${t('close.confirm')}`}
                    </button>
                </div>
            </div>
        </ModalOverlay>
    );
};

interface DayClosureButtonProps {
    /** Otro huerto y otro día (el admin vuelve a cerrar el que reabrió). Sin él, hoy en el huerto de la app */
    other?: { orchardId: string; date: string; onClosed: () => void };
}

export const DayClosureButton = ({ other }: DayClosureButtonProps) => {
    const [isLoading, setIsLoading] = useState(false);
    const [showConfirm, setShowConfirm] = useState(false);
    const [summary, setSummary] = useState<PayrollResult | null>(null);
    const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);
    const { t } = useTranslation();

    const storeOrchardId = useHarvestStore(state => state.orchard?.id);
    const orchardId = other?.orchardId ?? storeOrchardId;
    const currentUser = useHarvestStore(state => state.currentUser);
    const fetchGlobalData = useHarvestStore(state => state.fetchGlobalData);
    const todayClosed = useHarvestStore(isDayClosed);
    const dayClosed = !other && todayClosed;
    const setDayClosed = useHarvestStore(state => state.setDayClosed);

    // El estado sale de day_closures (no solo de memoria): tras recargar no se
    // puede cerrar dos veces
    useEffect(() => {
        if (!storeOrchardId || other) return;
        let cancelled = false;
        dayClosureRepository.getForDate(storeOrchardId, todayNZST())
            .then(row => { if (!cancelled) setDayClosed(row?.status === 'closed'); })
            .catch(e => logger.warn('[DayClosure] Could not read today\'s closure:', e));
        return () => { cancelled = true; };
    }, [storeOrchardId, other, setDayClosed]);

    const handleClosureClick = async () => {
        if (dayClosed) return;
        setIsLoading(true);

        try {
            // Get the day's summary from Edge Function
            const date = other?.date ?? todayNZST();
            const payrollSummary = await payrollService.calculatePayroll(orchardId || '', date, date);

            setSummary(payrollSummary);
            setShowConfirm(true);

        } catch (error) {

            logger.error('Error fetching day summary:', error);
            setToast({ message: t('close.summary_failed'), type: 'error' });
        } finally {
            setIsLoading(false);
        }
    };

    const confirmClosure = async () => {
        if (!summary || !orchardId || !currentUser?.id) return;

        setIsLoading(true);

        try {
            const date = other?.date ?? todayNZST();

            // 1. day_closures (upsert: un día reabierto se vuelve a cerrar)
            const closure = await dayClosureRepository.close(orchardId, date, currentUser.id, {
                total_buckets: summary.summary.total_buckets,
                total_cost: summary.summary.total_earnings,
                total_hours: summary.summary.total_hours,
                wage_violations: summary.compliance.workers_below_minimum,
            });

            // 2. Auditoría por submit-audit-log (columnas reales; antes un insert
            //    directo con columnas inexistentes daba 400 sin que nadie lo viera)
            void logAudit('day.closed', 'day_closed', {
                userId: currentUser.id,
                orchardId,
                entityType: 'day_closures',
                entityId: closure.id,
                immediate: true,
                details: {
                    date,
                    total_buckets: summary.summary.total_buckets,
                    total_cost: summary.summary.total_earnings,
                    total_top_up: summary.summary.total_top_up,
                    compliance_rate: summary.compliance.compliance_rate,
                },
            });

            // 3. Confirmación visible y estado «día cerrado» para todos
            setToast({ message: `✅ ${t('close.done')}`, type: 'success' });
            setShowConfirm(false);
            if (other) {
                other.onClosed();
                return;
            }
            setDayClosed(true);
            await fetchGlobalData();

        } catch (error) {

            logger.error('Error closing day:', error);
            setToast({
                message: t('close.failed', { error: serverErrorText(t, error) }),
                type: 'error'
            });
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <>
            <button
                onClick={handleClosureClick}
                className="min-h-[48px] px-6 rounded-xl bg-red-600 text-sm font-bold text-white hover:bg-red-700"
                disabled={isLoading || dayClosed}
                aria-disabled={isLoading || dayClosed}
            >
                {dayClosed ? (
                    <>🔒 {t('close.already_closed')}</>
                ) : isLoading ? (
                    <>⏳ {t('common.loading')}</>
                ) : (
                    <>🔒 {t('close.title')}</>
                )}
            </button>
            {dayClosed && (
                <p role="status" data-testid="day-closed-status" className="mt-2 text-xs font-semibold text-emerald-700">
                    {t('close.closed_status')}
                </p>
            )}

            {showConfirm && summary && (
                <ClosureConfirmModal
                    summary={summary}
                    onConfirm={confirmClosure}
                    onCancel={() => setShowConfirm(false)}
                    isLoading={isLoading}
                />
            )}

            {toast && (
                <Toast
                    message={toast.message}
                    type={toast.type}
                    onClose={() => setToast(null)}
                />
            )}
        </>
    );
};
