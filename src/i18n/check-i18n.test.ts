// @vitest-environment node
/**
 * Guardia de traducciones (scripts/i18n/check-i18n.mjs): la lógica con ejemplos
 * pequeños y, al final, el repo real (claves, placeholders y textos sin t()).
 */
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import {
    extractDictFromSource, compareLocales, extractUsedKeys, findHardcoded, isUserText,
    loadAllowlist, runChecks, failures, hasText, retiredWords, BASELINE_FILE,
} from '../../scripts/i18n/check-i18n.mjs';

const allow = { exact: new Set<string>(['N/A']), words: ['HarvestPro', 'NZD', 'kg'], ignoreFiles: [] };

describe('locale comparison', () => {
    it('reads the keys of a locale file, and counts spreads that hide missing keys', () => {
        const r = extractDictFromSource(`const x = { ...en, 'a.b': 'Hola', "c.d": \`Adiós\`, notAKey: 'x' };`);
        expect(r.dict).toEqual({ 'a.b': 'Hola', 'c.d': 'Adiós' });
        expect(r.spreads).toBe(1);
    });

    it('reports keys missing or extra vs English and placeholder mismatches', () => {
        const r = compareLocales({
            en: { 'a.one': '{n} bins', 'a.two': 'Row {row}', 'a.three': 'Hi' },
            es: { 'a.one': '{n} bins', 'a.two': 'Hilera {fila}', 'a.extra': 'x' },
        });
        expect(r.missing.es).toEqual(['a.three']);
        expect(r.extra.es).toEqual(['a.extra']);
        expect(r.placeholderMismatch).toEqual([{ lang: 'es', key: 'a.two', expected: '{row}', actual: '{fila}' }]);
    });
});

describe('one word for each thing', () => {
    it('reports a retired word or a plural in brackets, with the one to use', () => {
        const say = (lang: string, texts: Record<string, string>) => retiredWords({ [lang]: texts }).map(w => `${w.key}: ${w.word} -> ${w.use}`);
        expect(say('es', { 'a.a': 'Hileras de tu equipo', 'a.b': 'Mensaje al TL', 'a.c': 'Filas: {runners}', 'a.d': 'El título' }))
            .toEqual(['a.a: Hileras -> fila', 'a.b: TL -> jefe de equipo']);
        expect(say('fr', { 'a.a': 'Modifiable dans Réglages', 'a.b': 'dans les réglages du téléphone', 'a.c': 'de ton équipe', 'a.d': 'bâton' }))
            .toEqual(['a.a: Réglages -> Paramètres', 'a.c: ton -> votre']);
        expect(say('en', { 'a.a': '{n} bucket(s)', 'a.b': 'Wage Shield' }))
            .toEqual(['a.a: t(s) -> x_one + x_other', 'a.b: Wage Shield -> top-up']);
    });

    it('the code on the phone has one name, there is one word for signal, and no long dashes', () => {
        const words = (lang: string, ...texts: string[]) => retiredWords({ [lang]: Object.fromEntries(texts.map((text, i) => [`a.${i}`, text])) }).map(w => w.word);
        expect(words('fr', 'Double authentification requise', 'Vérification en deux étapes (2FA)')).toEqual(['Double authentification']);
        expect(words('es', 'Restablecer el 2FA', 'Cuando haya cobertura', 'Restablecer la 2FA', 'Cuando haya señal')).toEqual(['el 2FA', 'cobertura']);
        expect(['en', 'es', 'fr'].flatMap(lang => words(lang, 'Bin 7 — 3'))).toEqual(['—', '—', '—']);
    });

    it('leaves the privacy notice to the lawyer', () => {
        expect(retiredWords({ es: { 'privacy.section4.body': 'Su gerente de huerto' } })).toEqual([]);
    });
});

describe('keys used in code', () => {
    it('finds t("…") keys and dynamic t(`prefix.${x}`) prefixes, ignoring non-key strings', () => {
        const r = extractUsedKeys(`
            const a = t('runner.scan.title');
            const b = t(\`nav.\${tab}\`);
            const c = t('Not a key');
            const d = translate('sync.banner.offline', { n: 2 });`, 'x.tsx');
        expect(r.keys.map((k) => k.key)).toEqual(['runner.scan.title', 'sync.banner.offline']);
        expect(r.dynamic.map((d) => d.prefix)).toEqual(['nav.']);
    });

    it('finds both keys of t(ready ? "…" : "…")', () => {
        const r = extractUsedKeys(`t(busy ? 'common.loading' : ok ? 'common.save' : \`status.\${s}\`)`, 'x.tsx');
        expect(r.keys.map((k) => k.key)).toEqual(['common.loading', 'common.save']);
        expect(r.dynamic.map((d) => d.prefix)).toEqual(['status.']);
    });

    it('a count asks for the pair: t("a.people", { n }) needs a.people_one and a.people_other', () => {
        const both = { 'a.people_one': '{n} person', 'a.people_other': '{n} people' };
        expect(hasText(both, 'a.people')).toBe(true);
        expect(hasText({ 'a.people_one': '{n} person' }, 'a.people')).toBe(false);
        expect(hasText(both, 'a.people_one')).toBe(true);
        expect(hasText(both, 'a.other')).toBe(false);
    });
});

