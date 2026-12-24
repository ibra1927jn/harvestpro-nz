/**
 * Paleta del modo oscuro: cada tono claro del tema se cambia por una variable
 * CSS con el color de siempre por defecto y otro valor bajo `.dark`.
 * Va por USO (texto, fondo, borde): el mismo tono sirve de texto y de botón
 * lleno, y al hacerlo aquí valen también las variantes (`/50`, `hover:`, degradados).
 */
import palette from 'tailwindcss/colors';

const CARD = '#1e293b';
const FAMILIES = [
    'red', 'orange', 'amber', 'yellow', 'green', 'emerald', 'teal', 'sky',
    'blue', 'indigo', 'violet', 'purple', 'pink', 'rose',
];
const GREYS = ['slate', 'gray'];

const channels = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const mix = (hex, share) => channels(hex).map((c, i) => Math.round(c * share + channels(CARD)[i] * (1 - share))).join(' ');
const rgb = hex => channels(hex).join(' ');

/** Variables que se escriben bajo `.dark` */
const darkVars = {
    // Superficies: tarjeta, fila, chip, borde
    '--d-card': rgb(CARD),
    '--d-page': rgb('#0f172a'),
    '--d-g1': rgb('#243044'),
    '--d-g2': rgb('#2c3a50'),
    '--d-g3': rgb('#3b4a61'),
    '--d-g4': rgb('#4b5b73'),
    // Textos grises, del más tenue al título
    '--d-t4': rgb('#a3b1c4'),
    '--d-t5': rgb('#b0bccc'),
    '--d-t6': rgb('#c3cedb'),
    '--d-t7': rgb('#d5dde7'),
    '--d-t8': rgb('#e2e8f0'),
    '--d-t9': rgb('#f1f5f9'),
};
for (const f of FAMILIES) {
    darkVars[`--d-${f}1`] = mix(palette[f][500], 0.14);
    darkVars[`--d-${f}2`] = mix(palette[f][500], 0.22);
    darkVars[`--d-${f}3`] = mix(palette[f][500], 0.36);
    darkVars[`--d-${f}t`] = rgb(palette[f][300]);
    darkVars[`--d-${f}s`] = rgb(palette[f][200]);
}

const swap = (name, light) => `rgb(var(--d-${name}, ${rgb(light)}) / <alpha-value>)`;
const map = (names, make) => Object.fromEntries(names.map(n => [n, make(n)]));

/** Fondos claros (también en degradados) */
const surface = {
    white: swap('card', '#ffffff'),
    'surface-white': swap('card', '#ffffff'),
    'background-light': swap('page', '#f8fafc'),
    'primary-light': swap('indigo1', '#eef2ff'),
    'lilac-50': swap('purple1', '#faf5ff'),
    ...map(GREYS, g => ({
        50: swap('g1', palette[g][50]), 100: swap('g2', palette[g][100]),
        200: swap('g3', palette[g][200]), 300: swap('g4', palette[g][300]),
    })),
    ...map(FAMILIES, f => ({
        50: swap(`${f}1`, palette[f][50]), 100: swap(`${f}2`, palette[f][100]), 200: swap(`${f}3`, palette[f][200]),
    })),
};

const text = {
    'text-main': swap('t9', '#0f172a'),
    'text-sub': swap('t6', '#475569'),
    'text-muted': swap('t4', '#5b6b82'),
    primary: swap('indigot', '#4338ca'),
    'primary-vibrant': swap('indigot', '#6366f1'),
    'lilac-dark': swap('purplet', '#7c3aed'),
    ...map(GREYS, g => ({
        400: swap('t4', palette[g][400]), 500: swap('t5', palette[g][500]), 600: swap('t6', palette[g][600]),
        700: swap('t7', palette[g][700]), 800: swap('t8', palette[g][800]), 900: swap('t9', palette[g][900]),
    })),
    ...map(FAMILIES, f => ({
        500: swap(`${f}t`, palette[f][500]), 600: swap(`${f}t`, palette[f][600]), 700: swap(`${f}t`, palette[f][700]),
        800: swap(`${f}s`, palette[f][800]), 900: swap(`${f}s`, palette[f][900]),
    })),
};

const border = {
    white: swap('g3', '#ffffff'),
    'border-light': swap('g3', '#e2e8f0'),
    'border-subtle': swap('g2', '#f1f5f9'),
    'primary-light': swap('indigo3', '#eef2ff'),
    ...map(GREYS, g => ({
        100: swap('g2', palette[g][100]), 200: swap('g3', palette[g][200]), 300: swap('g4', palette[g][300]),
    })),
    ...map(FAMILIES, f => ({
        100: swap(`${f}3`, palette[f][100]), 200: swap(`${f}3`, palette[f][200]), 300: swap(`${f}3`, palette[f][300]),
    })),
};

export { darkVars, surface, text, border };
