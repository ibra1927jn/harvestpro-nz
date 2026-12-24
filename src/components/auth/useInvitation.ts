import { useCallback, useEffect, useState } from 'react';
import {
  checkInvitation,
  currentInviteToken,
  forgetInviteToken,
  inviteTokenFromSearch,
  rememberInviteToken,
} from '@/services/registration.service';

export type InvitationState =
  | { status: 'none' | 'checking' | 'offline' | 'invalid' | 'expired' | 'used' }
  | { status: 'valid'; token: string; email: string; fullName: string };

/** Enlace de invitación con el que se abrió la pantalla (o se recargó) y si aún sirve */
export function useInvitation(): { invitation: InvitationState; recheck: () => Promise<InvitationState> } {
  // null = se abrió sin enlace; '' = lo que traía no es un token
  const [token] = useState<string | null>(() =>
    inviteTokenFromSearch(window.location.search) ?? currentInviteToken()
  );
  const [invitation, setInvitation] = useState<InvitationState>(() => {
    if (token === null) return { status: 'none' };
    return { status: token ? 'checking' : 'invalid' };
  });

  const recheck = useCallback(async (): Promise<InvitationState> => {
    if (!token) return { status: token === null ? 'none' : 'invalid' };
    const result = await checkInvitation(token);
    const next: InvitationState = result.status === 'valid' ? { ...result, status: 'valid', token } : { status: result.status };
    if (next.status !== 'valid' && next.status !== 'offline') forgetInviteToken();
    setInvitation(next);
    return next;
  }, [token]);

  useEffect(() => {
    // El enlace vale como una llave: fuera de la dirección, que la copian el historial
    // del navegador y las herramientas de errores
    if (inviteTokenFromSearch(window.location.search) !== null) {
      window.history.replaceState(window.history.state, '', window.location.pathname);
    }
    if (token) rememberInviteToken(token);
    else forgetInviteToken();
    void recheck();
  }, [token, recheck]);

  return { invitation, recheck };
}
