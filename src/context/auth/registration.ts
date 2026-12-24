/**
 * Alta de una cuenta con el enlace de invitación.
 * @module context/auth/registration
 */
import { logger } from '@/utils/logger';
import { supabase } from '@/services/supabase';

/**
 * Una sola petición: el servidor gasta el token y crea el perfil (rol y huerto de
 * la invitación) junto con la cuenta. Si se pierde la respuesta no queda nada a
 * medias: o no hay cuenta o está entera.
 * @returns signedIn = false si falta confirmar el email
 */
export async function registerWithInvitation(
  email: string,
  password: string,
  fullName: string,
  inviteToken: string
): Promise<{ signedIn: boolean }> {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: fullName, invite_token: inviteToken } },
  });
  if (error) throw error;
  // Con la confirmación de email activada, Supabase no dice que la cuenta ya existe:
  // responde sin identidades
  if (data.user?.identities?.length === 0) throw new Error('User already registered');
  logger.info('[Auth] Account created from an invitation');
  return { signedIn: !!data.session };
}
