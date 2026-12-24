/**
 * useHHRR — Data loading for the HHRR page
 *
 * Extracts data fetching logic from HHRR.tsx following
 * the usePayroll pattern (thin hook, page becomes pure orchestrator).
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import {
    loadHRDashboard,
    type HRSummary, type Employee, type PayrollEntry, type ComplianceAlert
} from '@/services/hhrr.service';
import { logger } from '@/utils/logger';

export interface UseHHRRResult {
    summary: HRSummary;
    employees: Employee[];
    /** null = no se ha podido leer */
    payroll: PayrollEntry[] | null;
    alerts: ComplianceAlert[];
    isLoading: boolean;
    /** Se cargó, pero no todo: lo que falta es null, o lo último que se leyó */
    incomplete: boolean;
    /** La última carga falló (sin red, por ejemplo) */
    loadFailed: boolean;
    /** Alguna carga salió bien: lo que hay en pantalla es de verdad */
    hasData: boolean;
    reload: () => Promise<void>;
}

export function useHHRR(): UseHHRRResult {
    const [summary, setSummary] = useState<HRSummary>({
        activeWorkers: null, pendingContracts: null, payrollThisWeek: null, complianceAlerts: null,
    });
    const [employees, setEmployees] = useState<Employee[]>([]);
    const [payroll, setPayroll] = useState<PayrollEntry[] | null>(null);
    const [incomplete, setIncomplete] = useState(false);
    const [alerts, setAlerts] = useState<ComplianceAlert[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [loadFailed, setLoadFailed] = useState(false);
    const [hasData, setHasData] = useState(false);

    // Solo la primera carga muestra el esqueleto; al recargar tras un cambio
    // la pantalla se queda (si no, se perdía el aviso de "guardado")
    const loadedOnce = useRef(false);
    const reload = useCallback(async () => {
        if (!loadedOnce.current) setIsLoading(true);
        try {
            const { summary: sum, employees: emps, payroll: pay, alerts: alts, incomplete: part } = await loadHRDashboard();
            setSummary(prev => ({
                activeWorkers: sum.activeWorkers ?? prev.activeWorkers,
                pendingContracts: sum.pendingContracts ?? prev.pendingContracts,
                payrollThisWeek: sum.payrollThisWeek ?? prev.payrollThisWeek,
                complianceAlerts: sum.complianceAlerts ?? prev.complianceAlerts,
            }));
            setEmployees(emps);
            setPayroll(prev => pay ?? prev);
            // Sin poder leerlas todas no se quitan las que ya se veían
            setAlerts(prev => (sum.complianceAlerts === null ? [...alts, ...prev.filter(p => !alts.some(a => a.id === p.id))] : alts));
            setIncomplete(part);
            setHasData(true);
            setLoadFailed(false);
        } catch (err) {
            setLoadFailed(true);
            logger.warn('[HHRR] Failed to load HR data:', err);
        } finally {
            setIsLoading(false);
            loadedOnce.current = true;
        }
    }, []);

    useEffect(() => {
        reload();
    }, [reload]);

    return { summary, employees, payroll, alerts, isLoading, incomplete, loadFailed, hasData, reload };
}
