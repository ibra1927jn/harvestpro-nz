/**
 * Tests for i18n module — translation system (402 lines)
 */
import { describe, it, expect } from 'vitest';

import { SUPPORTED_LOCALES } from './index';

describe('i18n module', () => {
  describe('SUPPORTED_LOCALES', () => {
    it('supports English', () => {
      const en = SUPPORTED_LOCALES.find(l => l.code === 'en');
      expect(en).toBeDefined();
      expect(en!.label).toBe('English');
    });

    it('supports Spanish', () => {
      const es = SUPPORTED_LOCALES.find(l => l.code === 'es');
      expect(es).toBeDefined();
      expect(es!.nativeName).toBe('Español');
    });

    it('supports French', () => {
      const fr = SUPPORTED_LOCALES.find(l => l.code === 'fr');
      expect(fr).toBeDefined();
      expect(fr!.label).toBe('French');
      expect(fr!.nativeName).toBe('Français');
      expect(fr!.flag).toBe('🇫🇷');
    });

    it('has exactly 3 locales', () => {
      expect(SUPPORTED_LOCALES.map(l => l.code)).toEqual(['en', 'es', 'fr']);
    });

    it('all locales have required fields', () => {
      SUPPORTED_LOCALES.forEach(locale => {
        expect(locale.code).toBeDefined();
        expect(locale.label).toBeDefined();
        expect(locale.nativeName).toBeDefined();
        expect(locale.flag).toBeDefined();
      });
    });
  });
});

describe('interpolate / translate', () => {
  it('replaces every {placeholder} it is given and leaves the others', async () => {
    const { interpolate } = await import('./index');
    expect(interpolate('{n} of {total} — {n}', { n: 3, total: 10 })).toBe('3 of 10 — 3');
    expect(interpolate('Row {row}', {})).toBe('Row {row}');
    expect(interpolate('$5', undefined)).toBe('$5');
  });

  it('translate() outside React follows the current app language, falling back to English', async () => {
    const { translate, setCurrentLocale } = await import('./index');
    const { translations } = await import('./locales/all');
    setCurrentLocale('es');
    try {
      expect(translate('common.retry')).toBe(translations.es['common.retry']);
      expect(translate('assignModal.title', { row: 7 })).toBe(translations.es['assignModal.title'].replace('{row}', '7'));
      expect(translate('assignModal.title', { row: 7 })).not.toContain('{row}');
      expect(translate('no.such.key')).toBe('no.such.key');
    } finally {
      setCurrentLocale('en');
    }
    expect(translate('common.retry')).toBe('Retry');
  });
});

// «1 cueilleurs» y «Saved 1 Bucket(s)» se leían en pantalla
describe('counts', () => {
  const forms = async (key: string, locale: 'en' | 'es' | 'fr') => {
    const { translate, loadLocale } = await import('./index');
    await loadLocale(locale);
    return [0, 1, 2].map(n => translate(key, { n }, locale));
  };

  it('one has its own form; in French so has zero', async () => {
    expect(await forms('teams.members_count', 'en')).toEqual(['0 members', '1 member', '2 members']);
    expect(await forms('teams.members_count', 'es')).toEqual(['0 miembros', '1 miembro', '2 miembros']);
    expect(await forms('teams.members_count', 'fr')).toEqual(['0 membre', '1 membre', '2 membres']);
  });

  it('a key with its own text is left alone, and an unknown one is still returned as it is', async () => {
    const { translate } = await import('./index');
    expect(translate('runner.row_n', { n: 1 }, 'en')).toBe('Row 1');
    expect(translate('no.such.key', { n: 1 }, 'en')).toBe('no.such.key');
  });

  it('no text writes the plural in brackets: bucket(s), cubeta(s), seau(x)', async () => {
    const { allTranslations } = await import('./locales/all');
    const bracketed = Object.entries(allTranslations).flatMap(([locale, texts]) =>
      Object.entries(texts).filter(([, text]) => /\p{L}\((s|es|x|e|a|n)\)/u.test(text)).map(([key]) => `${locale} ${key}`));
    expect(bracketed).toEqual([]);
  });
});
