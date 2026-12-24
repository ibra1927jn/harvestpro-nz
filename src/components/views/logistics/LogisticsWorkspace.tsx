/**
 * LogisticsWorkspace — el cuerpo de Logística, compartido por dos sitios:
 *   - la página del rol Logística (`pages/LogisticsDept.tsx`), que pone las
 *     pestañas en su navegación (barra inferior / lateral);
 *   - la pestaña Logística del manager (`manager/LogisticsView.tsx`), que las
 *     enseña como botones dentro de la página (`showTabBar`).
 *
 * Así el manager tiene TODA la logística en una sola pantalla (flota,
 * solicitudes, bins, historial) sin saltar a otra página. Antes (desde el
 * commit d5ce6e3, 2026-04-14) solo veía un panel de solo lectura y un botón
 * «Ver logística completa» que lo mandaba a /logistics-dept.
 */
import React, { Suspense } from 'react';
import SummaryCard from '@/components/ui/SummaryCard';
import LoadingSkeleton from '@/components/ui/LoadingSkeleton';
import ComponentErrorBoundary from '@/components/ui/ComponentErrorBoundary';
import type { UseLogisticsResult } from '@/hooks/useLogistics';
import { CouldNotLoad, SavedCopyNotice } from '@/components/common/LoadState';
import { useHarvestStore } from '@/stores/useHarvestStore';
import {
    updateVehicle, addVehicle, retireVehicle, setBinStatus, addBin, retireBin,
} from '@/services/logistics-dept.service';
import { LOG_NAV_ITEMS } from '@/config/navigation/logistics.nav';
import { useTranslation } from '@/i18n';

// Vistas cargadas bajo demanda (code-split)
const FleetTab = React.lazy(() => import('@/components/views/logistics/FleetTab'));
const BinsTab = React.lazy(() => import('@/components/views/logistics/BinsTab'));
const RequestsTab = React.lazy(() => import('@/components/views/logistics/RequestsTab'));
const HistoryTab = React.lazy(() => import('@/components/views/logistics/HistoryTab'));

export type LogisticsTabId = 'fleet' | 'bins' | 'requests' | 'history';

export const LOGISTICS_TAB_IDS: readonly LogisticsTabId[] = ['fleet', 'bins', 'requests', 'history'];

export function isLogisticsTabId(id: string): id is LogisticsTabId {
    return (LOGISTICS_TAB_IDS as readonly string[]).includes(id);
}

const TabLoader = () => (
    <div className="flex items-center justify-center py-12">
        <div className="w-8 h-8 border-3 border-teal-200 border-t-teal-600 rounded-full animate-spin" />
    </div>
);

interface LogisticsWorkspaceProps {
    /** Datos de `useLogistics`: los carga la página, una sola vez */
    logistics: UseLogisticsResult;
    activeTab: LogisticsTabId;
    onTabChange: (tab: LogisticsTabId) => void;
    /** Pestañas dentro de la página (manager). La página de Logística las lleva en su navegación. */
    showTabBar?: boolean;
    /** Número de solicitudes pendientes para quien pinta las pestañas fuera (badge) */
    onPendingRequests?: (n: number) => void;
}

