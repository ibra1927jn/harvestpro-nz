/**
 * El aviso de privacidad tiene que decir lo que la app hace de verdad: a quién van los
 * datos (priv-8) y qué queda sin cifrar en el dispositivo (priv-6).
 */
import { describe, it, expect } from 'vitest';
import en from './locales/en/legal';
import es from './locales/es/legal';
import fr from './locales/fr/legal';
import { PRIVACY_POLICY_VERSION } from '@/config/privacyPolicy';
import policy from '../../docs/legal/PRIVACY_POLICY.md?raw';

describe.each([
    ['en', en, 'Not encrypted', /encrypted IndexedDB|fields are encrypted at rest/],
    ['es', es, 'Sin cifrar', /IndexedDB (cifrad|encriptad)|campos .* (cifrados|encriptados)/],
    ['fr', fr, 'Non chiffré', /IndexedDB chiffrée|champs .* chiffrés/],
] as const)('privacy notice (%s)', (_locale, legal, notEncrypted, oldClaim) => {
    it('names every company that receives data', () => {
        for (const recipient of ['Supabase', 'Sentry', 'PostHog']) {
            expect(legal['privacy.section4.body']).toContain(recipient);
        }
    });

    it('says what is not encrypted on the device and does not claim more', () => {
        expect(legal['privacy.section3.body']).toContain(notEncrypted);
        expect(legal['privacy.section3.body']).not.toMatch(oldClaim);
    });
});

describe('the privacy policy document', () => {
    it('is the version people are recorded as having accepted', () => {
        expect(policy).toContain(`**Version:** ${PRIVACY_POLICY_VERSION}\n`);
    });

    it('does not promise that the session ends by itself: it does not', () => {
        expect(policy).not.toMatch(/session expiry after inactivity/i);
    });
});
