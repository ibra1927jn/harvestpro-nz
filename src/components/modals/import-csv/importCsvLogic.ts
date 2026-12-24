/**
 * Lógica pura del asistente de importación CSV de pickers.
 * @module components/modals/import-csv/importCsvLogic
 */
import type { TFunction } from '@/i18n';
import { serverErrorText } from '@/i18n/serverErrorText';
import type { BulkResult } from '@/services/picker.service';
import { BadgeTakenError } from '@/utils/badgeTakenError';

export type ImportStep = 'upload' | 'preview' | 'importing' | 'done';

export interface ImportResult {
    created: number;
    skipped: number;
    errors: string[];
}

/** Extensión .csv sin distinguir mayúsculas (Excel en Windows guarda a veces .CSV) */
export const isCsvFileName = (name: string): boolean => name.toLowerCase().endsWith('.csv');

/** Subtítulo de la cabecera según el paso */
export const stepSubtitle = (t: TFunction, step: ImportStep, fileName: string): string =>
    t(`import.step.${step}`, { file: fileName });

/** Por qué no entró cada persona, con palabras: «Mere: El ID P-7 ya lo lleva otra persona…» */
export function importResult(t: TFunction, { errors, ...counts }: BulkResult): ImportResult {
    const why = (error: unknown) => (error instanceof BadgeTakenError
        ? t('addPicker.badge_taken', { badge: error.badge, name: t('addPicker.another_person') })
        : serverErrorText(t, error));
    return { ...counts, errors: errors.map(({ name, error }) => `${name}: ${why(error)}`) };
}

/** Resultado cuando la importación entera falla: no se creó nada */
export const failedImport = (t: TFunction, validCount: number, err: unknown): ImportResult =>
    ({ created: 0, skipped: validCount, errors: [serverErrorText(t, err)] });

/** Solo se muestran los primeros `limit` errores; el resto se resume */
export function splitVisible<T>(items: readonly T[], limit = 10): { shown: readonly T[]; hidden: number } {
    return { shown: items.slice(0, limit), hidden: Math.max(0, items.length - limit) };
}
