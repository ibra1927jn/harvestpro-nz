import { describe, it, expect } from 'vitest';
import { escapeCsvCell, escapeHtml } from './escape';

describe('escapeHtml', () => {
    it('neutralises tags, attributes and entities', () => {
        expect(escapeHtml(`<img src=x onerror="a('b')">&`))
            .toBe('&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;');
    });

    it('accepts empty values and numbers', () => {
        expect(escapeHtml(null)).toBe('');
        expect(escapeHtml(undefined)).toBe('');
        expect(escapeHtml(7)).toBe('7');
    });

    it('leaves names with accents and macrons alone', () => {
        expect(escapeHtml('José Tūhoe')).toBe('José Tūhoe');
    });
});

describe('escapeCsvCell', () => {
    it.each(['=1+1', '+1', '-1', '@SUM(A1)', '\t=1', '\r=1'])('never starts a cell like a formula: %j', (evil) => {
        expect(escapeCsvCell(evil).replace(/^"/, '').startsWith("'")).toBe(true);
    });

    it('quotes commas, quotes and line breaks so the row keeps its columns', () => {
        expect(escapeCsvCell('Smith, "Al"')).toBe('"Smith, ""Al"""');
        expect(escapeCsvCell('a\nb')).toBe('"a\nb"');
    });

    it('does both when a formula also has commas', () => {
        expect(escapeCsvCell('=HYPERLINK("http://x","y")')).toBe(`"'=HYPERLINK(""http://x"",""y"")"`);
    });

    it('keeps real numbers as numbers, negatives included', () => {
        expect(escapeCsvCell(-12.5)).toBe('-12.5');
        expect(escapeCsvCell(0)).toBe('0');
    });

    it('turns missing values into empty cells', () => {
        expect(escapeCsvCell(undefined)).toBe('');
        expect(escapeCsvCell(null)).toBe('');
    });
});
