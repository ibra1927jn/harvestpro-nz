/**
 * Android niega sin preguntar un permiso que el manifiesto no declara, y la app mandaba
 * a unos ajustes del móvil donde ese permiso no sale.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const manifest = new DOMParser().parseFromString(
    readFileSync(resolve(process.cwd(), 'android/app/src/main/AndroidManifest.xml'), 'utf8'), 'application/xml');
const ANDROID = 'http://schemas.android.com/apk/res/android';
const names = (tag: string) => [...manifest.querySelectorAll(tag)].map(e => e.getAttributeNS(ANDROID, 'name'));

describe('Android permissions', () => {
    // Capacitor pide los dos juntos para grabar: con uno solo también lo niega
    it.each(['CAMERA', 'RECORD_AUDIO', 'MODIFY_AUDIO_SETTINGS', 'POST_NOTIFICATIONS'])('%s is declared', permission => {
        expect(names('uses-permission')).toContain(`android.permission.${permission}`);
    });

    it('a device without camera or microphone can still install the app', () => {
        for (const feature of ['android.hardware.camera', 'android.hardware.microphone']) {
            const node = [...manifest.querySelectorAll('uses-feature')].find(e => e.getAttributeNS(ANDROID, 'name') === feature);
            expect(node?.getAttributeNS(ANDROID, 'required')).toBe('false');
        }
    });
});
