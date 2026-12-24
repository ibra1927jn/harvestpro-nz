/**
 * Aviso en la semana de pago de un festivo que cae en sábado o domingo: la app
 * lo paga a todos en la fecha trasladada, y a quien trabaja normalmente ese día
 * del fin de semana le toca en la fecha real. Solo avisa; no cambia la paga.
 */
import React from 'react';
import { weekendHolidaysIn } from '@/constants/nz-law';
import { useTranslation } from '@/i18n';
import { formatNZDate } from '@/utils/nzFormat';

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