describe('hard-coded user-visible strings', () => {
    const find = (src: string) => findHardcoded(src, 'src/components/X.tsx', allow).map((f) => `${f.kind}:${f.text}`);

    it('flags JSX text, text attributes, toasts and screen-reader announcements', () => {
        expect(find(`
            const X = () => {
                showToast('Saved offline', 'success');
                announce(\`Scanned \${code}.\`);
                setError('Could not save');
                return <div aria-label="Close panel" title={busy ? 'Saving…' : 'Save'}>
                    Today {n} buckets {ok && 'Done'}
                </div>;
            };`)).toEqual([
            'call:showToast:Saved offline',
            'call:announce:Scanned .',
            'call:setError:Could not save',
            'attr:aria-label:Close panel',
            'attr:title:Saving…',
            'attr:title:Save',
            'jsx-text:Today',
            'jsx-text:buckets',
            'jsx-expr:Done',
        ]);
    });

    it('does not flag translated text, code-like strings, brands/units or i18n-ignore lines', () => {
        expect(find(`
            const X = () => <div className="flex gap-2" aria-label={t('a.b')} data-testid="row-card">
                {t('runner.title')} — {n} kg
                <span title="HarvestPro">NZD</span>
                <b>{status === 'pending' ? t('x.y') : 'error_code'}</b>
                {/* i18n-ignore */}
                <i>Debug only</i>
                <i>N/A</i>
            </div>;`)).toEqual([]);
    });

    it('skips a label that only backs up its labelKey, but not a bare label', () => {
        expect(find(`
            const NAV = [
                { id: 'a', label: 'Dashboard', labelKey: 'nav.dashboard' },
                { id: 'b', label: 'History' },
            ];`)).toEqual(['prop:label:History']);
    });

    // «Sin conexión a internet» salía del gateway en español, y una fila sin variedad era «Desconocida» en los tres idiomas
    it('flags the sentences of a service and the words for what is missing, not what goes to the log or to an error', () => {
        const inService = (src: string) => findHardcoded(src, 'src/services/x.service.ts', allow).map((f) => `${f.kind}:${f.text}`);
        expect(inService(`
            export function stateOf(week: Week, who = 'Somebody') {
                if (!week.closed) return 'Draft, the figures may change';
                logger.warn(\`[Pay] Week \${week.id} not read\`, { reason: 'No answer yet' });
                if (!week.id) throw new Error('No week to close');
                return { title: \`Contract of \${who}\`, reason: week.why || 'Rejected', status: 'in_progress', zone: \`Row \${week.row}\` };
            }
            const pending = () => 'Not paid yet';
            const variety = row.variety ?? 'Unknown';`)).toEqual([
            'default:Somebody',
            'return:Draft, the figures may change',
            'prop:title:Contract of',
            'fallback:Rejected',
            'return:Not paid yet',
            'fallback:Unknown',
        ]);
        expect(find(`const X = ({ label = 'Target' }) => <p>{label}{name || 'Orchard'}</p>;`)).toEqual(['jsx-expr:Orchard', 'default:Target']);
    });

    it('treats words, not punctuation or numbers, as user text', () => {
        expect(isUserText('  12:30 · 4 / 5 ', allow)).toBe(false);
        expect(isUserText('row_assignments', allow)).toBe(false);
        expect(isUserText('HarvestPro NZD', allow)).toBe(false);
        expect(isUserText('HarvestPro rocks', allow)).toBe(true);
        expect(isUserText('Hoy', allow)).toBe(true);
    });

    it('loads the repo allowlist', () => {
        expect(loadAllowlist().words).toContain('KiwiSaver');
    });
});

describe('this repository', () => {
    // Si falla: añade la clave en todos los locales, o usa t() en vez de texto a mano
    // (node scripts/i18n/check-i18n.mjs --list <archivo> enseña cuáles).
    it('has every key in every locale, matching placeholders and no new hard-coded text', () => {
        const baseline = JSON.parse(readFileSync(BASELINE_FILE, 'utf8')) as Record<string, number>;
        const r = runChecks({ baseline });
        expect(failures(r)).toEqual([]);
        expect(r.languages).toEqual(['en', 'es', 'fr']);
    }, 60_000);
});
