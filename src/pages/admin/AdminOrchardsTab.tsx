/**
 * AdminOrchardsTab — Orchards listing panel for Admin page
 */
import React from 'react';
import type { OrchardOverview } from '@/services/admin.service';
import EmptyState from '@/components/ui/EmptyState';
import ComponentErrorBoundary from '@/components/ui/ComponentErrorBoundary';
import { useTranslation } from '@/i18n';
import { formatNZNumber } from '@/utils/nzFormat';

interface AdminOrchardsTabProps {
    orchards: OrchardOverview[];
    /** No se han podido leer: ni lista ni «no hay huertos» (la página avisa) */
    unread?: boolean;
    onNewOrchard: () => void;
    /** Abre «Estructura del huerto» (temporadas, bloques y filas) de ese huerto */
    onOpenStructure: (orchardId: string) => void;
}

const AdminOrchardsTab: React.FC<AdminOrchardsTabProps> = ({ orchards, unread = false, onNewOrchard, onOpenStructure }) => {
    const { t } = useTranslation();
    return (
    <ComponentErrorBoundary componentName="Orchards">
        <div className="space-y-4">
            <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-text-primary">{t('admin.all_orchards')}</h2>
                <button
                    onClick={onNewOrchard}
                    className="flex items-center gap-1 bg-emerald-600 text-white px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-emerald-700 transition-colors"
                >
                    <span aria-hidden="true" className="material-symbols-outlined text-sm">add</span>
                    {t('admin.new_orchard')}
                </button>
            </div>
            {orchards.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {orchards.map(orch => (
                        <div key={orch.id} className="bg-white rounded-lg border border-border-light shadow-sm p-5">
                            <div className="mb-4">
                                <h3 className="text-base font-semibold text-text-primary">{orch.name}</h3>
                                <p className="text-xs text-text-secondary mt-0.5">{t('admin.rows', { n: orch.total_rows })}</p>
                            </div>
                            <div className="grid grid-cols-2 gap-3 text-center">
                                <div data-testid={`checked-in-${orch.id}`}>
                                    <div className="text-xl font-bold text-text-primary">{orch.checked_in_today ?? '—'}</div>
                                    <div className="text-xs text-text-secondary">{t('admin.checked_in_today')}</div>
                                </div>
                                <div data-testid={`buckets-${orch.id}`}>
                                    <div className="text-xl font-bold text-text-primary">{orch.buckets_today === null ? '—' : formatNZNumber(orch.buckets_today)}</div>
                                    <div className="text-xs text-text-secondary">{t('admin.buckets_today')}</div>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => onOpenStructure(orch.id)}
                                data-testid={`admin-structure-${orch.id}`}
                                className="mt-4 w-full flex items-center justify-center gap-1 rounded-lg border border-border-light px-3 py-1.5 text-xs font-medium text-text-primary hover:bg-background-light"
                            >
                                <span aria-hidden="true" className="material-symbols-outlined text-sm">grid_view</span>
                                {t('admin.structure_btn')}
                            </button>
                        </div>
                    ))}
                </div>
            ) : !unread && (
                <EmptyState icon="apartment" title={t('admin.no_orchards')} compact />
            )}
        </div>
    </ComponentErrorBoundary>
    );
};

export default AdminOrchardsTab;
