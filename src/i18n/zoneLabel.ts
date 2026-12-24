/**
 * Zonas y notas de transporte. En la base van en inglés («Row 12», «Warehouse»): las lee
 * gente con la app en idiomas distintos. Aquí salen con las palabras de quien mira.
 */
import type { TFunction } from './index';

export function zoneLabel(t: TFunction, zone: string | null | undefined): string {
    if (!zone) return t('logi.no_zone');
    if (zone === 'Warehouse') return t('nav.warehouse');
    const row = /^Row (\d+)$/.exec(zone)?.[1];
    return row ? t('runner.row_n', { n: row }) : t('logi.zone', { zone });
}

const APP_NOTES: Record<string, string> = {
    'Empty bins requested from runner app': 'logi.note.empty_bins',
    'Full bins at the warehouse need a pickup': 'logi.note.full_bins',
};

/** La nota que pone la app, traducida; la que escribió una persona, tal cual */
export function noteLabel(t: TFunction, note: string): string {
    const key = APP_NOTES[note];
    return key ? t(key) : note;
}
