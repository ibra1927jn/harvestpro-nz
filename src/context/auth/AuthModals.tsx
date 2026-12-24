/**
 * Modales ineludibles del proveedor de auth: re-autenticación (JWT caducado
 * con datos pendientes) y consentimiento de la Ley de Privacidad NZ 2020.
 * @module context/auth/AuthModals
 */
import React from 'react';
import ReAuthModal from '@/components/modals/ReAuthModal';
import PrivacyConsentModal from '@/components/modals/PrivacyConsentModal';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { messageOutbox } from '@/services/message-outbox.service';
import { syncService } from '@/services/sync.service';
import { logger } from '@/utils/logger';
import type { AuthState } from '../auth.types';

interface AuthModalsProps {
  state: AuthState;
  onReAuthenticated: () => void;
  onUseOtherAccount: () => void;
  onConsentGiven: (consentAt: string) => void;
  onConsentLater: () => void;
}

export const AuthModals: React.FC<AuthModalsProps> = ({
  state,
  onReAuthenticated,
  onUseOtherAccount,
  onConsentGiven,
  onConsentLater,
}) => {
  const { isOnline } = useNetworkStatus();
  const email = state.userEmail || state.user?.email;
  return (
    <>
      {/* R8-Fix2: JWT caducado con datos pendientes */}
      {state.needsReAuth && email && (
        <ReAuthModal
          email={email}
          userId={state.user?.id}
          onUseOtherAccount={onUseOtherAccount}
          onReAuthenticated={() => {
            onReAuthenticated();
            // Reanudar la sincronización tras re-autenticar (los mensajes también esperaban)
            syncService.processQueue();
            messageOutbox.flush().catch(e => logger.warn('[Auth] Messages not sent after signing in again:', e));
          }}
        />
      )}
      {/* Ley de Privacidad NZ 2020: consentimiento en el primer login. Sin señal no
          se puede guardar: no tapa la app y vuelve a salir al recuperarla. Con el enlace
          de contraseña olvidada, primero la contraseña */}
      {state.needsPrivacyConsent && !state.needsNewPassword && isOnline && state.appUser && (
        <PrivacyConsentModal
          userId={state.appUser.id}
          onConsentGiven={onConsentGiven}
          onLater={onConsentLater}
        />
      )}
    </>
  );
};
