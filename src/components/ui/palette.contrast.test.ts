/**
 * Se lee a pleno sol y en modo oscuro: contraste de los textos sobre sus fondos
 * con los colores reales del tema (tailwind.config + tailwind.dark).
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { describe, it, expect } from 'vitest';

type Shades = Record<string, string | Record<string, string>>;
interface Theme { textColor: Shades; backgroundColor: Shades }

const require = createRequire(import.meta.url);
const resolveConfig = require('tailwindcss/resolveConfig') as (c: unknown) => { theme: Theme };
const load = (file: string) => import(/* @vite-ignore */ path.resolve(__dirname, '../../..', file)) as Promise<Record<string, unknown>>;
const darkVars = (await load('tailwind.dark.js')).darkVars as Record<string, string>;
const { theme } = resolveConfig((await load('tailwind.config.js')).default);

/** Canales de `#rrggbb` o de `rgb(var(--x, claro) / <alpha-value>)`, en claro u oscuro */
function channels(value: string, dark: boolean): number[] {
  const hex = /^#([0-9a-f]{3,6})$/i.exec(value);
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map(c => c + c).join('') : hex[1];
    return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
  }
  const swap = /^rgb\(var\((--[\w-]+), ([\d ]+)\)/.exec(value);
  if (!swap) throw new Error(`Color sin leer: ${value}`);
  return (dark ? darkVars[swap[1]] : swap[2]).split(' ').map(Number);
}
const pick = (set: Shades, name: string) => {
  const direct = set[name];
  if (typeof direct === 'string') return direct;
  const [family, shade] = [name.slice(0, name.lastIndexOf('-')), name.slice(name.lastIndexOf('-') + 1)];
  return (set[family] as Record<string, string>)[shade];
};
const lum = (c: number[]) => {
  const [r, g, b] = c.map(v => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
function contrast(text: string, bg: string, dark: boolean): number {
  const [a, b] = [lum(channels(pick(theme.textColor, text), dark)), lum(channels(pick(theme.backgroundColor, bg), dark))];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const FAMILIES = ['red', 'orange', 'amber', 'green', 'emerald', 'teal', 'sky', 'blue', 'indigo', 'violet', 'purple', 'rose'];

describe('dark mode can be read', () => {
  it.each(['white', 'slate-50', 'slate-100', 'slate-200', 'background-light'])('grey texts on bg-%s', bg => {
    const texts = ['text-main', 'text-sub', 'text-muted', 'primary', 'slate-400', 'slate-500', 'slate-600', 'slate-700', 'slate-800', 'slate-900'];
    const low = texts.filter(t => contrast(t, bg, true) < (bg === 'slate-200' ? 4 : 4.5));
    expect(low).toEqual([]);
  });

  it.each(FAMILIES)('%s texts on its own tint and on a card', family => {
    const low = [500, 600, 700, 800, 900].flatMap(shade => ['white', `${family}-50`, `${family}-100`]
      .filter(bg => contrast(`${family}-${shade}`, bg, true) < 4.5).map(bg => `${shade} on ${bg}`));
    expect(low).toEqual([]);
  });

  it('white cards with opacity follow the same variable (they stayed white with light text)', () => {
    expect(theme.backgroundColor.white).toContain('<alpha-value>');
    expect(lum(channels(pick(theme.backgroundColor, 'white'), true))).toBeLessThan(0.05);
  });

  // El plugin de formularios pinta la casilla recién marcada con su «color», y el visto es blanco
  it('the white tick of a ticked box can be seen, also on the one just tapped', () => {
    const css = readFileSync(path.resolve(__dirname, '../../index.css'), 'utf8');
    const color = ['input:checked', 'input,'].map(who => new RegExp(`\\n\\.dark ${who}[^}]*?\\scolor: (#[0-9a-f]{6});`).exec(css)?.[1]).find(Boolean) ?? '';
    expect(1.05 / (lum(channels(color, true)) + 0.05)).toBeGreaterThanOrEqual(3);
  });
});

describe('light mode can be read in the sun', () => {
  it.each(['white', 'slate-50', 'slate-100'])('secondary text on bg-%s', bg => {
    expect(contrast('text-muted', bg, false)).toBeGreaterThanOrEqual(4.5);
    expect(contrast('slate-600', bg, false)).toBeGreaterThanOrEqual(4.5);
  });

  it('light colours stay the ones of the theme', () => {
    expect(channels(pick(theme.textColor, 'slate-800'), false)).toEqual([30, 41, 59]);
    expect(channels(pick(theme.backgroundColor, 'red-50'), false)).toEqual([254, 242, 242]);
  });
});
