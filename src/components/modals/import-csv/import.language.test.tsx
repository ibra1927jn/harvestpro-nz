/** Importar recolectores de un CSV: toda la ventana en el idioma de la persona, y las líneas como se ven en su archivo */
import React from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider, loadLocale, setCurrentLocale, type Locale } from '@/i18n';
import { visibleTexts } from '@/test/visibleTexts';

const { insertBatch, insertSingle } = vi.hoisted(() => ({ insertBatch: vi.fn(), insertSingle: vi.fn() }));
vi.mock('@/repositories/picker-crud.repository', () => ({ pickerCrudRepository: { insertBatch, insertSingle } }));

import ImportCSVModal from '../ImportCSVModal';

// Línea 1: la cabecera. Un nombre vacío, uno corto, un correo y un teléfono mal, un ID de otra persona y uno repetido
const FILE = [
    'Name,Email,Phone,PickerID', // 1
    ',nadie@x.nz,,P-900', // 2
    'A,,,P-901', // 3
    'Mere,mere-x.nz,,P-902', // 4
    'Hemi,,12,P-903', // 5
    'Aroha,,,P-001', // 6
    'Tama,tama@x.nz,,P-100', // 7
    'Rua,,,P-100', // 8
    'Kiri,,,P-101', // 9
    'Wiremu,,,P-102', // 10
].join('\n');

const open = async (locale: Locale) => {
    await loadLocale(locale);
    setCurrentLocale(locale);
    return render(
        <I18nProvider>
            <ImportCSVModal isOpen onClose={vi.fn()} orchardId="o1" onImportComplete={vi.fn()} existingPickers={[{ picker_id: 'P-001', name: 'Existing Alice' }]} />
        </I18nProvider>
    );
};
const choose = async () => {
    fireEvent.change(document.querySelector('input[type=file]') as HTMLInputElement, { target: { files: [new File([FILE], 'gente.csv', { type: 'text/csv' })] } });
    await vi.waitFor(() => expect(document.querySelector('table')).not.toBeNull());
};
/** El último botón de la ventana es el de seguir */
const next = () => fireEvent.click(screen.getAllByRole('button').at(-1) as HTMLElement);

beforeAll(() => Promise.all([loadLocale('es'), loadLocale('fr')]).then(() => undefined));
beforeEach(() => {
    // Entró Tama; el ID de Kiri lo cogió otra persona entretanto; con Wiremu falló la base de datos
    insertBatch.mockReset().mockRejectedValue(new Error('batch refused'));
    insertSingle.mockReset().mockImplementation(async (row: { name: string }) => ({
        error: row.name === 'Kiri' ? { code: '23505', message: 'duplicate key value violates unique constraint "pickers_badge"' }
            : row.name === 'Wiremu' ? { code: 'XX000', message: 'some words in English' } : null,
    }));
});
afterEach(() => setCurrentLocale('en'));

describe('import of pickers from a CSV', () => {
    const walkThrough = async (locale: Locale) => {
        const { unmount } = await open(locale);
        const seen = visibleTexts();
        await choose();
        seen.push(...visibleTexts());
        next();
        seen.push(...visibleTexts());
        await vi.waitFor(() => expect(insertSingle).toHaveBeenCalledTimes(3));
        await vi.waitFor(() => expect(document.querySelector('ul')).not.toBeNull());
        seen.push(...visibleTexts());
        insertSingle.mockClear();
        unmount();
        return new Set(seen);
    };

    it.each(['es', 'fr'] as const)('%s: nothing stays in English in any step', async (locale) => {
        const english = await walkThrough('en');
        expect(english.size).toBeGreaterThan(30);
        const same = [...await walkThrough(locale)].filter(text => english.has(text));
        // Los nombres de columna que se esperan en el archivo y lo que trae el archivo
        expect(same.sort()).toEqual([
            'Email', 'ID', 'Kiri', 'Name *', 'P-100', 'P-101', 'P-102', 'Phone', 'PickerID', 'Tama', 'Wiremu', 'tama@x.nz',
        ]);
    });

    it('each line is the one of the file, where the first is the header', async () => {
        await open('es');
        await choose();
        for (const line of [
            'Línea 2: Falta el nombre',
            'Línea 3: El nombre debe tener al menos 2 letras',
            'Línea 4: Correo no válido: mere-x.nz',
            'Línea 5: Teléfono no válido: 12',
        ]) expect(screen.getByText(line)).toBeInTheDocument();
    });

    it('an ID twice in the file: says who has it, not the number of another line', async () => {
        await open('en');
        await choose();
        expect(screen.getByText('ID "P-001" already belongs to Existing Alice')).toBeInTheDocument();
        expect(screen.getByText('ID "P-100" is twice in the file: Tama already has it')).toBeInTheDocument();
    });

    it('says why each person did not get in, without the words of the database', async () => {
        await open('es');
        await choose();
        next();
        expect(await screen.findByText('Kiri: El ID P-101 ya lo lleva otra persona. Pon otro a esta persona.')).toBeInTheDocument();
        expect(screen.getByText('Wiremu: El servidor no lo ha aceptado. Inténtalo de nuevo y, si se repite, avisa al encargado.')).toBeInTheDocument();
        expect(screen.getByText('Creados: 1. Sin importar: 2.')).toBeInTheDocument();
    });
});
