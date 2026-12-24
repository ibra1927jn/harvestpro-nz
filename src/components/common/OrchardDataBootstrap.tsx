/**
 * OrchardDataBootstrap — carga los datos del huerto del usuario para TODOS los
 * roles (cuadrilla, cubetas de hoy, configuración de pago, tiempo real).
 *
 * Antes solo Manager, Team Leader y Runner llamaban a fetchGlobalData; Nómina,
 * HR, QC y Logística se quedaban sin huerto en el store y sus pantallas salían
 * vacías (p. ej. QC sin cuadrilla, Nómina a 0). Se monta una vez en ProtectedRoute
 * y usa el huerto asignado al usuario, no "el primer huerto" de la base de datos.
 *
 * Si se lo cambian o se lo quitan con la app abierta, lo dice en un aviso.
 */
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { isWithoutOrchard } from '@/config/orchardAccess';
import { useTranslation } from '@/i18n';

/**
 * Último huerto de cada persona en esta página y si falta avisar del cambio. Fuera del
 * componente: con un cambio de rol se pasa a otra ruta y este se monta de nuevo.
 */
let seen: { id: string; orchardId: string; moved: boolean } | null = null;

export const OrchardDataBootstrap = () => {
    const { t } = useTranslation();
    const { appUser, orchardName } = useAuth();
    const fetchGlobalData = useHarvestStore(s => s.fetchGlobalData) as (orchardId?: string) => Promise<void>;
    const loadedFor = useRef<{ id: string; orchardId: string } | null>(null);
    const [moved, setMoved] = useState(false);
    // null = sin huerto en el servidor
    const orchardId = appUser?.orchard_id ?? null;

    // Quién es, siempre al día (también si cambian el rol, el huerto o el nombre a mitad
    // de sesión): el rol decide si la presencia sale de los fichajes o de
    // presence_today y quién edita el mínimo; el id cierra el día y firma las
    // cubetas guardadas sin red; con el huerto se sabe qué quedó del anterior
    useEffect(() => {
        if (!appUser?.id) return;
        useHarvestStore.setState({
            currentUser: { id: appUser.id, name: appUser.full_name, role: appUser.role, orchard_id: orchardId },
        });
    }, [appUser?.id, appUser?.full_name, appUser?.role, orchardId]);

    useEffect(() => {
        if (!appUser?.id) return;
        const last = loadedFor.current;
        const next = { id: appUser.id, orchardId: orchardId ?? '' };
        if (last?.id === next.id && last.orchardId === next.orchardId) return;
        loadedFor.current = next;
        const before = seen?.id === next.id ? seen : null;
        const isMove = !!before?.orchardId && !!next.orchardId && before.orchardId !== next.orchardId;
        seen = { ...next, moved: isMove || (before?.orchardId === next.orchardId && before.moved) };
        setMoved(seen.moved);
        fetchGlobalData(orchardId || undefined);
    }, [appUser?.id, orchardId, fetchGlobalData]);

    if (isWithoutOrchard(appUser && { role: appUser.role, orchard_id: orchardId })) {
        return (
            <div role="alert" className="relative z-40 bg-amber-500 text-amber-950 px-4 py-2 text-sm font-medium shadow-md">
                {t('sync.orchard_unassigned')}
            </div>
        );
    }
    if (!moved || !orchardName) return null;
    return (
        <div role="status" className="relative z-40 bg-sky-100 text-sky-950 px-4 py-2 flex items-center justify-between text-sm font-medium shadow-md">
            <span>{t('sync.orchard_moved', { orchard: orchardName })}</span>
            <button
                type="button"
                onClick={() => {
                    if (seen) seen.moved = false;
                    setMoved(false);
                }}
                aria-label={t('common.close')}
                className="ml-4 shrink-0 min-w-[44px] min-h-[44px] flex items-center justify-center rounded hover:bg-sky-200 focus:outline-none focus:ring-2 focus:ring-sky-800"
            >
                ✕
            </button>
        </div>
    );
};
