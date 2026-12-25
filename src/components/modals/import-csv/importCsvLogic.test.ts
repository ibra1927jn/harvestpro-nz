import { describe, it, expect } from 'vitest';
import { translate as t } from '@/i18n';
import { BadgeTakenError } from '@/utils/badgeTakenError';
import { failedImport, importResult, isCsvFileName, splitVisible, stepSubtitle } from './importCsvLogic';

describe('importCsvLogic', () => {
    it('acepta .csv en cualquier caja y rechaza otras extensiones', () => {
        expect(isCsvFileName('pickers.csv')).toBe(true);
        expect(isCsvFileName('PICKERS.CSV')).toBe(true);
        expect(isCsvFileName('pickers.xlsx')).toBe(false);
        expect(isCsvFileName('csv.txt')).toBe(false);
    });

    it('subtítulo por paso', () => {
        expect(stepSubtitle(t, 'upload', 'x.csv')).toBe('Upload a CSV file');
        expect(stepSubtitle(t, 'preview', 'x.csv')).toBe('Preview: x.csv');
        expect(stepSubtitle(t, 'importing', '')).toBe('Importing...');
        expect(stepSubtitle(t, 'done', '')).toBe('Import Complete');
    });

    it('fallo total: 0 creados, todos saltados y una frase, no el mensaje de la base de datos', () => {
        expect(failedImport(t, 7, new Error('new row violates row-level security policy for table "pickers"')))
            .toEqual({ created: 0, skipped: 7, errors: ['You do not have permission for this, or it no longer exists.'] });
        expect(failedImport(t, 2, 'x').errors).toEqual(['The server did not accept it. Try again, and tell the manager if it happens again.']);
    });

    it('cada persona que no entró, con su motivo', () => {
        const result = { created: 3, skipped: 1, errors: [{ name: 'Mere', error: new BadgeTakenError('P-7') }] };
        expect(importResult(t, result)).toEqual({
            created: 3, skipped: 1, errors: ['Mere: ID P-7 is already used by another person. Give this person a different one.'],
        });
    });

    it('splitVisible corta en el límite y cuenta el resto', () => {
        const items = Array.from({ length: 13 }, (_, i) => i);
        expect(splitVisible(items)).toEqual({ shown: items.slice(0, 10), hidden: 3 });
        expect(splitVisible([1, 2], 10)).toEqual({ shown: [1, 2], hidden: 0 });
    });
});
