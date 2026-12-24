/**
 * useAdmin — Data loading for the Admin page
 *
 * Extracts data fetching and user management actions from Admin.tsx
 * following the usePayroll pattern.
 */
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { adminService, OrchardOverview, UserRecord } from '@/services/admin.service';
import { translate } from '@/i18n';
import { serverErrorText } from '@/i18n/serverErrorText';
import { logger } from '@/utils/logger';
import { matchesSearch } from '@/utils/searchText';

/** Por qué no se cambió una cuenta; en estos dos casos repetirlo no sirve */
const whyNot = (reason: string): string =>
    reason.includes('LAST_ADMIN') ? translate('admin.last_admin')
        : reason.includes('your own account') ? translate('admin.own_account')
            : serverErrorText(translate, reason);

export interface UseAdminResult {
    orchards: OrchardOverview[];
    /** Cuentas que cumplen la búsqueda y el rol elegidos */
    users: UserRecord[];
    userSearch: string;
    roleFilter: string;
    isLoading: boolean;
    /** De todas las cuentas, no de las filtradas; null = nunca se han podido leer */
    activeUsers: number | null;
    totalUsers: number | null;
    orchardCount: number | null;
    /** La última lectura falló en algo: lo que se ve es lo último que se pudo leer */
    loadFailed: boolean;
    setUserSearch: (search: string) => void;
    setRoleFilter: (filter: string) => void;
    handleRoleChange: (userId: string, newRole: string) => Promise<void>;
    handleToggleActive: (user: UserRecord) => Promise<void>;
    reload: () => Promise<void>;
    /** Último cambio que no se pudo guardar */
    actionError: string | null;
}

export function useAdmin(): UseAdminResult {
    const [orchards, setOrchards] = useState<OrchardOverview[] | null>(null);
    const [allUsers, setAllUsers] = useState<UserRecord[] | null>(null);
    const [readFailed, setReadFailed] = useState(false);
    const [userSearch, setUserSearch] = useState('');
    const [roleFilter, setRoleFilter] = useState('');
    const [isLoading, setIsLoading] = useState(true);
    const [actionError, setActionError] = useState<string | null>(null);
    // Esqueleto solo en la primera carga: al recargar se cambiaba toda la página
    const loadedOnce = useRef(false);

    const reload = useCallback(async () => {
        if (!loadedOnce.current) setIsLoading(true);
        // Por separado: que falle una lista no deja la otra sin pintar
        const read = async <T>(job: Promise<T>, set: (data: T) => void): Promise<boolean> => {
            try {
                set(await job);
                return true;
            } catch (err) {
                logger.warn('[Admin] Failed to load admin data:', err);
                return false;
            }
        };
        const results = await Promise.all([
            read(adminService.getAllOrchards(), setOrchards),
            read(adminService.getAllUsers(), setAllUsers),
        ]);
        setReadFailed(results.includes(false));
        setIsLoading(false);
        loadedOnce.current = true;
    }, []);

    // Se busca en lo ya cargado: así los totales no cambian al escribir
    const users = useMemo(() => (allUsers ?? []).filter(u =>
        (!roleFilter || u.role === roleFilter) && matchesSearch(userSearch, u.full_name, u.email),
    ), [allUsers, roleFilter, userSearch]);

    useEffect(() => {
        reload();
    }, [reload]);

    const handleRoleChange = useCallback(async (userId: string, newRole: string) => {
        setActionError(null);
        const refused = await adminService.updateUserRole(userId, newRole);
        if (refused === null) reload();
        else {
            const user = allUsers?.find(u => u.id === userId);
            setActionError(translate('admin.role_failed', { name: user?.full_name || user?.email || '', why: whyNot(refused) }));
        }
    }, [reload, allUsers]);

    const handleToggleActive = useCallback(async (user: UserRecord) => {
        setActionError(null);
        const refused = user.is_active
            ? await adminService.deactivateUser(user.id)
            : await adminService.reactivateUser(user.id);
        if (refused === null) reload();
        else setActionError(translate(user.is_active ? 'admin.deactivate_failed' : 'admin.reactivate_failed', { name: user.full_name || user.email, why: whyNot(refused) }));
    }, [reload]);

    return {
        orchards: orchards ?? [], users, userSearch, roleFilter, isLoading,
        // También si faltan las cifras de hoy de los huertos
        loadFailed: readFailed || !!orchards?.some(o => o.checked_in_today === null),
        activeUsers: allUsers?.filter(u => u.is_active).length ?? null,
        totalUsers: allUsers?.length ?? null,
        orchardCount: orchards?.length ?? null,
        setUserSearch, setRoleFilter, handleRoleChange, handleToggleActive, reload, actionError,
    };
}
