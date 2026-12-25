/**
 * Admin.tsx — System Admin Dashboard (orchestrator)
 *
 * Refactored architecture:
 *   Admin.tsx              — Thin orchestrator
 *   useAdmin.ts            — Data hook (loading, user management)
 *   adminNav.config.ts     — Navigation items & summary card configs
 *   SummaryCard            — Reusable metric card
 *   admin/                 — Tab content components (lazy-loaded)
 */
import '@/i18n/office';
import React, { useState, Suspense } from 'react';
import DesktopLayout from '@/components/common/DesktopLayout';
import SummaryCard from '@/components/ui/SummaryCard';
import LoadingSkeleton from '@/components/ui/LoadingSkeleton';
import ComponentErrorBoundary from '@/components/ui/ComponentErrorBoundary';
import EmptyState from '@/components/ui/EmptyState';
import LoadFailedNotice from '@/components/ui/LoadFailedNotice';
import SetupWizard from '@/components/common/SetupWizard';
import { useAdmin } from '@/hooks/useAdmin';
import { useAuth } from '@/context/AuthContext';
import { adminService } from '@/services/admin.service';
import { ADMIN_NAV_ITEMS, ADMIN_SUMMARY_CARDS, type AdminTab } from '@/config/navigation/admin.nav';
import { useTranslation } from '@/i18n';
import { useMessaging } from '@/context/MessagingContext';
import { CHAT_TAB_ID, withChatBadge } from '@/config/navigation/chat.nav';
import ChatTabView from '@/components/common/messaging/ChatTabView';

// Lazy-loaded tab content (code-split for performance)
const AdminOrchardsTab = React.lazy(() => import('./admin/AdminOrchardsTab'));
const AdminUsersTab = React.lazy(() => import('./admin/AdminUsersTab'));
const AdminTimesheetsTab = React.lazy(() => import('./admin/AdminTimesheetsTab'));
const AdminComplianceTab = React.lazy(() => import('./admin/AdminComplianceTab'));
const OrchardStructureView = React.lazy(() => import('@/components/views/orchard-structure/OrchardStructureView'));
const BucketFixView = React.lazy(() => import('@/components/views/bucket-fix/BucketFixView'));
const AuditLogViewer = React.lazy(() => import('@/components/AuditLogViewer').then(m => ({ default: m.AuditLogViewer })));

const TabLoader = () => (
    <div className="flex items-center justify-center py-12">
        <div className="w-8 h-8 border-3 border-red-200 border-t-red-600 rounded-full animate-spin" />
    </div>
);

