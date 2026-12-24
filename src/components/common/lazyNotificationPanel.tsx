/**
 * El panel de avisos se descarga al tocar la campana, no con la primera pantalla
 * (lo comparten Header, en móvil, y DesktopLayout). Está en el precache: abre sin señal.
 */
import React, { lazy, Suspense } from 'react';

const Panel = lazy(() => import('./NotificationPanel'));

const NotificationPanel: React.FC<React.ComponentProps<typeof Panel>> = props => (
    <Suspense fallback={null}>
        <Panel {...props} />
    </Suspense>
);

export default NotificationPanel;
