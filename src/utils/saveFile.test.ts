/**
 * saveFile: descarga normal en el navegador; en la app de Android falla en vez de
 * fingir (el WebView ignora los enlaces de descarga sin dar error).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canSaveFiles, saveFile } from './saveFile';

const inAndroidApp = () => vi.stubGlobal('Capacitor', { isNativePlatform: () => true });

describe('saveFile', () => {
    let clicked: string[];
    beforeEach(() => {
        clicked = [];
        URL.createObjectURL = vi.fn(() => 'blob:x');
        URL.revokeObjectURL = vi.fn();
        vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { clicked.push(this.download); });
    });
    afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

    it('downloads the file in a browser', () => {
        expect(canSaveFiles()).toBe(true);
        saveFile('a,b', 'week.csv', 'text/csv');
        expect(clicked).toEqual(['week.csv']);
        expect(document.querySelector('a[download]')).toBeNull();
    });

    it('fails in the Android app, where nothing would be saved', () => {
        inAndroidApp();
        expect(canSaveFiles()).toBe(false);
        expect(() => saveFile('a,b', 'week.csv', 'text/csv')).toThrow();
        expect(clicked).toEqual([]);
    });

    it('no screen builds its own download link', () => {
        const SRC = resolve(process.cwd(), 'src');
        const own = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
            .filter(f => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.endsWith(join('utils', 'saveFile.ts')))
            .filter(f => /\.download\s*=|setAttribute\('download'/.test(readFileSync(join(SRC, f), 'utf8')));
        expect(own).toEqual([]);
    });
});