const LogisticsWorkspace: React.FC<LogisticsWorkspaceProps> = ({ logistics, activeTab, onTabChange, showTabBar = false, onPendingRequests }) => {
    const { t } = useTranslation();
    const { summary, tractors, bins, requests, history, isLoading, loadFailed, status, reload, refreshFleet, refreshBins } = logistics;
    // Huerto donde dar de alta vehículos y bins: el cargado (el de la cuenta)
    const orchardId = useHarvestStore(s => s.orchard?.id) ?? null;
    const requireOrchard = (): string => {
        if (!orchardId) throw new Error(t('logi.no_orchard'));
        return orchardId;
    };
    // Flota y bins (B6): cada escritura recarga su lista (realtime también avisa)
    const fleetHandlers = {
        // También si no se guardó: lo que cambió otra persona tiene que verse
        onUpdateTractor: async (...edit: Parameters<typeof updateVehicle>) => { try { await updateVehicle(...edit); } finally { await refreshFleet(); } },
        onAddVehicle: async (input: Parameters<typeof addVehicle>[1]) => { await addVehicle(requireOrchard(), input); await refreshFleet(); },
        onRetireVehicle: async (id: string) => { await retireVehicle(id); await refreshFleet(); },
    };
    const binHandlers = {
        onSetStatus: async (id: string, status: Parameters<typeof setBinStatus>[1]) => { await setBinStatus(id, status); await refreshBins(); },
        onAddBin: async (code: string, zone: string) => { await addBin(requireOrchard(), code, zone); await refreshBins(); },
        onRetireBin: async (id: string) => { await retireBin(id); await refreshBins(); },
    };

    React.useEffect(() => {
        onPendingRequests?.(summary.pendingRequests);
    }, [summary.pendingRequests, onPendingRequests]);

    if (isLoading) {
        return (
            <div className="space-y-4" data-testid="logistics-loading">
                <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                    <LoadingSkeleton type="metric" count={3} />
                </div>
                <LoadingSkeleton type="card" count={3} />
            </div>
        );
    }

    // Lo que no se ha leído nunca no es «0» ni «no hay»
    const unread = status?.[activeTab === 'history' ? 'requests' : activeTab] === 'failed';
    const summaryUnread = status?.summary === 'failed';
    const shown = (n: number) => (summaryUnread ? '—' : n);
    const countOf = (s: string) => bins.filter(b => b.db_status === s).length;
    const binCounts = summaryUnread
        ? { ...summary, fullBins: countOf('full'), emptyBins: countOf('empty'), binsInTransit: countOf('collected') }
        : summary;

    const renderContent = () => {
        if (unread) return <CouldNotLoad title={t('logi.load_failed')} onRetry={reload} />;
        switch (activeTab) {
            case 'bins': return <ComponentErrorBoundary componentName="Bin Inventory"><BinsTab bins={bins} summary={binCounts} {...binHandlers} /></ComponentErrorBoundary>;
            case 'requests': return <ComponentErrorBoundary componentName="Requests"><RequestsTab requests={requests} tractors={tractors} onRefresh={reload} /></ComponentErrorBoundary>;
            case 'history': return <ComponentErrorBoundary componentName="History"><HistoryTab history={history} /></ComponentErrorBoundary>;
            case 'fleet':
            default: return <ComponentErrorBoundary componentName="Fleet"><FleetTab tractors={tractors} {...fleetHandlers} /></ComponentErrorBoundary>;
        }
    };

    const totalBins = summary.fullBins + summary.emptyBins || 1;

    return (
        <div>
            {/* Estado en vivo, o aviso de que lo que se ve no está al día */}
            {loadFailed ? !unread && <SavedCopyNotice onRetry={reload} className="mb-4" /> : (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 flex items-center gap-3 mb-4">
                    <span className="size-2.5 bg-emerald-500 rounded-full" />
                    <p className="text-sm font-medium text-emerald-800">
                        {t('logi.live_status', { tractors: summary.activeTractors, bins: summary.binsInTransit })}
                    </p>
                </div>
            )}

            {/* Resumen */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
                <SummaryCard
                    icon="inventory_2" iconColor="text-red-500" label={t('logi.full_bins')}
                    value={shown(summary.fullBins)}
                    progress={(summary.fullBins / totalBins) * 100}
                    progressColor="bg-red-400"
                />
                <SummaryCard
                    icon="check_box_outline_blank" iconColor="text-emerald-500" label={t('runner.empty_bins')}
                    value={shown(summary.emptyBins)}
                    progress={(summary.emptyBins / totalBins) * 100}
                    progressColor="bg-emerald-400"
                />
                <SummaryCard icon="agriculture" iconColor="text-indigo-500" label={t('logi.active_tractors')} value={shown(summary.activeTractors)} />
                <SummaryCard icon="swap_horiz" iconColor="text-amber-500" label={t('logi.transport_requests')} value={shown(summary.pendingRequests)} />
            </div>

            {/* Pestañas dentro de la página (manager) */}
            {showTabBar && (
                <div role="tablist" aria-label={t('roles.logistics')} className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl w-fit max-w-full overflow-x-auto mb-4">
                    {LOG_NAV_ITEMS.map(item => {
                        const id = item.id as LogisticsTabId;
                        const selected = activeTab === id;
                        const badge = id === 'requests' && summary.pendingRequests > 0 ? summary.pendingRequests : null;
                        return (
                            <button
                                key={id}
                                type="button"
                                role="tab"
                                aria-selected={selected}
                                onClick={() => onTabChange(id)}
                                className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-all min-h-[40px] ${selected ? 'bg-white text-teal-700 shadow-sm' : 'text-text-sub hover:text-text-main'}`}
                            >
                                <span aria-hidden="true" className="material-symbols-outlined text-base">{item.icon}</span>
                                {item.labelKey ? t(item.labelKey) : item.label}
                                {badge !== null && (
                                    <span className="ml-1 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-white text-[10px] font-black flex items-center justify-center">{badge}</span>
                                )}
                            </button>
                        );
                    })}
                </div>
            )}

            {/* Contenido de la pestaña */}
            <div key={activeTab} className="animate-fade-in">
                <Suspense fallback={<TabLoader />}>
                    {renderContent()}
                </Suspense>
            </div>
        </div>
    );
};

export default LogisticsWorkspace;
