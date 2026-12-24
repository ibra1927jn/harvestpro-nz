/**
 * Quien entra con el enlace de «he olvidado mi contraseña» elige una nueva antes que
 * nada. Va dentro de MFAGuard: los roles con 2FA ponen primero su código.
 */
import { lazy, Suspense, useState, type ReactNode } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';

// Casi nadie la ve: fuera del paquete inicial
const NewPasswordScreen = lazy(() => import('./NewPasswordScreen'));

export function NewPasswordGate({ children }: { children: ReactNode }) {
  const { isAuthenticated, needsNewPassword, updateAuthState } = useAuth();
  const { isOnline } = useNetworkStatus();
  // Dejó el enlace a medias y abre sin señal: no se puede guardar y tiene que poder
  // trabajar. Se le pide en cuanto haya señal
  const [openedOffline] = useState(() => !navigator.onLine);
  if (!isAuthenticated || !needsNewPassword || (openedOffline && !isOnline)) return <>{children}</>;
  return (
    <Suspense fallback={null}>
      <NewPasswordScreen onDone={() => updateAuthState({ needsNewPassword: false })} />
    </Suspense>
  );
}
