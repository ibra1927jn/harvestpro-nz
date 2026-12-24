/** La frase de una alerta de RRHH en el idioma de quien mira (el servicio solo da los datos) */
import type { Locale, TFunction } from '@/i18n';
import { statusLabel } from '@/i18n/statusLabel';
import type { ComplianceAlert } from '@/services/hhrr/hhrr.types';
import { formatNZDate } from '@/utils/nzFormat';
import { docTypeLabel } from './docTypeLabel';

export function alertText(t: TFunction, locale: Locale, { about }: Pick<ComplianceAlert, 'about'>): string {
    if (about.kind === 'contract_over') return t('hr.alert.contract_over');
    const { kind, subtype, days } = about;
    const when = days < 0 ? 'past' : days === 0 ? 'today' : days === 1 ? 'tomorrow' : 'days';
    return t(`hr.alert.${kind === 'contract' ? 'contract' : 'doc'}_${when}`, {
        type: statusLabel(t, subtype).toLowerCase(),
        doc: docTypeLabel(t, subtype),
        n: Math.abs(days),
        date: formatNZDate(about.date, 'medium', locale),
    });
}
