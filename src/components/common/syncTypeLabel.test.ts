/** Motivo legible de lo que el servidor rechazó, en el idioma de la persona */
import { readFileSync } from 'node:fs';
import { describe, it, expect, beforeAll } from 'vitest';
import { loadLocale, translate, type Locale, type TFunction } from '@/i18n';
import { translations } from '@/i18n/locales/all';
import { checkScanTime } from '../../../supabase/functions/_shared/scan-time.ts';
import { syncFailureReason } from './syncTypeLabel';

const t: TFunction = key => key;
const inLocale = (locale: Locale): TFunction => (key, params) => translate(key, params, locale);
/** Códigos y frases del servidor: nada de esto se enseña */
const RAW = /[A-Z]{2,}_[A-Z]|row-level|scanned_at|invalid or refers/;

describe('syncFailureReason', () => {
    beforeAll(() => Promise.all([loadLocale('es'), loadLocale('fr')]).then(() => undefined));

    // RRHH pasó a la persona a otro equipo con un fichaje suyo todavía sin subir en el móvil del anterior
    it('a shift of somebody who is now in another team says whom to ask, in every language', () => {
        const refused = 'You can only change attendance of your own team or of people without a team';
        expect(readFileSync('supabase/functions/_shared/attendance-access.ts', 'utf8')).toContain(refused);
        expect(syncFailureReason(t, refused)).toBe('sync.reason.other_team');
        for (const texts of Object.values(translations)) expect(texts['sync.reason.other_team']).toBeTruthy();
    });

    // Antes salía tal cual llegó: en inglés y con códigos
    it('an unknown reason is one plain sentence', () => {
        expect(syncFailureReason(t, 'unknown: max retries exceeded')).toBe('sync.reason.unknown');
        expect(syncFailureReason(t, undefined)).toBe('sync.reason.unknown');
    });
});

describe('why a bucket was not accepted', () => {
    const now = Date.parse('2026-12-24T09:00:00Z');
    const timeReason = (scannedAt: string) => {
        const verdict = checkScanTime(scannedAt, now, null);
        return verdict.verdict === 'reject' ? verdict.reason : '';
    };
    // Los de la hora salen del código del servidor; los demás, copiados de record-bucket y de la base de datos
    const REFUSED: [string, RegExp][] = [
        ['INSERT_BLOCKED: Day 2026-12-24 is closed for orchard o1. Bucket timestamp 2026-12-24 21:00:00+00 is after closure at 2026-12-24 05:00:00+00. This may indicate clock manipulation.', /after the day was closed/],
        ['PAY_WEEK_CLOSED: the pay week of this bucket (2026-12-14 20:00:00+00) is closed.', /pay week was already closed/],
        ['UNKNOWN_BADGE: "P109991"', /nobody has this ID/],
        [timeReason('2026-12-24T10:30:00Z'), /clock was wrong/],
        [timeReason('not a date'), /clock was wrong/],
        ['SCAN_IN_FUTURE: the scan time is ahead of the server clock', /clock was wrong/],
        ['TOO_MANY_SCANS_SAME_SECOND', /same second/],
        ['new row violates row-level security policy "Restrict scans of archived pickers" for table "bucket_records"', /no longer works here/],
        ['new row violates row-level security policy for table "bucket_records"', /permission/],
        ['OTHER_ORCHARD', /previous orchard/],
        ['some data is invalid or refers to something that no longer exists.', /did not accept it/],
    ];

    beforeAll(() => Promise.all([loadLocale('es'), loadLocale('fr')]).then(() => undefined));

    it.each(REFUSED)('%s', (reason, english) => {
        expect(reason).not.toBe('');
        const texts = (['en', 'es', 'fr'] as const).map(l => syncFailureReason(inLocale(l), reason, 'SCAN'));
        expect(texts[0]).toMatch(english);
        for (const text of texts) expect(text).not.toMatch(RAW);
        expect(new Set(texts).size).toBe(3);
    });

    // Una cubeta rechazada no se vuelve a enviar, y ninguna pantalla añade una de otro día
    it('never says to reopen the day or to add it', () => {
        for (const [reason] of REFUSED) expect(syncFailureReason(inLocale('en'), reason, 'SCAN')).not.toMatch(/reopen|add it|try again/i);
    });
});
