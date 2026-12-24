/**
 * ExportModal — Export format/section selection modal tests
 */
import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { I18nProvider, loadLocale, setCurrentLocale, type Locale } from '@/i18n';
import ExportModal from './ExportModal';

describe('ExportModal', () => {
    const onClose = vi.fn();
    const onExportPDF = vi.fn();
    const onExportCSV = vi.fn();
    const show = () => render(<I18nProvider><ExportModal onClose={onClose} onExportPDF={onExportPDF} onExportCSV={onExportCSV} /></I18nProvider>);

    beforeEach(() => vi.clearAllMocks());
    afterEach(() => setCurrentLocale('en'));

    it('renders Export Report heading', () => {
        show();
        expect(screen.getByText('Export Report')).toBeTruthy();
    });

    it('renders format buttons', () => {
        show();
        expect(screen.getByText('PDF Report')).toBeTruthy();
        expect(screen.getByText('CSV (Excel)')).toBeTruthy();
    });

    it('shows PDF sections by default', () => {
        show();
        expect(screen.getByText('Summary')).toBeTruthy();
        expect(screen.getByText('Charts')).toBeTruthy();
        expect(screen.getByText('Team Rankings')).toBeTruthy();
        expect(screen.getByText('Every picker')).toBeTruthy();
    });

    it('calls onExportPDF when Generate PDF clicked', () => {
        show();
        fireEvent.click(screen.getByText('Generate PDF'));
        expect(onExportPDF).toHaveBeenCalled();
    });

    it('passes the sections ticked in the modal to the PDF (they used to be ignored)', () => {
        show();
        fireEvent.click(screen.getByText('Team Rankings'));
        fireEvent.click(screen.getByText('Generate PDF'));
        expect(onExportPDF).toHaveBeenLastCalledWith({ summary: true, charts: true, teams: false, pickerDetail: true });
    });

    it('switches to CSV format', () => {
        show();
        fireEvent.click(screen.getByText('CSV (Excel)'));
        expect(screen.getByText('CSV file')).toBeTruthy();
        expect(screen.getByText('Download CSV')).toBeTruthy();
    });

    it('calls onExportCSV when Download CSV clicked', () => {
        show();
        fireEvent.click(screen.getByText('CSV (Excel)'));
        fireEvent.click(screen.getByText('Download CSV'));
        expect(onExportCSV).toHaveBeenCalled();
    });

    it('calls onClose when close button clicked', () => {
        show();
        fireEvent.click(screen.getByRole('button', { name: 'Close' }));
        expect(onClose).toHaveBeenCalled();
    });

    // La ventana entera salía en inglés en los tres idiomas
    it.each<[Locale, string[], string[]]>([
        ['es', ['Exportar Informe', 'Elige secciones y formato. El archivo sale en inglés.', 'Secciones que incluir', 'Resumen', 'Gráficos', 'Cada recolector', 'Generar PDF'],
            ['Archivo CSV', 'Descargar CSV']],
        ['fr', ['Exporter le rapport', 'Choisissez les sections et le format. Le fichier est en anglais.', 'Sections à inclure', 'Résumé', 'Graphiques', 'Chaque cueilleur', 'Créer le PDF'],
            ['Fichier CSV', 'Télécharger le CSV']],
    ])('%s: speaks the language of the app and says the file comes in English', async (locale, pdf, csv) => {
        await loadLocale(locale);
        setCurrentLocale(locale);
        show();
        pdf.forEach(text => expect(screen.getByText(text)).toBeInTheDocument());
        expect(screen.getByRole('dialog', { name: pdf[0] })).toBeInTheDocument();
        fireEvent.click(screen.getByText('CSV (Excel)'));
        csv.forEach(text => expect(screen.getByText(text)).toBeInTheDocument());
        expect(screen.getByRole('dialog').textContent).not.toMatch(/Exports ALL|Picker|Choose|Download|Bins\/Hr/);
    });
});
