/**
 * La copia automática de Android llevaría a la cuenta personal de Google (o a otro
 * móvil) la sesión, la plantilla y el trabajo guardado sin conexión.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';

const MAIN = resolve(process.cwd(), 'android/app/src/main');
const parse = (file: string) => new DOMParser().parseFromString(readFileSync(resolve(MAIN, file), 'utf8'), 'application/xml');
const ANDROID = 'http://schemas.android.com/apk/res/android';

describe('Android backup', () => {
    const application = parse('AndroidManifest.xml').querySelector('application')!;

    it('the app data is not backed up', () => {
        expect(application.getAttributeNS(ANDROID, 'allowBackup')).toBe('false');
        // Android 11 y anteriores no leen dataExtractionRules
        expect(application.getAttributeNS(ANDROID, 'fullBackupContent')).toBe('false');
    });

    // Desde Android 12 allowBackup=false no impide el paso de móvil a móvil
    it.each(['cloud-backup', 'device-transfer'])('%s excludes every folder of the app', section => {
        expect(application.getAttributeNS(ANDROID, 'dataExtractionRules')).toBe('@xml/data_extraction_rules');
        const rules = parse('res/xml/data_extraction_rules.xml').querySelector(`data-extraction-rules > ${section}`)!;
        expect(rules.querySelectorAll('include')).toHaveLength(0);
        const excluded = [...rules.querySelectorAll('exclude')].map(e => `${e.getAttribute('domain')}:${e.getAttribute('path')}`);
        // Una sección vacía significa «cópialo todo»
        expect(excluded.sort()).toEqual([
            'database:.', 'device_database:.', 'device_file:.', 'device_root:.', 'device_sharedpref:.',
            'external:.', 'file:.', 'root:.', 'sharedpref:.',
        ]);
    });
});
