/** Las alertas de RRHH salían en inglés («seasonal contract expires in 30 days (2027-01-24)») en los tres idiomas. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { I18nProvider, loadLocale, setCurrentLocale, type Locale } from '@/i18n';
import { contractExpiryAlerts, documentExpiryAlerts, expiredContractAlerts } from '@/services/hhrr/hrLogic';
import type { ComplianceAlert } from '@/services/hhrr/hhrr.types';

vi.mock('@/services/hhrr.service', () => ({ updateContract: vi.fn() }));
vi.mock('react-virtuoso', () => ({ Virtuoso: () => null }));

import EmployeesTab from './EmployeesTab';

const TODAY = '2026-12-25';
const names = { p1: 'Ana (P1)' };
const contract = (end_date: string) => contractExpiryAlerts([{ id: 'c', employee_id: 'p1', type: 'seasonal', end_date }], names, TODAY, '');
const visa = (expires_at: string) => documentExpiryAlerts([{ id: 'd', picker_id: 'p1', user_id: null, document_type: 'work_visa', expires_at }], names, TODAY, '');
const over = () => expiredContractAlerts([{ id: 'c', employee_id: 'p1' }], names, '');

const shown = async (locale: Locale, alerts: ComplianceAlert[]) => {
    await loadLocale(locale);
    setCurrentLocale(locale);
    render(<I18nProvider><EmployeesTab employees={[]} alerts={alerts} /></I18nProvider>);
    return screen.getByText('Ana (P1)').nextElementSibling?.textContent;
};

describe('HR alerts say what ends and when, in the language of who reads them', () => {
    afterEach(() => setCurrentLocale('en'));

    it.each<[Locale, () => ComplianceAlert[], string]>([
        ['en', () => contract('2026-12-25'), 'Contract (seasonal) ends today (25 Dec 2026)'],
        ['en', () => contract('2026-12-26'), 'Contract (seasonal) ends tomorrow (26 Dec 2026)'],
        ['en', () => contract('2027-01-24'), 'Contract (seasonal) ends in 30 days (24 Jan 2027)'],
        ['es', () => contract('2027-01-24'), 'El contrato (temporal) termina en 30 días (24 ene 2027)'],
        ['fr', () => contract('2027-01-24'), 'Le contrat (saisonnier) se termine dans 30 jours (24 janv. 2027)'],
        ['en', over, 'The contract has ended but is still marked as active'],
        ['es', over, 'El contrato ha terminado, pero sigue como activo'],
        ['fr', over, 'Le contrat est terminé mais reste marqué comme actif'],
        ['en', () => visa('2026-12-24'), 'Work Visa: expired 1 day ago (24 Dec 2026)'],
        ['en', () => visa('2026-12-25'), 'Work Visa: expires today (25 Dec 2026)'],
        ['es', () => visa('2026-12-26'), 'Visado de trabajo: vence mañana (26 dic 2026)'],
        ['es', () => visa('2026-12-20'), 'Visado de trabajo: venció hace 5 días (20 dic 2026)'],
        ['fr', () => visa('2026-12-30'), 'Visa de travail : expire dans 5 jours (30 déc. 2026)'],
    ])('%s: %#', async (locale, alerts, text) => {
        expect((await shown(locale, alerts()))?.replace(/\u00a0/g, ' ')).toBe(text);
    });
});
