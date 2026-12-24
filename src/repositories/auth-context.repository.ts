/**
 * Auth Context Repository — user profile lookups and registration queries
 */
import { supabase } from '@/services/supabase';
import { logger } from '@/utils/logger';
import { db } from '@/services/db';
import { savedProfileIfSlow } from './savedProfile';

/** TTL para el cache de perfil de auth: 7 días en ms */
const AUTH_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface InvitationCheck {
  status: 'valid' | 'expired' | 'used';
  /** Vacíos salvo que el enlace aún sirva */
  email: string;
  fullName: string;
}

/** Respuesta de complete_registration() */
export type RegistrationStatus =
  | 'ready'
  | 'no_invitation'
  | 'used'
  | 'expired'
  | 'other_email'
  | 'email_not_verified'
  /** Sesión abierta desde un correo: hay que entrar con la contraseña propia (20261224046000) */
  | 'password_needed';

export const authContextRepository = {
  /** Get user profile by ID with retry on 504/502/PGRST003.
   *  Máximo 3 intentos (0,1,2). Si todos fallan con error transitorio,
   *  intenta devolver el perfil desde auth_cache (Dexie) con TTL de 7 días. */
  async getUserProfile(userId: string) {
    let userData = null;
    let userError = null;
    let isTransientFailure = false;

    for (let attempt = 0; attempt <= 2; attempt++) {
      logger.info(`[CONN-TRACE] getUserProfile intento ${attempt + 1}/3`);
      const answer = Promise.resolve(supabase.from('users').select('*').eq('id', userId).maybeSingle());
      // Conexión colgada: se abre con la copia del móvil y lo que conteste tarde queda para la próxima vez
      const saved = await savedProfileIfSlow(answer, userId, AUTH_CACHE_TTL_MS);
      if (saved) {
        logger.warn('[AuthRepo] The server is slow — opening with the profile saved on this device');
        void answer
          .then(({ data }) => data && db.auth_cache.put({ id: userId, profile: data, orchard_id: data.orchard_id ?? null, cached_at: Date.now() }))
          .catch(() => {});
        return { data: saved, error: null, fromCache: true };
      }
      const result = await answer;
      userData = result.data;
      userError = result.error;
      if (userData || !userError) break;
      const errMsg = String(userError?.message || '').toLowerCase();
      const errCode = String(userError?.code || '');
      // PGRST002 = pool timeout, PGRST003 = statement timeout — ambos son transitorios
      const isRetriable =
        errCode === 'PGRST002' ||
        errCode === 'PGRST003' ||
        errMsg.includes('504') ||
        errMsg.includes('502') ||
        errMsg.includes('503') ||
        errMsg.includes('timeout') ||
        errMsg.includes('gateway') ||
        errMsg.includes('fetch') ||
        errMsg.includes('network');
      if (!isRetriable) break;
      isTransientFailure = true;
      if (attempt === 2) break; // último intento agotado
      const delay = 1000 * Math.pow(2, attempt);
      await new Promise(resolve => setTimeout(resolve, delay));
    }

    // Login exitoso — actualizar cache con perfil fresco
    if (userData) {
      db.auth_cache.put({
        id: userId,
        profile: userData as Record<string, unknown>,
        orchard_id: (userData as Record<string, unknown>).orchard_id as string | null ?? null,
        cached_at: Date.now(),
      }).catch(() => {}); // silencioso — el cache es best-effort
      return { data: userData, error: userError };
    }

    // Todos los reintentos fallaron con error transitorio — intentar cache Dexie
    if (isTransientFailure) {
      try {
        const cached = await db.auth_cache.get(userId);
        if (cached && (Date.now() - cached.cached_at) < AUTH_CACHE_TTL_MS) {
          const ageHours = Math.round((Date.now() - cached.cached_at) / 3_600_000);
          logger.warn(`[AuthRepo] Supabase timeout — usando perfil cacheado (antigüedad: ${ageHours}h). El usuario podrá entrar aunque el pool esté agotado.`);
          return { data: cached.profile, error: null };
        }
      } catch {
        // Dexie no disponible (primer uso, storage bloqueado, etc.) — continúa con el error original
      }
    }

    return { data: userData, error: userError };
  },

  /** Get first orchard id */
  async getFirstOrchardId() {
    const { data } = await supabase.from('orchards').select('id').limit(1).maybeSingle();
    return data?.id || null;
  },

  /** Get all orchards accessible to the user */
  async getAllOrchards() {
    const { data, error } = await supabase
      .from('orchards')
      .select('id, name, total_rows')
      .order('name');
    if (error) return [];
    return data || [];
  },

  /** Get orchard by ID */
  async getOrchardById(orchardId: string) {
    const { data } = await supabase
      .from('orchards')
      .select('id, name, total_rows')
      .eq('id', orchardId)
      .maybeSingle();
    return data;
  },

  /** Assign orchard to user */
  async assignOrchard(userId: string, orchardId: string) {
    await supabase.from('users').update({ orchard_id: orchardId }).eq('id', userId);
  },

  /** ¿Vale este enlace de invitación? El email solo llega si aún sirve; null = token desconocido */
  async checkInvitation(token: string): Promise<{ data: InvitationCheck | null; error: unknown }> {
    const { data, error } = await supabase.rpc('check_invitation', { p_token: token });
    const rows = (data ?? []) as { status: InvitationCheck['status']; email: string | null; full_name: string | null }[];
    const row = rows[0];
    return {
      data: row ? { status: row.status, email: row.email ?? '', fullName: row.full_name ?? '' } : null,
      error,
    };
  },

  /** Crea el perfil que falte de la cuenta con sesión. Repetirla no cambia nada. */
  async completeRegistration(token: string | null): Promise<{ status: RegistrationStatus | null; error: unknown }> {
    const { data, error } = await supabase.rpc('complete_registration', { p_token: token });
    return { status: error ? null : (data as RegistrationStatus), error };
  },
};
