/**
 * Auth Context Repository — user profile lookups and registration queries
 */
import { supabase } from '@/services/supabase';
import { logger } from '@/utils/logger';
import { db } from '@/services/db';
import { giveUpTimer, readSavedProfile, savedProfileIfSlow } from './savedProfile';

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

type ProfileRow = Record<string, unknown>;

/** Copia del perfil en el móvil para poder abrir sin señal (best-effort) */
async function cacheProfile(userId: string, profile: ProfileRow): Promise<void> {
  try {
    await db.auth_cache.put({
      id: userId,
      profile,
      orchard_id: (profile.orchard_id as string | null) ?? null,
      cached_at: Date.now(),
    });
  } catch (e) {
    logger.warn('[AuthRepo] Could not cache the profile:', e);
  }
}

/** Cambia algo de la copia sin hacerla pasar por recién leída (cached_at) */
async function updateSavedProfile(userId: string, changes: ProfileRow): Promise<void> {
  const cached = await readSavedProfile(userId);
  if (!cached) return;
  const profile = { ...cached.profile, ...changes };
  await db.auth_cache
    .put({ ...cached, profile, orchard_id: (profile.orchard_id as string | null) ?? null })
    .catch(e => logger.warn('[AuthRepo] Could not update the profile saved on this device:', e));
}

export const authContextRepository = {
  /** Copia del perfil guardada en el móvil, si tiene menos de 7 días. No usa la red. */
  async getCachedProfile(userId: string): Promise<ProfileRow | null> {
    try {
      const cached = await readSavedProfile(userId);
      if (!cached || Date.now() - cached.cached_at >= AUTH_CACHE_TTL_MS) return null;
      return cached.profile;
    } catch {
      return null; // Dexie no disponible (primer uso, storage bloqueado, etc.)
    }
  },

  /**
   * La fila de la persona con la app ya abierta: un solo intento y sin usar la copia.
   * null = no se pudo leer (mala señal): quien llama sigue como estaba.
   */
  async readOwnProfile(userId: string): Promise<ProfileRow | null> {
    const { data, error } = await supabase.from('users').select('*').eq('id', userId).maybeSingle();
    if (error || !data) return null;
    await cacheProfile(userId, data as ProfileRow);
    return data as ProfileRow;
  },

  /** Acaba de aceptar el aviso de privacidad: que la copia del móvil también lo sepa */
  async rememberConsent(userId: string, at: string): Promise<void> {
    await updateSavedProfile(userId, { privacy_consent_at: at });
  },

  /** Get user profile by ID with retry on 504/502/PGRST003.
   *  Máximo 3 intentos (0,1,2). Si todos fallan con error transitorio,
   *  intenta devolver el perfil desde auth_cache (Dexie) con TTL de 7 días. */
  async getUserProfile(userId: string) {
    let userData = null;
    let userError = null;
    let isTransientFailure = false;
    const giveUp = giveUpTimer();

    for (let attempt = 0; attempt <= 2; attempt++) {
      logger.info(`[CONN-TRACE] getUserProfile intento ${attempt + 1}/3`);
      const answer = Promise.resolve(supabase.from('users').select('*').eq('id', userId).maybeSingle());
      // Conexión colgada: se abre con la copia del móvil y lo que conteste tarde queda para la próxima vez
      const saved = await savedProfileIfSlow(answer, userId, AUTH_CACHE_TTL_MS);
      const keepLateAnswer = () => void answer
        .then(({ data }) => (data ? cacheProfile(userId, data as ProfileRow) : undefined))
        .catch(() => {});
      if (saved) {
        logger.warn('[AuthRepo] The server is slow — opening with the profile saved on this device');
        keepLateAnswer();
        giveUp.stop();
        return { data: saved, error: null, fromCache: true };
      }
      const result = await Promise.race([answer, giveUp.reached]);
      if (!result) {
        keepLateAnswer();
        userError = { message: 'Network timeout: the server did not answer' };
        isTransientFailure = true;
        break;
      }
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
    giveUp.stop();

    // Login exitoso — actualizar cache con perfil fresco
    if (userData) {
      void cacheProfile(userId, userData as ProfileRow);
      return { data: userData, error: userError, fromCache: false };
    }

    // Todos los reintentos fallaron con error transitorio — intentar cache Dexie
    if (isTransientFailure) {
      const cached = await this.getCachedProfile(userId);
      if (cached) {
        logger.warn('[AuthRepo] Supabase unreachable — using the profile saved on this device');
        return { data: cached, error: null, fromCache: true };
      }
    }

    return { data: userData, error: userError, fromCache: false };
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

  /** Assign orchard to user. Lanza si no se guardó (sin señal, o el servidor no deja) */
  async assignOrchard(userId: string, orchardId: string) {
    const { error } = await supabase.from('users').update({ orchard_id: orchardId }).eq('id', userId);
    if (error) throw error;
    // Si la señal se va al recargar se abre con la copia: volvía al huerto anterior
    await updateSavedProfile(userId, { orchard_id: orchardId });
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
