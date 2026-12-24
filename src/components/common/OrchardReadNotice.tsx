/**
 * OrchardReadNotice — la gente, las cubetas y los ajustes del huerto (o sus
 * bloques) no se han podido leer: lo dice, con reintentar. Nada si se leyó bien.
 */
import React from 'react';
import { useHarvestStore } from '@/stores/useHarvestStore';
import LoadFailedNotice from '@/components/ui/LoadFailedNotice';

interface OrchardReadNoticeProps {
    of?: 'dataStatus' | 'blocksStatus';
    className?: string;
}

const OrchardReadNotice: React.FC<OrchardReadNoticeProps> = ({ of = 'dataStatus', className }) => {
    const failed = useHarvestStore(s => s[of] === 'failed');
    const orchardId = useHarvestStore(s => s.orchard?.id);
    const fetchGlobalData = useHarvestStore(s => s.fetchGlobalData);
    if (!failed) return null;
    return <LoadFailedNotice className={className} onRetry={() => fetchGlobalData(orchardId)} />;
};

export default OrchardReadNotice;
