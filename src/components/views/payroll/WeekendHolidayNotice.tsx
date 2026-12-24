/**
 * Aviso en la semana de pago de un festivo que cae en sábado o domingo: la app
 * lo paga a todos en la fecha trasladada, y a quien trabaja normalmente ese día
 * del fin de semana le toca en la fecha real. Solo avisa; no cambia la paga.
 */
import React from 'react';
import { weekendHolidaysIn } from '@/constants/nz-law';
import { holidaysKnownOn, minWageKnownOn } from '@/services/harvestMetrics/pay';
import { useTranslation } from '@/i18n';
import { formatNZDate } from '@/utils/nzFormat';
import type { PickerBreakdown } from '@/services/payroll.service';
import { namePreview } from './payrollTabsLogic';

export const WeekendHolidayNotice: React.FC<{ start: string; end: string }> = ({ start, end }) => {
    const { t, locale } = useTranslation();
    const holidays = weekendHolidaysIn(start, end);
    if (holidays.length === 0) return null;
    return (
        <div role="note" data-testid="moved-holiday-notice" className="mb-4 rounded-2xl border border-indigo-200 bg-indigo-50 px-5 py-3 text-sm text-indigo-900">
            {holidays.map(h => (
                <p key={h.actual} className="font-semibold">
                    {t('pay.weekend_holiday', { actual: formatNZDate(h.actual, 'weekdayShort', locale), observed: formatNZDate(h.observed, 'weekdayShort', locale) })}
                </p>
            ))}
            <p className="mt-1 text-xs">{t('pay.weekend_holiday_hint')}</p>
        </div>
    );
};

/**
 * Aviso si la semana cae fuera de los datos legales que trae la app: sin la lista
 * de festivos de ese año nadie cobra uno, y sin el mínimo legal del año se usa el
 * anterior. Solo avisa; no cambia la paga.
 */
export const MissingRulesNotice: React.FC<{ end: string }> = ({ end }) => {
    const { t } = useTranslation();
    const holidays = holidaysKnownOn(end);
    const minWage = minWageKnownOn(end);
    if (holidays && minWage) return null;
    return (
        <div role="alert" data-testid="missing-rules-notice" className="mb-4 space-y-1 rounded-2xl border border-red-200 bg-red-50 px-5 py-3 text-sm font-semibold text-red-800">
            {!holidays && <p>{t('pay.holidays_missing', { year: end.slice(0, 4) })}</p>}
            {!minWage && <p>{t('pay.min_wage_missing')}</p>}
        </div>
    );
};

/**
 * Aviso si hay cubetas de bastante después de la última salida del día: o la
 * salida está mal puesta (y faltan horas por pagar) o son de otra persona. Las
 * cubetas se pagan igual; el día sale marcado en el detalle de la persona.
 */
export const LateBucketsNotice: React.FC<{ pickers: readonly PickerBreakdown[] }> = ({ pickers }) => {
    const { t } = useTranslation();
    const names = pickers.filter(p => p.days?.some(d => d.lateBuckets)).map(p => p.picker_name);
    if (names.length === 0) return null;
    return (
        <p role="note" data-testid="late-buckets-notice" className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3 text-sm font-semibold text-amber-900">
            {t('pay.late_buckets', { names: namePreview(names) })}
        </p>
    );
};
