import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { I18nProvider, loadLocale, setCurrentLocale, type Locale } from '@/i18n';
import { checkScanTime } from '../../../supabase/functions/_shared/scan-time.ts';

const listRecent = vi.fn();
vi.mock('@/repositories/rejected-scans.repository', () => ({
    rejectedScansRepository: { listRecent: (...a: unknown[]) => listRecent(...a) },
}));

import { RejectedScansAlert } from './RejectedScansAlert';

const NOW = Date.parse('2026-10-13T01:00:00Z');
const MIN = 60_000;
/** Lo que el servidor escribe de verdad sobre la hora (_shared/scan-time.ts); `ahead`: minutos que adelanta el móvil */
const timeReason = (scannedAt: number, ahead: number | null) => {
    const verdict = checkScanTime(new Date(scannedAt).toISOString(), NOW, ahead === null ? null : NOW + ahead * MIN);
    return verdict.verdict === 'ok' ? '' : verdict.reason;
};
const row = (id: string, kind: 'rejected' | 'flagged', reason: string, over = {}) => ({
    id, kind, reason, pickerCode: 'LOC-018', pickerName: 'Ana', reportedBy: 'Rui Runner',
    scannedAt: '2026-10-12T21:05:00Z', createdAt: '2026-10-13T01:00:00Z', ...over,
});

describe('RejectedScansAlert', () => {
    beforeAll(() => Promise.all([loadLocale('es'), loadLocale('fr')]).then(() => undefined));
    afterEach(() => setCurrentLocale('en'));

    it('shows nothing when no scan was rejected or flagged', async () => {
        listRecent.mockResolvedValueOnce([]);
        const { container } = render(<RejectedScansAlert orchardId="o1" />);
        await new Promise(r => setTimeout(r, 0));
        expect(container).toBeEmptyDOMElement();
    });

    it('counts rejected and flagged scans and lists who, when, by whom and why', async () => {
        listRecent.mockResolvedValueOnce([
            row('a', 'rejected', 'PAY_WEEK_CLOSED: the pay week of this bucket is closed.'),
            row('b', 'rejected', 'UNKNOWN_BADGE: "LOC-999"', { pickerCode: 'LOC-999', pickerName: null, scannedAt: null }),
            row('c', 'flagged', timeReason(NOW - 60 * MIN, -90), { pickerCode: 'LOC-001', pickerName: 'Bo', reportedBy: null, scannedAt: '2026-10-12T22:00:00Z' }),
        ]);
        render(<RejectedScansAlert orchardId="o1" />);
        expect(await screen.findByText(/2 bucket scans rejected \(not counted for pay\) · Counted with a doubtful time: 1 — last 7 days/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button'));
        expect(screen.getByText('Not counted: Ana — scanned 13 Oct, 10:05 by Rui Runner — the pay week was already closed when it was sent')).toBeInTheDocument();
        expect(screen.getByText(/^Not counted: LOC-999 — scanned — by Rui Runner — nobody has this ID\. Ask whoever scanned it/)).toBeInTheDocument();
        expect(screen.getByText('Counted: Bo — scanned 13 Oct, 11:00 — the phone’s clock was 90 min wrong. Check what day this bucket is from')).toBeInTheDocument();
        // Ninguna pantalla añade una cubeta de otro día
        expect(screen.getByText(/cannot be added in the app: give payroll/)).toBeInTheDocument();
        expect(listRecent).toHaveBeenLastCalledWith('o1', 7);
    });

    it('only doubtful times: nothing to give to payroll', async () => {
        listRecent.mockResolvedValueOnce([row('a', 'flagged', timeReason(NOW - 8 * 1440 * MIN, null))]);
        render(<RejectedScansAlert orchardId="o1" />);
        fireEvent.click(await screen.findByRole('button'));
        expect(screen.getByRole('listitem')).toHaveTextContent('sent 8 days after it was scanned');
        expect(screen.queryByText(/give payroll/)).toBeNull();
    });

    // Se leía «PHONE_CLOCK_AHEAD: phone clock 40 min ahead; time corrected from…»
    it.each<[Locale, string]>([['es', '40 min adelantado'], ['fr', 'avançait de 40 min']])('no server codes in %s', async (locale, clockAhead) => {
        setCurrentLocale(locale);
        listRecent.mockResolvedValueOnce([
            row('a', 'flagged', timeReason(NOW + 39 * MIN, 40)),
            row('b', 'flagged', timeReason(NOW - 60 * MIN, -40)),
            row('c', 'flagged', timeReason(NOW - 8 * 1440 * MIN, null)),
            row('d', 'rejected', timeReason(NOW + 90 * MIN, null)),
            row('e', 'rejected', 'UNKNOWN_BADGE: "LOC-999"'),
            row('f', 'rejected', 'TOO_MANY_SCANS_SAME_SECOND'),
            row('g', 'rejected', 'new row violates row-level security policy for table "bucket_records"'),
            row('h', 'rejected', 'some data is invalid or refers to something that no longer exists.'),
        ]);
        render(<I18nProvider><RejectedScansAlert orchardId="o1" /></I18nProvider>);
        fireEvent.click(await screen.findByRole('button'));
        const items = screen.getAllByRole('listitem').map(li => li.textContent ?? '');
        expect(items).toHaveLength(8);
        expect(items[0]).toContain(clockAhead);
        for (const text of items) expect(text).not.toMatch(/[A-Z]{2,}_[A-Z]|phone clock|row-level|scanned|refers to/);
    });
});
