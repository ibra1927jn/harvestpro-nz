/** Elegir contraseña nueva tras el enlace del correo (mismas reglas que Mi cuenta → Seguridad) */
import { useState, type FormEvent } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useMFA } from '@/hooks/useMFA';
import { useTranslation } from '@/i18n';
import { PASSWORD_MIN } from '@/schemas/account.schemas';
import { accountService, type AccountErrorCode } from '@/services/account.service';
import { announce } from '@/services/announcer';
import { passwordRecoveryDone } from '@/services/passwordRecovery';
import { logger } from '@/utils/logger';
import { AccountField, AccountPrimaryButton, AccountStatusLine, type AccountStatus } from '@/components/common/account/accountUi';
import { MFAVerify } from '@/components/MFAVerify';

export default function NewPasswordScreen({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const { signOut, userEmail } = useAuth();
  const { checkMFAStatus } = useMFA();
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<AccountStatus>(null);
  const [factorId, setFactorId] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setStatus(null);
    const result = await accountService.setNewPassword(next, repeat);
    if (result.ok) {
      passwordRecoveryDone();
      announce(t('account.security.password_changed'));
      onDone();
      return;
    }
    const code = result.error.code as AccountErrorCode;
    if (code === 'CODE_NEEDED') {
      // Rol de campo con un 2FA propio: el servidor pide el código para cambiarla
      const factors = await checkMFAStatus().catch(error => {
        logger.warn('[NewPassword] Could not read the 2FA factors:', error);
        return null;
      });
      const factor = factors?.factors.find(f => f.status === 'verified');
      if (factor) setFactorId(factor.id);
    }
    setStatus({ kind: 'error', code });
    setBusy(false);
  };

  if (factorId) {
    return (
      <MFAVerify
        factorId={factorId}
        onSuccess={() => {
          setFactorId(null);
          void save();
        }}
        onCancel={() => setFactorId(null)}
      />
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background-light p-4">
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void save();
        }}
        aria-labelledby="new-password-title"
        className="w-full max-w-sm bg-surface-white rounded-2xl border border-border-light shadow-sm p-6 space-y-4"
      >
        <h1 id="new-password-title" className="text-xl font-black text-text-main">
          {t('recovery.title')}
        </h1>
        <p className="text-sm text-text-sub">{t('recovery.desc')}</p>
        {/* Para que el gestor de contraseñas la guarde con su cuenta */}
        <input type="email" name="username" autoComplete="username" value={userEmail} readOnly hidden />
        <AccountField
          id="new-password"
          label={t('account.security.new_password')}
          hint={t('account.security.password_hint', { n: PASSWORD_MIN })}
          type="password"
          autoComplete="new-password"
          value={next}
          onChange={e => setNext(e.target.value)}
          disabled={busy}
          required
        />
        <AccountField
          id="new-password-repeat"
          label={t('account.security.repeat_password')}
          type="password"
          autoComplete="new-password"
          value={repeat}
          onChange={e => setRepeat(e.target.value)}
          disabled={busy}
          required
        />
        <AccountStatusLine status={status} />
        <AccountPrimaryButton type="submit" disabled={busy || !next || !repeat}>
          {t('recovery.save')}
        </AccountPrimaryButton>
        <p className="text-xs text-text-muted">{t('recovery.other_devices')}</p>
        <button
          type="button"
          onClick={() => void signOut()}
          disabled={busy}
          className="w-full min-h-[44px] text-sm font-semibold text-text-sub underline"
        >
          {t('common.sign_out')}
        </button>
      </form>
    </div>
  );
}
