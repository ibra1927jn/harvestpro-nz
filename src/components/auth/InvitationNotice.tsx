import React from 'react';
import { useTranslation } from '@/i18n';
import type { InvitationState } from './useInvitation';

interface InvitationNoticeProps {
  status: Exclude<InvitationState['status'], 'valid'>;
  onRetry: () => void;
}

/** «Registrarse» sin una invitación que sirva: qué ha pasado y qué hacer */
const InvitationNotice: React.FC<InvitationNoticeProps> = ({ status, onRetry }) => {
  const { t } = useTranslation();
  return (
    <div role="status" className="p-4 bg-lilac-50 border border-lilac/15 rounded-xl flex items-start gap-3">
      <span aria-hidden="true" className="material-symbols-outlined text-lilac text-lg mt-0.5">info</span>
      <div className="text-sm text-lilac-dark leading-relaxed">
        <p>{t(`login.invite.${status}`)}</p>
        {status === 'offline' && (
          <button type="button" onClick={onRetry} className="mt-2 underline font-bold">{t('common.retry')}</button>
        )}
      </div>
    </div>
  );
};

export default InvitationNotice;
