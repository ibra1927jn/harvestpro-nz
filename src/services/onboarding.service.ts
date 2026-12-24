/**
 * onboarding.service.ts — Client-side onboarding orchestration
 *
 * Calls the provision-orchard Edge Function to create a new account.
 * Handles the multi-step signup form state and submission.
 * Lo que falta o lo que se rechaza sale como clave i18n: la página pone la frase.
 */
import { supabase } from '@/services/supabase';
import { readableError } from '@/repositories/edge-functions.repository';
import { logger } from '@/utils/logger';

export interface OnboardingData {
  // Step 1: Organisation
  orchardName: string;
  orchardAddress?: string;
  totalRows: number;
  // Step 2: Admin account
  adminName: string;
  adminEmail: string;
  adminPassword: string;
  // Step 3: Terms
  acceptedTerms: boolean;
  acceptedPrivacy: boolean;
}

export interface OnboardingResult {
  success: boolean;
  orchardId?: string;
  orchardName?: string;
  userId?: string;
  errorKey?: string;
}

/** Lo que contesta provision-orchard → su frase. De un 429 o un 5xx, readableError deja solo el número */
const REFUSED: [RegExp, string][] = [
  [/^Network error/, 'login.err.network'],
  [/\(429\)$/, 'signup.err.too_many'],
  // La cuenta puede estar creada: que pruebe a entrar antes de repetir
  [/\(5\d\d\)$|gateway error/, 'signup.err.no_answer'],
  [/already set up/, 'signup.err.already_set_up'],
  [/email already exists/, 'signup.err.email_exists'],
];

export const onboardingService = {
  /**
   * Provision a new orchard account via the Edge Function.
   * Creates admin user, orchard, membership, settings, and wage rates atomically.
   */
  async provisionOrchard(data: OnboardingData): Promise<OnboardingResult> {
    const { data: result, error } = await supabase.functions.invoke<OnboardingResult>(
      'provision-orchard',
      {
        body: {
          orchard_name: data.orchardName.trim(),
          orchard_address: data.orchardAddress?.trim() || undefined,
          total_rows: data.totalRows,
          admin_email: data.adminEmail.trim().toLowerCase(),
          admin_password: data.adminPassword,
          admin_name: data.adminName.trim(),
          accepted_terms: data.acceptedTerms,
          accepted_privacy: data.acceptedPrivacy,
          terms_version: '1.0',
          privacy_version: '1.0',
        },
      }
    );

    if (error) {
      // El motivo real viene en el cuerpo de la respuesta (antes salía
      // "Edge Function returned a non-2xx status code")
      const { message } = await readableError(error, 'provision-orchard');
      logger.warn('[Onboarding] Account not created:', message);
      return { success: false, errorKey: REFUSED.find(([re]) => re.test(message))?.[1] ?? 'signup.err.failed' };
    }

    return result ?? { success: false, errorKey: 'signup.err.no_answer' };
  },

  /**
   * After provisioning, log the user in automatically.
   * Returns the session if successful.
   */
  async loginAfterSignup(email: string, password: string) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { success: false, error: error.message };
    return { success: true, session: data.session };
  },

  /**
   * Validate step 1 data (orchard details)
   */
  validateOrgStep(data: Pick<OnboardingData, 'orchardName' | 'totalRows'>): string | null {
    if (!data.orchardName.trim()) return 'signup.err.orchard_required';
    if (data.orchardName.trim().length < 2) return 'signup.err.orchard_short';
    if (data.orchardName.trim().length > 100) return 'signup.err.orchard_long';
    if (data.totalRows < 1 || data.totalRows > 500) return 'signup.err.rows';
    return null;
  },

  /**
   * Validate step 2 data (admin account)
   */
  validateAdminStep(data: Pick<OnboardingData, 'adminName' | 'adminEmail' | 'adminPassword'>): string | null {
    if (!data.adminName.trim()) return 'signup.err.name_required';
    if (!data.adminEmail.includes('@') || !data.adminEmail.includes('.')) return 'signup.err.email';
    if (data.adminPassword.length < 8) return 'signup.err.password_short';
    if (!/[A-Z]/.test(data.adminPassword)) return 'signup.err.password_upper';
    if (!/[0-9]/.test(data.adminPassword)) return 'signup.err.password_number';
    return null;
  },

  /**
   * Validate step 3 (terms acceptance)
   */
  validateTermsStep(data: Pick<OnboardingData, 'acceptedTerms' | 'acceptedPrivacy'>): string | null {
    if (!data.acceptedTerms) return 'signup.err.terms';
    if (!data.acceptedPrivacy) return 'signup.err.privacy';
    return null;
  },
};
