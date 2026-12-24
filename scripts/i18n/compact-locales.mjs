/**
 * compact-locales — en el build, cada idioma se emite como un array de textos en
 * el orden de las claves inglesas, sin repetir las 1600+ claves en todos los idiomas.
 * Las claves van una sola vez, en el diccionario inglés (bundle principal).
 *
 * Ahorra ~37 KB sin comprimir por idioma (también en el precache del service
 * worker) y algo de gzip en cada chunk de idioma. El resultado es el mismo
 * objeto clave → texto: lo comprueba scripts/i18n/compact-locales.test.ts
 * comparando con los ficheros fuente. En dev y en los tests se usa el TS original.
 *
 * Los textos que solo usa la oficina (office-texts.mjs, casi la mitad) no van en el
 * arranque de los móviles: los trae src/i18n/office.ts con esas pantallas.
 */
import { buildSync } from 'esbuild';
import { join } from 'node:path';
import { normalizePath } from 'vite';
import { officeKeys } from './office-texts.mjs';

export const LOCALES = ['en', 'es', 'fr'];

/** Evalúa src/i18n/locales/<lang>/index.ts (con sus imports) → { clave: texto }. */
export function evaluateLocale(localesDir, lang) {
  const out = buildSync({
    entryPoints: [join(localesDir, lang, 'index.ts')],
    bundle: true,
    format: 'cjs',
    platform: 'neutral',
    write: false,
    logLevel: 'silent',
  });
  const module = { exports: {} };
  new Function('module', 'exports', out.outputFiles[0].text)(module, module.exports);
  const dict = module.exports.default;
  if (!dict || typeof dict !== 'object') throw new Error(`compact-locales: ${lang} no exporta un diccionario`);
  return dict;
}

const ZIP = 'const z=(d,k,v)=>{for(let i=0;i<k.length;i++)if(v[i]!==null)d[k[i]]=v[i]};const d={};z(d,k,v);';

/**
 * Código JS del módulo de un idioma. `office`: claves que llegan después, con la
 * primera pantalla de oficina (officeSource).
 * - en: exporta EN_KEYS (orden de referencia) y el diccionario.
 * - resto: importa EN_KEYS del módulo inglés; textos alineados (null = falta → fallback inglés);
 *   claves que no existan en inglés (no debería haber: check-i18n lo impide) van aparte.
 */
export function compactLocaleSource(lang, dict, enKeys, enModuleId, office = []) {
  const later = new Set(office);
  const mainKeys = enKeys.filter(key => !later.has(key));
  const values = keys => JSON.stringify(keys.map(key => (Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : null)));
  if (lang === 'en') {
    return (
      `const k=${JSON.stringify(mainKeys)};const v=${values(mainKeys)};${ZIP}` +
      'let o;const w=[];' +
      'export function addOffice(k,v){if(o)return;o=k;z(d,k,v);w.forEach(f=>f(k))};' +
      'export function onOffice(f){if(o)f(o);else w.push(f)};' +
      'export const EN_KEYS=k;export default d;'
    );
  }
  const enSet = new Set(enKeys);
  const extra = Object.fromEntries(Object.entries(dict).filter(([key]) => !enSet.has(key)));
  return (
    `import{EN_KEYS as k,onOffice}from${JSON.stringify(enModuleId)};const v=${values(mainKeys)};${ZIP}` +
    `const x=${values(office)};onOffice(k=>z(d,k,x));Object.assign(d,${JSON.stringify(extra)});export default d;`
  );
}

/** Código JS de src/i18n/office.ts: añade al inglés (y al idioma cargado) los textos de oficina */
export function officeSource(enDict, office, enModuleId) {
  return (
    `import{addOffice}from${JSON.stringify(enModuleId)};` +
    `addOffice(${JSON.stringify(office)},${JSON.stringify(office.map(key => enDict[key]))});`
  );
}

/** Plugin de Vite (solo build). */
export function compactLocalesPlugin() {
  let root = '';
  let localesDir = '';
  let cache = null;
  const build = () => {
    if (cache) return cache;
    const dicts = Object.fromEntries(LOCALES.map(l => [l, evaluateLocale(localesDir, l)]));
    const enKeys = Object.keys(dicts.en);
    cache = { dicts, enKeys, office: officeKeys(root, enKeys) };
    return cache;
  };
  return {
    name: 'compact-locales',
    apply: 'build',
    enforce: 'pre',
    configResolved(cfg) {
      root = cfg.root;
      localesDir = normalizePath(join(cfg.root, 'src', 'i18n', 'locales'));
    },
    load(id) {
      const moduleId = normalizePath(id);
      const enModuleId = `${localesDir}/en/index.ts`;
      if (moduleId === normalizePath(join(root, 'src', 'i18n', 'office.ts'))) {
        const { dicts, office } = build();
        // Sin efectos a la vista, Rollup la quitaría: solo registra textos
        return { code: officeSource(dicts.en, office, enModuleId), map: null, moduleSideEffects: true };
      }
      const m = moduleId.startsWith(`${localesDir}/`) && /\/([a-z]{2})\/index\.ts$/.exec(moduleId);
      if (!m || !LOCALES.includes(m[1]) || moduleId !== `${localesDir}/${m[1]}/index.ts`) return null;
      const { dicts, enKeys, office } = build();
      return { code: compactLocaleSource(m[1], dicts[m[1]], enKeys, enModuleId, office), map: null };
    },
  };
}
