/**
 * SmartDismissals — descartes reales (anomaly_dismissals), no una lista fija.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import SmartDismissals from './SmartDismissals';
import { I18nProvider, loadLocale, setCurrentLocale } from '@/i18n';
import { anomalyKey, type Anomaly, type AnomalyDismissalRow } from '@/services/fraud-detection.service';

const row = (over: Partial<AnomalyDismissalRow>): AnomalyDismissalRow => ({
    id: 'd1', orchard_id: 'o1', anomaly_key: 'k', anomaly_type: 'peer_outlier', picker_id: null, picker_name: 'Ana',
    detail: '2x row mates', anomaly_at: '2026-10-23T01:00:00Z', reason: 'good trees', dismissed_by: 'm', dismissed_at: '2026-10-23T02:00:00Z', ...over,
});

describe('SmartDismissals', () => {
    it('counts the real dismissals', () => {
        render(<SmartDismissals anomalies={[]} dismissed={[row({}), row({ id: 'd2', reason: null })]} />);
        expect(screen.getByText('Dismissed today')).toBeTruthy();
        expect(screen.getByText(/Dismissed as false alarms: 2/)).toBeTruthy();
    });

    it('shows each one with its reason after expanding, and can undo', () => {
        const onUndo = vi.fn();
        render(<SmartDismissals anomalies={[]} dismissed={[row({}), row({ id: 'd2', reason: null, picker_name: 'Ben' })]} onUndo={onUndo} />);
        expect(screen.queryByText('2x row mates')).toBeNull();
        fireEvent.click(screen.getByText('Dismissed today'));
        expect(screen.getByText(/good trees/)).toBeTruthy();
        expect(screen.getByText(/No reason given/)).toBeTruthy();
        fireEvent.click(screen.getAllByRole('button', { name: 'Undo' })[0]);
        expect(onUndo).toHaveBeenCalledWith('d1');
    });

    it('names the rule and the reason in the language of the reader, not «peer_outlier»', async () => {
        const anomaly: Anomaly = {
            id: 'a', type: 'peer_outlier', severity: 'high', pickerId: 'p1', pickerName: 'Ana', detail: '2x row mates', timestamp: '2026-10-23T01:00:00Z',
            evidence: { pickerRate: 21.5, rowAverage: 5.4, multiplier: 4, rowId: 'Row 12' }, rule: 'peer_comparison',
        };
        await loadLocale('es');
        setCurrentLocale('es');
        try {
            render(<I18nProvider><SmartDismissals anomalies={[anomaly]} dismissed={[row({ anomaly_key: anomalyKey(anomaly) }), row({ id: 'd2', picker_name: 'Ben', detail: 'gone' })]} /></I18nProvider>);
            fireEvent.click(screen.getByText('Descartadas hoy'));
            expect(screen.getAllByText('Regla: Fuera de lo normal')).toHaveLength(2);
            expect(screen.getByText(/4 veces la media de los demás de la fila 12/)).toBeTruthy();
            expect(screen.queryByText('2x row mates')).toBeNull();
            // Si ya no está en la lista de hoy, lo que se guardó al descartarla
            expect(screen.getByText('gone')).toBeTruthy();
        } finally {
            setCurrentLocale('en');
        }
    });

    it('says when nothing was dismissed', () => {
        render(<SmartDismissals anomalies={[]} dismissed={[]} />);
        fireEvent.click(screen.getByText('Dismissed today'));
        expect(screen.getByText(/Nothing dismissed today/)).toBeTruthy();
    });
});
