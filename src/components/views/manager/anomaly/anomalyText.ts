/** Por qué salta una anomalía, en el idioma de quien mira: el servidor manda la frase en inglés y las cifras aparte */
import type { TFunction } from '@/i18n';
import type { Anomaly } from '@/services/fraud-detection.service';
import { formatNZTime } from '@/utils/nzFormat';

export function anomalyText(t: TFunction, { type, detail, timestamp, evidence }: Anomaly): string {
    const e = evidence ?? {};
    const params: Partial<Record<Anomaly['type'], Record<string, unknown>>> = {
        impossible_velocity: { buckets: e.buckets, min: e.minutesWorked, rate: e.impliedRate, max: e.maxPhysicalRate },
        // rowId llega como «Row 12»
        peer_outlier: { rate: e.pickerRate, times: e.multiplier, avg: e.rowAverage, row: String(e.rowId ?? '').match(/\d+/)?.[0] },
        off_hours: { time: formatNZTime(timestamp), start: e.shiftStart, end: e.shiftEnd },
        duplicate_proximity: { n: e.repeats, s: e.windowSeconds, gap: e.firstGapSeconds },
    };
    const figures = params[type];
    // Sin todas las cifras (otra versión de la función), lo que dice el servidor
    if (!figures || Object.values(figures).some(v => typeof v !== 'number' && !v)) return detail;
    const why = t(`fraud.why.${type}`, figures as Record<string, string | number>);
    return e.inGracePeriod === true ? `${why} ${t('fraud.why.warm_up')}` : why;
}
