/**
 * office-texts — qué textos solo hacen falta en las pantallas de oficina.
 *
 * Se mira qué ficheros alcanza la app sin pasar por esas páginas. Un texto es «de
 * oficina» si su clave aparece en los ficheros de oficina y en ninguno de los otros,
 * ni entera ni por su principio o su final (t(`qc.crit.${id}`), `${x}_hint`). En la
 * duda se queda en el arranque: nadie puede ver una clave en vez de un texto.
 */
import { buildSync } from 'esbuild';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Cada una importa '@/i18n/office' lo primero (lo comprueba compact-locales.test.ts) */
export const OFFICE_PAGES = ['Manager', 'Admin', 'HHRR', 'Payroll', 'LogisticsDept', 'OnboardingPage']
  .map(page => `src/pages/${page}.tsx`);

/** Ficheros de src que alcanza cada uno → lo que importa, también con import() */
function importGraph(root) {
  const { metafile } = buildSync({
    absWorkingDir: root,
    entryPoints: ['src/index.tsx'],
    bundle: true,
    splitting: true,
    format: 'esm',
    outdir: 'unused',
    write: false,
    metafile: true,
    packages: 'external',
    external: ['virtual:*'],
    loader: { '.png': 'empty', '.svg': 'empty', '.woff2': 'empty', '.css': 'empty' },
    logLevel: 'silent',
  });
  return metafile.inputs;
}

function reachable(graph, start, stop = []) {
  const seen = new Set();
  const pending = [...start];
  while (pending.length > 0) {
    const file = pending.pop();
    if (seen.has(file) || stop.includes(file) || !graph[file]) continue;
    seen.add(file);
    pending.push(...graph[file].imports.map(i => i.path));
  }
  return [...seen].filter(f => f.startsWith('src/') && !f.startsWith('src/i18n/locales/'));
}

/** Las formas de un recuento las pone t(): en el código está la clave sin ellas */
const PLURAL = /_(one|other)$/;

/** ¿Puede este código pedir esa clave? */
function usedBy(root, files) {
  const code = files.map(f => readFileSync(join(root, f), 'utf8')).join('\n');
  const words = new Set(code.match(/[\w.-]+/g));
  const starts = [...code.matchAll(/[`'"]([\w-]+\.[\w.-]*)(?:\$\{|['"`]\s*\+|['"`])/g)].map(m => m[1])
    .filter(s => /[._-]$/.test(s) || code.includes(`${s}\${`));
  const ends = [...code.matchAll(/\}([._][\w.-]+)`/g)].map(m => m[1]).filter(e => !PLURAL.test(e));
  return key => words.has(key) || words.has(key.replace(PLURAL, '')) || starts.some(s => key.startsWith(s)) || ends.some(e => key.endsWith(e));
}

export function officeKeys(root, keys) {
  const graph = importGraph(root);
  const field = reachable(graph, ['src/index.tsx'], OFFICE_PAGES);
  const office = reachable(graph, OFFICE_PAGES).filter(f => !field.includes(f));
  const inField = usedBy(root, field);
  const inOffice = usedBy(root, office);
  return keys.filter(k => inOffice(k) && !inField(k));
}
