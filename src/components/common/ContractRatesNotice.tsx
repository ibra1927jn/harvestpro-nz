/**
 * ContractRatesNotice — no se han podido leer los contratos: el pago de hoy sale
 * con el salario mínimo y se queda corto para quien tiene una tarifa mayor.
 */
import React from 'react';
import LoadFailedNotice from '@/components/ui/LoadFailedNotice';
import { useTranslation } from '@/i18n';
import { loadContractRates } from '@/stores/contractRates';
import { useHarvestStore } from '@/stores/useHarvestStore';

const ContractRatesNotice: React.FC<{ className?: string }> = ({ className }) => {
    const { t } = useTranslation();
    const failed = useHarvestStore(s => s.contractsStatus === 'failed');
    if (!failed) return null;
    return <LoadFailedNotice className={className} message={t('dashboard.wage.contracts_unread')} onRetry={loadContractRates} />;
};

export default ContractRatesNotice;
