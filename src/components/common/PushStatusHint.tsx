/**
 * Debajo del interruptor «Notificaciones» (Mi cuenta y Ajustes del manager):
 * si en este dispositivo llegan los avisos con la app cerrada (push) o por qué no.
 * También por qué no se ha podido encender (bloqueadas, o la app de Android, que no puede).
 * En iPhone/iPad solo con la app instalada en la pantalla de inicio: se dice siempre.
 */
import React from 'react';
import { useTranslation } from '@/i18n';
import { pushService } from '@/services/push.service';

type HintKey =
    | 'settings.push.active'
    | 'settings.push.ios_install'
    | 'settings.push.unsupported'
    | 'settings.push.not_configured'
    | 'settings.push.denied'
    | 'settings.push.none'
    | 'settings.push.open_only';

export function pushHintKey(enabled: boolean, refused = false): HintKey | null {
    const reason = pushService.unavailableReason();
    if (reason === 'ios_needs_install') return 'settings.push.ios_install';
    if (!enabled) {
        const permission = refused ? pushService.getPermissionState() : null;
        if (permission === 'denied') return 'settings.push.denied';
        return permission === 'unsupported' ? 'settings.push.none' : null;
    }
    if (reason === 'unsupported') return 'settings.push.unsupported';
    if (reason === 'not_configured') return 'settings.push.not_configured';
    if (reason === 'denied') return 'settings.push.denied';
    return pushService.isRegistered() ? 'settings.push.active' : 'settings.push.open_only';
}

/** `refused`: se tocó el interruptor y no se pudo encender */
export const PushStatusHint: React.FC<{ enabled: boolean; refused?: boolean }> = ({ enabled, refused }) => {
    const { t } = useTranslation();
    const key = pushHintKey(enabled, refused);
    if (!key) return null;
    const ok = key === 'settings.push.active';
    return (
        <p
            data-testid="push-status"
            className={`mt-2 flex items-start gap-1.5 text-xs ${ok ? 'text-green-700' : 'text-amber-700'}`}
        >
            <span aria-hidden="true" className="material-symbols-outlined text-sm">{ok ? 'notifications_active' : 'info'}</span>
            <span>{t(key)}</span>
        </p>
    );
};

export default PushStatusHint;
