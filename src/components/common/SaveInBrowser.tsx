/**
 * SaveInBrowser — envuelve los botones que descargan o imprimen un fichero. En la app de
 * Android, donde no se guardaría nada, sale en su lugar dónde hacerlo.
 */
import React from 'react';
import { useTranslation } from '@/i18n';
import { canSaveFiles } from '@/utils/saveFile';

const SaveInBrowser: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const { t } = useTranslation();
    if (canSaveFiles()) return <>{children}</>;
    return <p className="text-sm font-medium text-text-muted">{t('common.save_in_browser')}</p>;
};

export default SaveInBrowser;
