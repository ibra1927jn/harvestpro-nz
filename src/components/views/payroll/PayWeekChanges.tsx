/**
 * PayWeekChanges — la semana ya se había cerrado antes: qué cambió para cada persona.
 *
 * Lo pagado la primera vez no es lo que dicen las cifras de ahora: sin esto, Nómina no
 * sabe cuánto falta por pagar (o sobra) a cada uno. Con más de un cierre anterior, el
 * último abierto y los otros plegados. Una semana cerrada una sola vez no enseña nada.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { payrollRepository, type EarlierClose } from '@/repositories/payroll.repository';
import LoadFailedNotice from '@/components/ui/LoadFailedNotice';
import { useTranslation } from '@/i18n';
import { formatNZD, formatNZDate, formatNZTime } from '@/utils/nzFormat';
import { logger } from '@/utils/logger';

/** Con más gente la lista empieza plegada: taparía la semana */
const MAX_OPEN = 20;
const money = (amount: number | null) => (amount === null ? '—' : formatNZD(amount));

export const PayWeekChanges: React.FC<{ weekStart: string }> = ({ weekStart }) => {
    const { t, locale } = useTranslation();
    const [closes, setCloses] = useState<EarlierClose[] | 'failed'>([]);
    const load = useCallback(() => payrollRepository.fetchEarlierCloses(weekStart).then(setCloses, (err: unknown) => {
        logger.warn('[Payroll] Earlier closes of the week could not be read:', err);
        setCloses('failed');
    }), [weekStart]);
    useEffect(() => { void load(); }, [load]);

    if (closes === 'failed') return <LoadFailedNotice message={t('pay.again.read_failed')} onRetry={load} className="mb-4" />;
    if (closes.length === 0) return null;
    return (
        <div data-testid="pay-week-changes" className="mb-4 space-y-2 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-900">
            {closes.map((close, i) => (
                <details key={close.id} open={i === 0 && close.changes.length <= MAX_OPEN}>
                    <summary className="cursor-pointer py-1 font-bold">
                        {t('pay.again.title', {
                            date: `${formatNZDate(close.closed_at, 'weekdayShort', locale)} ${formatNZTime(close.closed_at)}`,
                            total: formatNZD(close.total_earnings),
                            n: close.changes.length,
                        })}
                    </summary>
                    {close.reopen_reason && <p>{t('pay.again.reopened', { reason: close.reopen_reason })}</p>}
                    <ul className="mt-1 divide-y divide-amber-200">
                        {close.changes.map(c => {
                            const change = (c.after_total ?? 0) - (c.before_total ?? 0);
                            return (
                                <li key={c.picker_id} className="flex flex-wrap justify-between gap-x-3 py-1.5 tabular-nums">
                                    <span className="font-bold">{c.picker_name}</span>
                                    <span>{money(c.before_total)} → {money(c.after_total)} <strong>{change > 0 ? '+' : ''}{formatNZD(change)}</strong></span>
                                </li>
                            );
                        })}
                    </ul>
                </details>
            ))}
        </div>
    );
};
