/**
 * Lo que dicen los documentos que la gente sigue. El manual mandaba a un jefe de equipo a la
 * consola del navegador y a la base de datos, con un teléfono sin rellenar, botones que no
 * existen y el salario mínimo de otro año; el guion de la demo enseñaba paneles quitados.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { NZ_MIN_WAGE_HISTORY } from '../src/services/harvestMetrics/pay';
import en from '../src/i18n/locales/en';
import es from '../src/i18n/locales/es';

const MANUAL = 'docs/MANUAL_OPERACIONES.md';
const DEMO = 'docs/DEMO_SCRIPT.md';
const linesOf = (file: string) => readFileSync(file, 'utf8').split('\n');

describe.each([MANUAL, DEMO, 'CONTRIBUTING.md', 'README.md'])('%s', file => {
  it('has no blank left to fill in', () => {
    expect(linesOf(file).filter(line => /\bX{2,}(?: X{2,})+\b|\bTODO\b|\bTBD\b/.test(line))).toEqual([]);
  });

  // Cambia cada 1 de abril: el número está en NZ_MIN_WAGE_HISTORY y en pantalla
  it('does not write the minimum wage by hand', () => {
    const wages = NZ_MIN_WAGE_HISTORY.map(({ rate }) => new RegExp(`(?<![\\d.])${rate.toFixed(2)}(?!\\d)`));
    const perHour = /\$\s?\d+(?:\.\d+)?(?: NZD)?\s?(?:\/|per |an |por |la )\s?(?:h|hr|hour|hora)\b/i;
    expect(linesOf(file).filter(line => perHour.test(line) || wages.some(wage => wage.test(line)))).toEqual([]);
  });
});

describe('names of screens and buttons', () => {
  const literal = (text: string) => text.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\w+\}/g, '\\d+');
  /** Los nombres del documento que no son un texto de la app. Con «…» al final basta con que empiece así */
  const notOnScreen = (file: string, quoted: RegExp, dict: Record<string, string>) => {
    const texts = Object.values(dict);
    const named = [...new Set(linesOf(file).map(line => line.trim()).join(' ').match(quoted) ?? [])];
    expect(named.length).toBeGreaterThan(10);
    return named.filter(name => !texts.some(text => new RegExp(`^${literal(text)}$`).test(name)
      || (name.endsWith('…') && text.replace(/\{\w+\}/g, '3').startsWith(name.slice(0, -1)))));
  };

  // Un nombre que cambia en la app y no aquí manda a la gente a un botón que no existe
  it('the manual: what goes in «» is on screen in Spanish', () => {
    expect(notOnScreen(MANUAL, /(?<=«)[^«»]+(?=»)/g, es)).toEqual([]);
  });

  it('the demo script: what goes in bold is on screen in English', () => {
    expect(notOnScreen(DEMO, /(?<=\*\*)\b[^*]+(?=\*\*)/g, en)).toEqual([]);
  });
});

it('the manual sends nobody to the browser console or to the database', () => {
  expect(linesOf(MANUAL).filter(line => /\bF12\b|consola|\bSQL\b|\bSELECT\b|Supabase/i.test(line))).toEqual([]);
});

// Llevaban a la carpeta de descargas de un ordenador, con su nombre de usuario
it('no document links to a file that is not here', () => {
  const files = ['README.md', 'CONTRIBUTING.md', ...['docs', 'docs/architecture', 'docs/legal']
    .flatMap(dir => readdirSync(dir).filter(f => f.endsWith('.md')).map(f => `${dir}/${f}`))];
  const broken = files.flatMap(file => [...readFileSync(file, 'utf8').matchAll(/\]\((?!https?:|mailto:|#)([^)#\s]+)/g)]
    .filter(([, target]) => !existsSync(path.join(path.dirname(file), target))).map(([, target]) => `${file}: ${target}`));
  expect(broken).toEqual([]);
});
