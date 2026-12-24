/**
 * PickerDrawerBins — Tarjeta presentacional de bins y ganancias de hoy.
 * Muestra el desglose: piece rate + plus de festivo + top-up = total.
 */
import React from 'react';
import { useTranslation } from '@/i18n';
import { round2 } from '@/services/harvestMetrics/pay';
import { formatNZD } from '@/utils/nzFormat';

interface PickerDrawerBinsProps {
    bins: number;
    earned: number;
    pieceRateEarnings: number;
    holidayPremium: number;
    topUp: number;
    minWage: number;
    pieceRate: number;
}

const PickerDrawerBins: React.FC<PickerDrawerBinsProps> = ({
    bins,
    earned,
    pieceRateEarnings,
    holidayPremium,
    topUp,
    minWage,
    pieceRate,
}) => {
    const { t } = useTranslation();

    const minWageLabel = t('panel.picker.min_wage_label').replace('{n}', String(minWage));

    return (
        <div className="space-y-3">
            {/* KPI Grid: bins + earned */}
            <div className="grid grid-cols-2 gap-3">
                <div className="bg-emerald-50 rounded-xl p-3 text-center">
                    <p className="text-2xl font-black text-emerald-700">{bins}</p>
                    <p className="text-[10px] text-emerald-600 font-bold">{t('panel.picker.bins')}</p>
                </div>
                <div className="bg-amber-50 rounded-xl p-3 text-center">
                    <p className="text-2xl font-black text-amber-700">{formatNZD(earned, 0)}</p>
                    <p className="text-[10px] text-amber-600 font-bold">{t('panel.picker.earned')}</p>
                </div>
            </div>

            {/* Desglose: piece rate + top-up */}
            <div className="bg-white rounded-xl border border-slate-100 p-3 shadow-sm space-y-1.5">
                <div className="flex justify-between text-xs">
                    <span className="text-text-muted">
                        {/* Con variedades a otro precio, cubetas × precio no da el importe */}
                        {round2(bins * pieceRate) === pieceRateEarnings
                            ? t('panel.picker.piece_rate_label').replace('{bins}', String(bins)).replace('{rate}', pieceRate.toFixed(2))
                            : t('insights.piece_rate.title')}
                    </span>
                    <span className="font-bold text-emerald-700">{formatNZD(pieceRateEarnings)}</span>
                </div>
                {holidayPremium > 0 && (
                    <div className="flex justify-between text-xs">
                        <span className="text-text-muted">{t('insights.holiday.title')}</span>
                        <span className="font-bold text-emerald-700">+{formatNZD(holidayPremium)}</span>
                    </div>
                )}
                {topUp > 0 && (
                    <div className="flex justify-between text-xs">
                        <span className="text-text-muted">
                            {t('panel.picker.topup_label').replace('{label}', minWageLabel)}
                        </span>
                        <span className="font-bold text-sky-700">+{formatNZD(topUp)}</span>
                    </div>
                )}
                <div className="border-t border-slate-100 pt-1.5 flex justify-between text-xs">
                    <span className="font-bold text-text-main">{t('mgr.total')}</span>
                    <span className="font-black text-text-main">{formatNZD(earned)}</span>
                </div>
            </div>
        </div>
    );
};

export default PickerDrawerBins;
