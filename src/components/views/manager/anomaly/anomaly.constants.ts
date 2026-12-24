/**
 * anomaly.constants.ts — Configuration and styles for Fraud Shield
 */
import { AnomalyType } from '@/services/fraud-detection.service';

/** Sin post_collection_spike: el servidor no la produce y su filtro estaba siempre a 0 */
export type FilterType = 'all' | Exclude<AnomalyType, 'post_collection_spike'>;

export const ANOMALY_CONFIG: Record<AnomalyType, { icon: string; color: string; bg: string }> = {
    impossible_velocity: { icon: 'speed', color: 'text-rose-500', bg: 'bg-rose-50' },
    post_collection_spike: { icon: 'electric_bolt', color: 'text-red-500', bg: 'bg-red-50' },
    peer_outlier: { icon: 'group_off', color: 'text-amber-500', bg: 'bg-amber-50' },
    off_hours: { icon: 'schedule', color: 'text-blue-500', bg: 'bg-blue-50' },
    duplicate_proximity: { icon: 'content_copy', color: 'text-purple-500', bg: 'bg-purple-50' },
};

export const SEVERITY_STYLES: Record<string, string> = {
    high: 'bg-rose-100 text-rose-700 border-rose-200',
    medium: 'bg-amber-100 text-amber-700 border-amber-200',
    low: 'bg-sky-100 text-sky-700 border-sky-200',
};

/** Claves i18n de los filtros (se pintan con t()) */
export const FILTER_LABELS: Record<FilterType, string> = {
    all: 'fraud.filter_all',
    impossible_velocity: 'fraud.filter_impossible_velocity',
    peer_outlier: 'fraud.filter_peer_outlier',
    off_hours: 'fraud.filter_off_hours',
    duplicate_proximity: 'fraud.filter_duplicate_proximity',
};

/** La regla se llama en la tarjeta como en su filtro */
export const RULE_BADGE: Record<string, { label: string; color: string }> = {
    elapsed_velocity: { label: 'fraud.filter_impossible_velocity', color: 'text-rose-600 bg-rose-50' },
    peer_comparison: { label: 'fraud.filter_peer_outlier', color: 'text-amber-600 bg-amber-50' },
    off_hours: { label: 'fraud.filter_off_hours', color: 'text-blue-600 bg-blue-50' },
    duplicate: { label: 'fraud.filter_duplicate_proximity', color: 'text-purple-600 bg-purple-50' },
    grace_period_exempt: { label: 'fraud.rule3_title', color: 'text-emerald-600 bg-emerald-50' },
};
