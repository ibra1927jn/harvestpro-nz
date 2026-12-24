/**
 * AdminComplianceTab — lo que hay que revisar en la empresa, contado con datos
 * reales. No hay nota ni «cumple la ley»: antes salían 98 %, 95 % y 100 %
 * escritos en el código, y eso la app no lo puede afirmar.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { adminService, UNCLOSED_DAYS, type ComplianceFacts, type OrchardOverview } from '@/services/admin.service';
import ComponentErrorBoundary from '@/components/ui/ComponentErrorBoundary';
import LoadFailedNotice from '@/components/ui/LoadFailedNotice';
import CardSkeleton from '@/components/ui/CardSkeleton';
import { useTranslation } from '@/i18n';
import { formatNZD } from '@/utils/nzFormat';

interface AdminComplianceTabProps {
    orchards: OrchardOverview[];
}

/** value null = no se ha podido leer */
const FactCard: React.FC<{ testId: string; value: number | null; title: string; details?: string }> = ({ testId, value, title, details }) => (
    <div className="text-center" data-testid={testId}>
        <div className={`text-3xl font-bold ${value ? 'text-amber-600' : 'text-text-primary'}`}>{value ?? '—'}</div>
        <div className="text-sm font-semibold text-text-primary mt-1">{title}</div>
        {value !== null && details && <div className="text-xs text-text-muted mt-0.5">{details}</div>}
    </div>
);

const AdminComplianceTab: React.FC<AdminComplianceTabProps> = ({ orchards }) => {
    const { t } = useTranslation();
    const [facts, setFacts] = useState<ComplianceFacts | null>(null);

    const load = useCallback(async () => { setFacts(await adminService.getComplianceFacts()); }, []);
    useEffect(() => { void load(); }, [load]);

    const failed = facts !== null && Object.values(facts).some(part => part === null);

    return (
        <ComponentErrorBoundary componentName="Compliance">
            <div className="space-y-4">
                <h2 className="text-lg font-semibold text-text-primary">{t('admin.check.title')}</h2>
                {failed && <LoadFailedNotice onRetry={() => void load()} />}
                {!facts ? <CardSkeleton lines={4} /> : (
                    <>
                        <div className="bg-white rounded-lg border border-border-light shadow-sm p-5">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                <FactCard
                                    testId="compliance-topped-up"
                                    value={facts.pay?.toppedUp ?? null}
                                    title={t('admin.check.topped_up')}
                                    details={facts.pay ? t('admin.check.topped_up_detail', { total: facts.pay.people, amount: formatNZD(facts.pay.topUp) }) : undefined}
                                />
                                <FactCard
                                    testId="compliance-documents"
                                    value={facts.documents?.expired ?? null}
                                    title={t('admin.check.documents')}
                                    details={facts.documents ? t('admin.check.documents_detail', { n: facts.documents.expiring }) : undefined}
                                />
                                <FactCard testId="compliance-shifts" value={facts.openShifts} title={t('admin.check.open_shifts')} />
                            </div>
                        </div>
                        <div className="bg-white rounded-lg border border-border-light shadow-sm p-5">
                            <h3 className="text-sm font-semibold text-text-primary mb-3">{t('admin.check.not_closed', { n: UNCLOSED_DAYS })}</h3>
                            {orchards.map(orch => (
                                <div key={orch.id} className="flex items-center justify-between py-2 border-b border-border-light last:border-0">
                                    <span className="text-sm font-medium text-text-primary">{orch.name}</span>
                                    <span className="text-sm font-bold text-text-primary" data-testid={`days-not-closed-${orch.id}`}>
                                        {facts.daysNotClosed ? facts.daysNotClosed.get(orch.id)?.length ?? 0 : '—'}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </>
                )}
            </div>
        </ComponentErrorBoundary>
    );
};

export default AdminComplianceTab;
