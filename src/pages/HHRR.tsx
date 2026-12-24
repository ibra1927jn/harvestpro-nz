/**
 * HHRR.TSX — Human Resources Department
 *
 * Refactored architecture:
 *   HHRR.tsx             — Thin orchestrator
 *   useHHRR.ts           — Data hook (loading, summaries)
 *   hhrrNav.config.ts    — Navigation items
 *   SummaryCard          — Reusable metric card
 *   hhrr/                — Tab view components (lazy-loaded)
 */
import '@/i18n/office';
import React, { useState, Suspense } from 'react';
import ResponsiveLayout from '@/components/common/ResponsiveLayout';
import SummaryCard from '@/components/ui/SummaryCard';
import LoadingSkeleton from '@/components/ui/LoadingSkeleton';
import ComponentErrorBoundary from '@/components/ui/ComponentErrorBoundary';
import { useHHRR } from '@/hooks/useHHRR';
import { HR_NAV_ITEMS } from '@/config/navigation/hhrr.nav';
import { CHAT_TAB_ID, withChatBadge } from '@/config/navigation/chat.nav';
import { useMessaging } from '@/context/MessagingContext';
import ChatTabView from '@/components/common/messaging/ChatTabView';
import AddPickerModal from '@/components/modals/AddPickerModal';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { correctEmployee, setEmployeeActive, setEmployeeTeam, type Employee } from '@/services/hhrr.service';
import { formatNZD } from '@/utils/nzFormat';
import { useTranslation } from '@/i18n';
import { serverErrorText } from '@/i18n/serverErrorText';
import Toast from '@/components/ui/Toast';
import { useToast } from '@/hooks/useToast';
import { CouldNotLoad } from '@/components/common/LoadState';

// Lazy-loaded views (code-split for performance)
const EmployeesTab = React.lazy(() => import('@/components/views/hhrr/EmployeesTab'));
const ContractsTab = React.lazy(() => import('@/components/views/hhrr/ContractsTab'));
const PayrollTab = React.lazy(() => import('@/components/views/hhrr/PayrollTab'));
const DocumentsTab = React.lazy(() => import('@/components/views/hhrr/DocumentsTab'));
const CalendarTab = React.lazy(() => import('@/components/views/hhrr/CalendarTab'));
const SeasonalPlanningTab = React.lazy(() => import('@/components/views/hhrr/SeasonalPlanningTab'));

const TabLoader = () => (
    <div className="flex items-center justify-center py-12">
        <div className="w-8 h-8 border-3 border-purple-200 border-t-purple-600 rounded-full animate-spin" />
    </div>
);

