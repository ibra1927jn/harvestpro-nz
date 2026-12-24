/**
 * AnomalyCard — quién, cuándo, qué regla y por qué, en el idioma de quien mira.
 * El servidor manda la frase en inglés; las cifras van aparte (evidence).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { I18nProvider, loadLocale, setCurrentLocale, type Locale } from '@/i18n';
import type { Anomaly } from '@/services/fraud-detection.service';
import AnomalyCard from './AnomalyCard';

const base = { id: 'a1', pickerId: 'p1', pickerName: 'John Doe', severity: 'high' as const, timestamp: '2026-12-24T16:30:00Z' };
/** Como las manda detect-anomalies */
const FAST: Anomaly = {
    ...base, type: 'impossible_velocity', rule: 'elapsed_velocity', detail: '34 buckets in 95 min (21.5/hr). Physical max: 8/hr.',
    evidence: { buckets: 34, minutesWorked: 95, impliedRate: 21.5, maxPhysicalRate: 8, inGracePeriod: false },
};
const PEER: Anomaly = {
    ...base, type: 'peer_outlier', rule: 'peer_comparison', detail: '21.5 buckets/hr while row mates average 5.4/hr (4.0× faster).',
    evidence: { pickerRate: 21.5, rowAverage: 5.4, multiplier: 4, rowId: 'Row 12', rowPeers: ['Ben (5.4/hr)'] },
};
const NIGHT: Anomaly = {
    ...base, type: 'off_hours', rule: 'off_hours', detail: 'Scan at 05:30 am — outside shift window (6:00-19:00).',
    evidence: { scanTime: '2026-12-24T16:30:00.000Z', shiftStart: '6:00', shiftEnd: '19:00' },
};
const TWICE: Anomaly = {
    ...base, type: 'duplicate_proximity', rule: 'duplicate', detail: '3 buckets scanned less than 60s after the previous one',
    evidence: { repeats: 3, firstGapSeconds: 4, rowNumber: 12, windowSeconds: 60 },
};

const card = async (anomaly: Anomaly, locale: Locale = 'en', onViewProfile = vi.fn()) => {
    await loadLocale(locale);
    setCurrentLocale(locale);
    const { container } = render(<I18nProvider><AnomalyCard anomaly={anomaly} index={0} onViewProfile={onViewProfile} /></I18nProvider>);
    return { text: (container.textContent ?? '').replace(/\u00a0/g, ' '), onViewProfile };
};

describe('AnomalyCard', () => {
    afterEach(() => setCurrentLocale('en'));

    it('shows who, how serious and the way to the profile', async () => {
        const { onViewProfile } = await card(FAST);
        expect(screen.getByText(/^high risk$/i)).toBeTruthy();
        expect(screen.getByText('Inspect Profile & History')).toBeTruthy();
        fireEvent.click(screen.getByText('John Doe'));
        expect(onViewProfile).toHaveBeenCalledWith('p1');
    });

    it.each<[Locale, string, Anomaly, string]>([
        ['en', 'Impossible rate', FAST, '34 buckets in 95 min (21.5/hr). More than 8/hr is flagged.'],
        ['es', 'Ritmo imposible', FAST, '34 cubetas en 95 min (21.5/h). Se avisa si pasa de 8/h.'],
        ['fr', 'Rythme impossible', FAST, '34 seaux en 95 min (21.5/h). Alerte au-delà de 8/h.'],
        ['en', 'Peer outlier', PEER, '21.5 buckets/hr, 4 times the average of the others in row 12 (5.4/hr).'],
        ['es', 'Fuera de lo normal', PEER, '21.5 cubetas/h, 4 veces la media de los demás de la fila 12 (5.4/h).'],
        ['fr', 'Hors norme', PEER, '21.5 seaux/h, 4 fois la moyenne des autres du rang 12 (5.4/h).'],
        ['en', 'Off hours', NIGHT, 'Scan at 05:30, outside the usual hours (6:00 to 19:00).'],
        ['es', 'Fuera de horario', NIGHT, 'Escaneo a las 05:30, fuera del horario normal (6:00 a 19:00).'],
        ['fr', 'Hors horaires', NIGHT, 'Scan à 05:30, hors des horaires habituels (6:00 à 19:00).'],
        ['en', 'Duplicates', TWICE, '3 scans less than 60 s after the one before, for the same person (the first, 4 s after).'],
        ['es', 'Duplicados', TWICE, '3 escaneos a menos de 60 s del anterior, de la misma persona (el primero, a 4 s).'],
        ['fr', 'Doublons', TWICE, '3 scans moins de 60 s après le précédent, pour la même personne (le premier, 4 s après).'],
    ])('%s, %s: the rule by the name of its filter, and why', async (locale, rule, anomaly, why) => {
        const { text } = await card(anomaly, locale);
        expect(screen.getByText(rule)).toBeTruthy();
        expect(text).toContain(why);
        // Ni la frase del servidor ni los nombres internos de las cifras
        expect(text).not.toContain(anomaly.detail);
        expect(text).not.toMatch(/minutes worked|implied rate|picker rate|row average|scan time|gap seconds|Elapsed Time|Peer Check/);
    });

    it('says when it was in the warm-up, and one repeated scan in the singular', async () => {
        expect((await card({ ...FAST, evidence: { ...FAST.evidence, inGracePeriod: true } }, 'es')).text).toContain('8/h. Fue en el calentamiento (primeros 90 min).');
        expect((await card({ ...TWICE, evidence: { ...TWICE.evidence, repeats: 1 } }, 'es')).text).toContain('1 escaneo a menos de 60 s del anterior, de la misma persona (a 4 s).');
    });

    it('without the figures (an older function), what the server says', async () => {
        expect((await card({ ...FAST, evidence: {} }, 'es')).text).toContain(FAST.detail);
    });
});
