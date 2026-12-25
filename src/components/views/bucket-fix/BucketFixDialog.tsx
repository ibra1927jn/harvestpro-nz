/**
 * Confirmar una corrección de cubetas: motivo obligatorio y, al pasarlas, a quién.
 * Si el servidor dice que no, el porqué sale aquí y lo escrito se queda.
 */
import { useState } from 'react';
import ModalOverlay from '@/components/ui/ModalOverlay';
import type { BucketPerson, CorrectionAction } from '@/repositories/bucket-corrections.repository';
import { useTranslation } from '@/i18n';
import { matchesSearch } from '@/utils/searchText';

interface BucketFixDialogProps {
    action: CorrectionAction;
    count: number;
    owner: BucketPerson;
    /** Quién puede recibirlas (solo al pasarlas) */
    people: BucketPerson[];
    saving: boolean;
    error: string | null;
    onConfirm: (reason: string, toPickerId: string | null) => void;
    onClose: () => void;
}

const inputClass = 'w-full min-h-11 px-3 rounded-xl border border-border-medium bg-white text-sm text-text-main';

export default function BucketFixDialog({ action, count, owner, people, saving, error, onConfirm, onClose }: BucketFixDialogProps) {
    const { t } = useTranslation();
    const [query, setQuery] = useState('');
    const [target, setTarget] = useState<string | null>(null);
    const [reason, setReason] = useState('');
    const moving = action === 'reassign';
    const ready = !!reason.trim() && (!moving || !!target) && !saving;
    const title = t(`bfix.${action}`);
    const candidates = moving ? people.filter(p => p.picker_id !== owner.picker_id && matchesSearch(query, p.name, p.code)) : [];

    return (
        <ModalOverlay onClose={onClose} isStatic={saving} ariaLabel={title}>
            <form className="p-5 space-y-4" onSubmit={e => { e.preventDefault(); if (ready) onConfirm(reason.trim(), target); }}>
                <div>
                    <h2 className="text-lg font-black text-text-main">{title}</h2>
                    <p className="text-sm font-medium text-text-sub">{owner.name} ({owner.code}) · {t('bfix.count', { n: count })}</p>
                </div>

                {moving && (
                    <fieldset className="space-y-2">
                        <legend className="text-sm font-bold text-text-main">{t('bfix.who_picked')}</legend>
                        <input type="search" value={query} onChange={e => setQuery(e.target.value)} disabled={saving}
                            aria-label={t('bfix.search')} placeholder={t('bfix.search')} className={inputClass} />
                        <div className="max-h-[32vh] overflow-y-auto rounded-xl border border-border-light divide-y divide-border-light">
                            {candidates.map(p => (
                                <button key={p.picker_id} type="button" aria-pressed={target === p.picker_id} disabled={saving}
                                    onClick={() => setTarget(p.picker_id)}
                                    className={`flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left text-sm text-text-main ${target === p.picker_id ? 'bg-green-100' : ''}`}>
                                    <span className="min-w-0 flex-1 break-words font-semibold">{p.name} <span className="font-normal text-text-muted">{p.code}</span></span>
                                    {target === p.picker_id && <span aria-hidden="true" className="material-symbols-outlined text-green-700">check</span>}
                                </button>
                            ))}
                            {candidates.length === 0 && <p className="p-3 text-sm text-text-muted">{t('ui.no_results')}</p>}
                        </div>
                    </fieldset>
                )}

                <input type="text" value={reason} onChange={e => setReason(e.target.value)} disabled={saving} maxLength={500}
                    aria-label={t('tse.reason_placeholder')} placeholder={t('tse.reason_placeholder')} className={inputClass} />

                {action !== 'put_back' && <p className="text-xs text-text-sub">{t(moving ? 'bfix.price_hint' : 'bfix.remove_hint')}</p>}
                {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800">{error}</p>}

                <div className="flex gap-3">
                    <button type="button" onClick={onClose} disabled={saving}
                        className="flex-1 min-h-12 rounded-xl border-2 border-border-light px-3 text-sm font-bold text-text-main">
                        {t('common.cancel')}
                    </button>
                    <button type="submit" disabled={!ready}
                        className={`flex-1 min-h-12 rounded-xl px-3 text-sm font-bold text-white disabled:opacity-50 ${action === 'remove' ? 'bg-red-600' : 'bg-primary'}`}>
                        {saving ? t('common.loading') : moving ? t('bfix.reassign_n', { n: count }) : title}
                    </button>
                </div>
            </form>
        </ModalOverlay>
    );
}