const HHRR: React.FC = () => {
    const { t } = useTranslation();
    // Alta de picker: confirmación al guardar
    const { toast, showToast, hideToast } = useToast();
    const [activeTab, setActiveTab] = useState('employees');
    const { summary, employees, payroll, alerts, isLoading, incomplete, loadFailed, hasData, reload } = useHHRR();
    const addPicker = useHarvestStore(s => s.addPicker);
    const [showAddPicker, setShowAddPicker] = useState(false);

    // Alta/baja, equipo, nombre o ID de una persona: se guarda y se recarga; si falla, se dice
    const updateEmployee = async (emp: Employee, changes: Partial<Employee>): Promise<string | null> => {
        try {
            if (changes.status) await setEmployeeActive(emp, changes.status === 'active');
            if (changes.team_leader_id !== undefined) await setEmployeeTeam(emp.id, changes.team_leader_id);
            if (changes.full_name || changes.code) {
                await correctEmployee(emp.id, changes);
                // El alta comprueba los ID en esta lista: el que se deja ya se puede dar a otra persona
                useHarvestStore.setState(s => ({ crew: s.crew.map(p => (p.id === emp.id ? { ...p, name: changes.full_name ?? p.name, picker_id: changes.code ?? p.picker_id } : p)) }));
            }
            reload();
            return null;
        } catch (e) {
            // Otra persona cogió ese ID mientras la ficha estaba abierta
            if ((e as { code?: string }).code === '23505') return `${changes.code}: ${t('srverr.exists')}`;
            return serverErrorText(t, e);
        }
    };

    const { unreadCount } = useMessaging();
    const navItems = withChatBadge(HR_NAV_ITEMS.map(item => ({
        ...item,
        badge: item.id === 'employees' ? summary.complianceAlerts ?? undefined : undefined,
    })), unreadCount);

    if (isLoading) {
        return (
            <div className="min-h-screen bg-background-light p-6">
                <div className="max-w-6xl mx-auto space-y-4">
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                        <LoadingSkeleton type="metric" count={4} />
                    </div>
                    <LoadingSkeleton type="list" count={5} />
                </div>
            </div>
        );
    }

    // Sin datos leídos no se enseña ningún «0»: el chat y los documentos cargan lo suyo
    const showData = hasData || !loadFailed || activeTab === CHAT_TAB_ID || activeTab === 'documents';

    const renderContent = () => {
        switch (activeTab) {
            case 'employees': return <ComponentErrorBoundary componentName="Employees"><EmployeesTab employees={employees} alerts={alerts} onUpdateEmployee={updateEmployee} onAddPicker={() => setShowAddPicker(true)} showInvitations /></ComponentErrorBoundary>;
            case 'contracts': return <ComponentErrorBoundary componentName="Contracts"><ContractsTab employees={employees} summary={summary} onRefresh={reload} /></ComponentErrorBoundary>;
            case 'payroll': return <ComponentErrorBoundary componentName="Payroll">{payroll ? <PayrollTab payroll={payroll} summary={summary} /> : <CouldNotLoad onRetry={reload} />}</ComponentErrorBoundary>;
            case 'documents': return <ComponentErrorBoundary componentName="Documents"><DocumentsTab /></ComponentErrorBoundary>;
            case 'calendar': return <ComponentErrorBoundary componentName="Calendar"><CalendarTab employees={employees} onChanged={reload} /></ComponentErrorBoundary>;
            case CHAT_TAB_ID: return <ChatTabView />;
            case 'planning': return <ComponentErrorBoundary componentName="Seasonal Planning"><SeasonalPlanningTab employees={employees} /></ComponentErrorBoundary>;
            default: return <ComponentErrorBoundary componentName="Employees"><EmployeesTab employees={employees} alerts={alerts} onUpdateEmployee={updateEmployee} onAddPicker={() => setShowAddPicker(true)} showInvitations /></ComponentErrorBoundary>;
        }
    };

    return (
        <ResponsiveLayout
            navItems={navItems}
            mobileTabs={navItems}
            activeTab={activeTab}
            onTabChange={setActiveTab}
            title={t('hr.page_title')}
            subtitle={t('hr.page_subtitle')}
            accentColor="purple"
            titleIcon="badge"
        >
            {loadFailed && activeTab !== CHAT_TAB_ID && (
                <div role="alert" className="mb-6 flex items-center justify-between gap-3 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-red-800 text-sm">
                    <span>{t('hr.load_failed')}</span>
                    <button type="button" onClick={() => void reload()} className="min-h-11 px-3 font-bold underline">{t('common.retry')}</button>
                </div>
            )}

            {/* Solo una parte: lo que falta sale «—», no 0 */}
            {incomplete && !loadFailed && activeTab !== CHAT_TAB_ID && activeTab !== 'documents' && (
                <div role="status" data-testid="hr-incomplete" className="mb-6 flex items-center justify-between gap-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-1 text-amber-800 text-sm">
                    <span>{t('hr.load_partial')}</span>
                    <button type="button" onClick={() => void reload()} className="min-h-11 px-3 font-bold underline">{t('common.retry')}</button>
                </div>
            )}

            {/* Summary Cards (no en el chat ni sin datos; en el móvil solo en la primera pestaña, en las demás tapaban lo que se abre) */}
            {activeTab !== CHAT_TAB_ID && (hasData || !loadFailed) && <div data-testid="hr-totals" className={`${activeTab === 'employees' ? 'grid' : 'hidden md:grid'} grid-cols-2 lg:grid-cols-4 gap-3 mb-6`}>
                <SummaryCard icon="group" iconColor="text-emerald-500" label={t('hr.active_workers')} value={summary.activeWorkers ?? '—'} />
                <SummaryCard icon="description" iconColor="text-amber-500" label={t('hr.pending_contracts')} value={summary.pendingContracts ?? '—'} />
                <SummaryCard icon="payments" iconColor="text-indigo-500" label={t('hr.payroll_week')} value={summary.payrollThisWeek === null ? '—' : `${formatNZD(summary.payrollThisWeek / 1000, 1)}k`} />
                <SummaryCard icon="warning" iconColor="text-red-500" label={t('hr.compliance_alerts')} value={summary.complianceAlerts ?? '—'} />
            </div>}

            {toast && <Toast message={toast.message} type={toast.type} onClose={hideToast} />}
            {showAddPicker && (
                <AddPickerModal
                    onClose={() => setShowAddPicker(false)}
                    onAdd={async (p) => { await addPicker(p); reload(); showToast(t('comms.picker_added', { name: p.name }), 'success'); }}
                />
            )}

            {/* Tab Content. Al acabar la animación no queda transform: con él, un aviso `fixed` de la
                pestaña se colocaba arriba de la lista y, bajando, no se veía */}
            <div key={activeTab} className="animate-fade-in" style={{ animationFillMode: 'backwards' }}>
                <Suspense fallback={<TabLoader />}>
                    {showData && renderContent()}
                </Suspense>
            </div>
        </ResponsiveLayout>
    );
};

export default HHRR;

