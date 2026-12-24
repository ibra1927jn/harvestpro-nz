// @vitest-environment node
/**
 * El build emite cada idioma como array de textos alineado con las claves inglesas
 * (scripts/i18n/compact-locales.mjs), y los de oficina aparte. Aquí se evalúa ese
 * código generado y se compara con los ficheros fuente: el diccionario que llega al
 * móvil es idéntico.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { normalizePath } from 'vite';
import { compactLocalesPlugin, compactLocaleSource, evaluateLocale, LOCALES, officeSource } from './compact-locales.mjs';
import { OFFICE_PAGES, officeKeys } from './office-texts.mjs';
import { allTranslations } from '../../src/i18n/locales/all';

const ROOT = join(__dirname, '..', '..');
const LOCALES_DIR = join(ROOT, 'src', 'i18n', 'locales');
type Dict = Record<string, string>;
type EnModule = { default: Dict; EN_KEYS: string[]; addOffice: unknown; onOffice: unknown };

/** Ejecuta un módulo ESM generado: `scope` es lo que importa, `result` lo que exporta */
function run(code: string, scope: Record<string, unknown>, result: string): unknown {
  const body = code
    .replace(/^import\{[^}]*\}from"[^"]+";/, '')
    .replace(/export function /g, 'function ')
    .replace('export const EN_KEYS=k;', '')
    .replace('export default d;', '');
  // Sin sentencias import/export sueltas (las palabras dentro de textos no cuentan)
  expect(body).not.toMatch(/(^|;)(import|export)[\s{]/);
  return new Function(...Object.keys(scope), `${body}${result}`)(...Object.values(scope));
}
const runEn = (code: string) => run(code, {}, 'return{default:d,EN_KEYS:k,addOffice,onOffice};') as EnModule;
const runOther = (code: string, en: EnModule) => run(code, { k: en.EN_KEYS, onOffice: en.onOffice }, 'return d;') as Dict;
const runOffice = (code: string, en: EnModule) => run(code, { addOffice: en.addOffice }, '');

const dicts = Object.fromEntries(LOCALES.map(l => [l, evaluateLocale(LOCALES_DIR, l)])) as Record<string, Dict>;
const enKeys = Object.keys(dicts.en);
const office = officeKeys(ROOT, enKeys);
const atStart = enKeys.filter(k => !office.includes(k));

describe('compact-locales', () => {
  it('evaluates the TS locale sources exactly like the app imports them', () => {
    for (const l of LOCALES) expect(dicts[l]).toEqual(allTranslations[l as keyof typeof allTranslations]);
  });

  it('the plugin serves every language and the office texts by their normalized Vite IDs', () => {
    const plugin = compactLocalesPlugin();
    plugin.configResolved({ root: ROOT });
    const load = (...path: string[]) => plugin.load(normalizePath(join(...path)));
    const en = runEn(load(LOCALES_DIR, 'en', 'index.ts')!.code);
    const others = LOCALES.filter(l => l !== 'en').map(l => {
      const { code } = load(LOCALES_DIR, l, 'index.ts')!;
      expect(code).toContain(`from${JSON.stringify(normalizePath(join(LOCALES_DIR, 'en', 'index.ts')))};`);
      return [l, runOther(code, en)] as const;
    });
    runOffice(load(ROOT, 'src', 'i18n', 'office.ts')!.code, en);
    expect(en.default).toEqual(dicts.en);
    for (const [l, dict] of others) expect(dict).toEqual(dicts[l]);

    expect(load(ROOT, 'src', 'other', 'es', 'index.ts')).toBeNull();
    expect(load(LOCALES_DIR, 'es', 'common.ts')).toBeNull();
    expect(load(LOCALES_DIR, 'zz', 'index.ts')).toBeNull();
  }, 60_000);

  it.each(LOCALES.filter(l => l !== 'en'))('the %s module does not repeat the keys', l => {
    const code = compactLocaleSource(l, dicts[l], enKeys, '/x', office);
    expect(code).not.toContain('"common.retry"');
    expect(code.length).toBeLessThan(JSON.stringify(dicts[l]).length - 30_000);
  });

  it('missing keys fall back (absent), extra keys are kept', () => {
    const en = runEn(compactLocaleSource('en', { 'a.one': 'one', 'a.two': 'two', 'o.x': 'x' }, ['a.one', 'a.two', 'o.x'], '/x', ['o.x']));
    const es = runOther(compactLocaleSource('es', { 'a.one': 'uno', 'z.extra': 'extra' }, ['a.one', 'a.two', 'o.x'], '/x', ['o.x']), en);
    runOffice(officeSource({ 'o.x': 'x' }, ['o.x'], '/x'), en);
    expect(es).toEqual({ 'a.one': 'uno', 'z.extra': 'extra' });
    expect(en.default).toEqual({ 'a.one': 'one', 'a.two': 'two', 'o.x': 'x' });
  });
});

// Los textos que solo usan las pantallas de oficina llegan con ellas (src/i18n/office.ts)
describe('office texts', () => {
  it('leaves out of the start of the app what only the office needs, and nothing a field screen asks for', () => {
    expect(office).toEqual(expect.arrayContaining(['hr.contracts.terminated', 'pay.week_range', 'mgr.unlink_confirm']));
    expect(office.length).toBeGreaterThan(900);
    // Pantallas de campo, avisos de la cola, errores del servidor y entrada: enteros en el arranque
    expect(office.filter(k => /^(login|runner|tl|sync|scanner|srverr|qc)\./.test(k))).toEqual([]);
    // Formadas en marcha: t(`leave.type.${x}`), t(`status.${x}`)…
    expect(office.filter(k => /^(leave\.type|status|chat\.priority|comms\.audience|account\.error)\./.test(k))).toEqual([]);
  });

  // t('x', { n }) no lleva escrito x_one ni x_other
  it('a count goes with the screens that ask for it', () => {
    expect(office).toEqual(expect.arrayContaining(['teams.leaders_one', 'teams.leaders_other']));
    expect(atStart).toEqual(expect.arrayContaining(['runner.toast.saved_one', 'runner.toast.saved_other']));
  });

  it('the app starts without them, and has every text once an office page is open', () => {
    const en = runEn(compactLocaleSource('en', dicts.en, enKeys, '/x', office));
    expect(Object.keys(en.default)).toEqual(atStart);
    const code = officeSource(dicts.en, office, '/x');
    runOffice(code, en);
    runOffice(code, en); // otra pantalla de oficina
    expect(en.default).toEqual(dicts.en);
  });

  it.each(LOCALES.filter(l => l !== 'en'))('%s: the same whether the language or the office page comes first', l => {
    const sources = { en: compactLocaleSource('en', dicts.en, enKeys, '/x', office), other: compactLocaleSource(l, dicts[l], enKeys, '/x', office), office: officeSource(dicts.en, office, '/x') };
    const a = runEn(sources.en);
    const languageFirst = runOther(sources.other, a);
    expect(Object.keys(languageFirst)).toEqual(atStart);
    runOffice(sources.office, a);
    const b = runEn(sources.en);
    runOffice(sources.office, b);
    expect(languageFirst).toEqual(dicts[l]);
    expect(runOther(sources.other, b)).toEqual(dicts[l]);
  });

  it.each(OFFICE_PAGES)('%s brings them, before anything else it imports', page => {
    expect(/^import .*$/m.exec(readFileSync(join(ROOT, page), 'utf8'))?.[0]).toBe("import '@/i18n/office';");
  });
});
