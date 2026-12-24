/**
 * Contratos de la plantilla para el pago de hoy en las pantallas del manager: la
 * nómina garantiza a cada uno la tarifa de su contrato si es mayor que el mínimo.
 * Solo en memoria (no se guardan en el dispositivo). El team leader no los lee (RLS).
 */
import { useEffect } from 'react';
import type { ContractRate } from '@/services/harvestMetrics/pay';
import { logger } from '@/utils/logger';
import { useHarvestStore } from './useHarvestStore';

/** Un contrato firmado durante el día entra en las cifras sin recargar la app */
const REFRESH_MS = 15 * 60_000;

export async function loadContractRates(): Promise<void> {
    const before = useHarvestStore.getState();
    if (!before.contractRates) useHarvestStore.setState({ contractsStatus: 'loading' });
    try {
        const { getContractRates } = await import('@/repositories/pay-rates.repository');
        const contractRates = new Map<string, ContractRate[]>();
        for (const { employee_id, ...contract } of await getContractRates()) {
            contractRates.set(employee_id, [...(contractRates.get(employee_id) ?? []), contract]);
        }
        // Sin cambios se deja el mismo mapa: uno nuevo haría pedir otra vez la semana entera
        const old = useHarvestStore.getState().contractRates;
        const same = old && JSON.stringify([...old]) === JSON.stringify([...contractRates]);
        useHarvestStore.setState({ contractsStatus: 'ok', ...(same ? {} : { contractRates }) });
        if (!same) useHarvestStore.getState().recalculateIntelligence();
    } catch (e) {
        logger.warn('[ContractRates] Contracts not read, pay shown with the company minimum:', e);
        // Con unos ya leídos se sigue: cambian pocas veces
        useHarvestStore.setState(s => ({ contractsStatus: s.contractRates ? 'ok' : 'failed' }));
    }
}

/** Los carga al entrar, cada cuarto de hora y al volver la señal */
export function useContractRates(): void {
    useEffect(() => {
        const load = () => { void loadContractRates(); };
        load();
        const id = setInterval(load, REFRESH_MS);
        window.addEventListener('online', load);
        return () => { clearInterval(id); window.removeEventListener('online', load); };
    }, []);
}