export default function Admin() {
    const { t } = useTranslation();
    const [activeTab, setActiveTab] = useState<AdminTab>('orchards');
    const [showWizard, setShowWizard] = useState(false);
    // Huerto cuya estructura, cubetas u horas se corrigen (por defecto el primero): el mismo al cambiar de pestaña
    const [structureOrchardId, setStructureOrchardId] = useState<string | null>(null);
    const admin = useAdmin();
    const { appUser } = useAuth();

    const { unreadCount } = useMessaging();
    const navItems = withChatBadge(ADMIN_NAV_ITEMS.map(item => ({
        ...item,
        badge: item.id === 'users' ? admin.activeUsers ?? undefined : undefined,
    })), unreadCount);

    const summaryValues: Record<string, string | number> = {
        orchards: admin.orchardCount ?? '—',
        active: admin.activeUsers ?? '—',
        total: admin.totalUsers ?? '—',
    };

    if (admin.isLoading) {
        return (
            <div className="min-h-screen bg-background-light p-6">
                <div className="max-w-6xl mx-auto space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <LoadingSkeleton type="card" count={4} />
                    </div>
                </div>
            </div>
        );
    }

    const pickedOrchard = admin.orchards.find(o => o.id === structureOrchardId) ?? admin.orchards[0] ?? null;
    const orchardPicker = admin.orchards.length > 1 && (
        <label className="flex items-center gap-2 text-sm text-text-primary">
            {t('admin.structure_pick')}
            <select
                value={pickedOrchard?.id ?? ''}
                onChange={e => setStructureOrchardId(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-border-light bg-white dark:bg-slate-800 text-sm"
            >
                {admin.orchards.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
        </label>
    );

    const renderContent = () => {
        switch (activeTab) {
            case 'orchards':
                return (
                    <AdminOrchardsTab
                        orchards={admin.orchards}
                        unread={admin.orchardCount === null}
                        onNewOrchard={() => setShowWizard(true)}
                        onOpenStructure={id => { setStructureOrchardId(id); setActiveTab('structure'); }}
                    />
                );
            case 'structure':
                return (
                    <ComponentErrorBoundary componentName="Orchard setup">
                        <div className="space-y-3">
                            {orchardPicker}
                            <OrchardStructureView key={pickedOrchard?.id ?? 'none'} orchardId={pickedOrchard?.id} orchardName={pickedOrchard?.name} />
                        </div>
                    </ComponentErrorBoundary>
                );
            case 'buckets':
                return (
                    <ComponentErrorBoundary componentName="Fix buckets">
                        <div className="space-y-3">
                            {orchardPicker}
                            {pickedOrchard && <BucketFixView key={pickedOrchard.id} orchardId={pickedOrchard.id} />}
                        </div>
                    </ComponentErrorBoundary>
                );
            case 'timesheets':
                return (
                    <div className="space-y-4">
                        {orchardPicker}
                        <AdminTimesheetsTab orchardId={pickedOrchard?.id} />
                    </div>
                );
            case 'users':
                return (
                    <AdminUsersTab
                        users={admin.users} userSearch={admin.userSearch} roleFilter={admin.roleFilter}
                        onSearchChange={admin.setUserSearch} onRoleFilterChange={admin.setRoleFilter}
                        onRoleChange={admin.handleRoleChange} onToggleActive={admin.handleToggleActive}
                        onReset2fa={user => adminService.resetTwoFactor(user.id)} currentUserId={appUser?.id}
                        actionError={admin.actionError}
                        unread={admin.totalUsers === null}
                    />
                );
            case 'compliance':
                return <AdminComplianceTab orchards={admin.orchards} />;
            case CHAT_TAB_ID:
                return <ChatTabView />;
            case 'audit':
                return <ComponentErrorBoundary componentName="Audit Log"><AuditLogViewer /></ComponentErrorBoundary>;
            default:
                return <ComponentErrorBoundary componentName="Orchards"><EmptyState icon="apartment" title={t('admin.select_tab')} compact /></ComponentErrorBoundary>;
        }
    };

    return (
        <>
            <DesktopLayout
                navItems={navItems}
                activeTab={activeTab}
                onTabChange={(id) => setActiveTab(id as AdminTab)}
                title={t('admin.page_title')}
                accentColor="red"
                titleIcon="shield"
            >
                {admin.loadFailed && activeTab !== CHAT_TAB_ID && <LoadFailedNotice onRetry={() => void admin.reload()} className="mb-4" />}
                {/* Summary Cards (no en el chat ni sobre las horas: en el móvil ocupaban media pantalla) */}
                {activeTab !== CHAT_TAB_ID && activeTab !== 'timesheets' && <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-6">
                    {ADMIN_SUMMARY_CARDS.map(card => (
                        <SummaryCard
                            key={card.key}
                            icon={card.icon}
                            iconColor={card.color}
                            label={t(card.labelKey)}
                            value={summaryValues[card.key]}
                        />
                    ))}
                </div>}

                {/* Tab Content */}
                <div key={activeTab} className="animate-fade-in">
                    <Suspense fallback={<TabLoader />}>
                        {renderContent()}
                    </Suspense>
                </div>
            </DesktopLayout>

            {/* Setup Wizard Modal */}
            {showWizard && (
                <SetupWizard
                    onComplete={id => { setShowWizard(false); admin.reload(); if (id) setStructureOrchardId(id); }}
                    onCancel={() => setShowWizard(false)}
                />
            )}
        </>
    );
}

