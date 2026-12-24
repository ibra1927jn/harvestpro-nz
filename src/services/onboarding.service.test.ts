/**
 * onboarding.service — validation helpers + edge function wrapper.
 * Focus on validation functions (pure, easy); edge function mocked.
 */
import { describe, it, expect } from 'vitest';
import { onboardingService } from './onboarding.service';

describe('onboardingService.validateOrgStep', () => {
    it('OK cuando orchardName válido y rows en rango', () => {
        expect(onboardingService.validateOrgStep({ orchardName: 'Farm A', totalRows: 50 })).toBeNull();
    });

    it('rejects empty name', () => {
        expect(onboardingService.validateOrgStep({ orchardName: '', totalRows: 50 })).toBe('signup.err.orchard_required');
    });

    it('rejects whitespace-only name', () => {
        expect(onboardingService.validateOrgStep({ orchardName: '   ', totalRows: 50 })).toBe('signup.err.orchard_required');
    });

    it('rejects name < 2 chars', () => {
        expect(onboardingService.validateOrgStep({ orchardName: 'A', totalRows: 50 })).toBe('signup.err.orchard_short');
    });

    it('rejects name > 100 chars', () => {
        expect(
            onboardingService.validateOrgStep({ orchardName: 'x'.repeat(101), totalRows: 50 }),
        ).toBe('signup.err.orchard_long');
    });

    it('rejects rows 0', () => {
        expect(onboardingService.validateOrgStep({ orchardName: 'Farm', totalRows: 0 })).toBe('signup.err.rows');
    });

    it('rejects rows > 500', () => {
        expect(onboardingService.validateOrgStep({ orchardName: 'Farm', totalRows: 501 })).toBe('signup.err.rows');
    });

    it('OK en extremos 1 y 500', () => {
        expect(onboardingService.validateOrgStep({ orchardName: 'Farm', totalRows: 1 })).toBeNull();
        expect(onboardingService.validateOrgStep({ orchardName: 'Farm', totalRows: 500 })).toBeNull();
    });
});

describe('onboardingService.validateAdminStep', () => {
    const valid = { adminName: 'Alice', adminEmail: 'alice@farm.nz', adminPassword: 'Strong1Pass' };

    it('OK para datos válidos', () => {
        expect(onboardingService.validateAdminStep(valid)).toBeNull();
    });

    it('rejects empty name', () => {
        expect(onboardingService.validateAdminStep({ ...valid, adminName: '' })).toBe('signup.err.name_required');
    });

    it('rejects email sin @', () => {
        expect(onboardingService.validateAdminStep({ ...valid, adminEmail: 'alice.com' })).toBe('signup.err.email');
    });

    it('rejects email sin .', () => {
        expect(onboardingService.validateAdminStep({ ...valid, adminEmail: 'alice@farm' })).toBe('signup.err.email');
    });

    it('rejects password < 8', () => {
        expect(onboardingService.validateAdminStep({ ...valid, adminPassword: 'Ab1' })).toBe('signup.err.password_short');
    });

    it('rejects password sin mayúscula', () => {
        expect(onboardingService.validateAdminStep({ ...valid, adminPassword: 'nomayus1' })).toBe('signup.err.password_upper');
    });

    it('rejects password sin número', () => {
        expect(onboardingService.validateAdminStep({ ...valid, adminPassword: 'NoNumber' })).toBe('signup.err.password_number');
    });
});

describe('onboardingService.validateTermsStep', () => {
    it('OK cuando ambos true', () => {
        expect(
            onboardingService.validateTermsStep({ acceptedTerms: true, acceptedPrivacy: true }),
        ).toBeNull();
    });

    it('rejects sin acceptedTerms', () => {
        expect(
            onboardingService.validateTermsStep({ acceptedTerms: false, acceptedPrivacy: true }),
        ).toBe('signup.err.terms');
    });

    it('rejects sin acceptedPrivacy', () => {
        expect(
            onboardingService.validateTermsStep({ acceptedTerms: true, acceptedPrivacy: false }),
        ).toBe('signup.err.privacy');
    });
});

// NOTE: provisionOrchard + loginAfterSignup no se testean aquí porque
// MSW intercepta las llamadas a supabase.functions/auth y el spy no
// sustituye el handler. Los validators puros cubren la mayor parte de
// la lógica client-side.
