/**
 * ¿Se ha podido leer esta parte del huerto (equipo, filas, bins, bloques)? Y cómo
 * volver a pedirlo. Con 'failed' una lista vacía NO es «no hay nadie».
 */
import { useCallback } from 'react';
import { useHarvestStore } from '@/stores/useHarvestStore';
import type { LoadPart } from '@/stores/loadState';

export interface OrchardLoadStatus {
    status: 'loading' | 'ok' | 'stale' | 'failed';
    retry: () => Promise<void>;
}

export function useOrchardLoad(part: LoadPart): OrchardLoadStatus {
    const status = useHarvestStore(s => s.loadState?.[part]) ?? 'loading';
    const retry = useCallback(() => {
        const { fetchGlobalData, currentUser } = useHarvestStore.getState();
        // El huerto de la persona, no «el primero» (si aún no se cargó ninguno)
        return fetchGlobalData(currentUser?.orchard_id ?? undefined);
    }, []);
    return { status, retry };
}
