/**
 * BucketFixView — «Corregir cubetas»: las de una persona en un día, para pasarlas a quien
 * las recogió, quitarlas de la paga o devolverlas. La usan el manager (su huerto) y el
 * admin (el que elija).
 *
 * Va directo al servidor (correct_buckets): comprueba rol, huerto, día y semana de pago, y
 * deja antes, después, quién y por qué. Sin señal no se encola: otra persona podría estar
 * cambiando las mismas cubetas, y aquí se dice.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Toast from '@/components/ui/Toast';
import { NotReadYet, SavedCopyNotice } from '@/components/common/LoadState';
import { useToast } from '@/hooks/useToast';
import { queryClient, queryKeys } from '@/config/queryClient';
import { useTranslation } from '@/i18n';
import type { TFunction } from '@/i18n';
import { serverErrorText } from '@/i18n/serverErrorText';
import { isKnownVariety } from '@/i18n/varietyLabel';
import {
    bucketCorrectionsRepository as repo,
    type BucketPerson,
    type CorrectionAction,
    type PersonBucket,
} from '@/repositories/bucket-corrections.repository';
import { dayClosureRepository } from '@/repositories/day-closure.repository';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { logger } from '@/utils/logger';
import { formatNZDate } from '@/utils/nzFormat';
import { todayNZST, toNZST } from '@/utils/nzst';
import { matchesSearch } from '@/utils/searchText';
import BucketFixDialog from './BucketFixDialog';

const inputClass = 'min-h-11 w-full rounded-xl border border-border-medium bg-white px-3 text-sm text-text-main';
/** "10:32:05", hora de NZ: con segundos se ve la que se escaneó dos veces */
const clock = (iso: string) => toNZST(new Date(iso)).slice(11, 19);

/** Lee lo de `key`; la respuesta tardía de otro día o de otra persona no se enseña bajo esta */
function useRead<T>(key: string, read: () => Promise<T>) {
    const [result, setResult] = useState<{ key: string; data?: T; failed: boolean } | null>(null);
    const latest = useRef({ key, read });
    latest.current = { key, read };
    const reload = useCallback(async () => {
        const asked = latest.current;
        const settle = (next: { data?: T; failed: boolean }) => {
            if (latest.current.key === asked.key) setResult(r => ({ ...(r?.key === asked.key ? r : {}), key: asked.key, ...next }));
        };
        try {
            settle({ data: await asked.read(), failed: false });
        } catch (e) {
            logger.warn('[BucketFix] Could not read:', e);
            settle({ failed: true });
        }
    }, []);
    useEffect(() => { void reload(); }, [key, reload]);
    const own = result?.key === key ? result : null;
    return { data: own?.data, failed: !!own?.failed, reload };
}

/** Día cerrado: quién lo reabre y dónde */
const dayClosedText = (t: TFunction) => t('bfix.day_closed', { tab: t('nav.timesheets'), button: t('day.reopen') });

/** Por qué no se cambió: los textos de siempre hablan de cubetas que llegan tarde, no de corregirlas */
function whyNot(t: TFunction, error: unknown): string {
    const message = (error as { message?: string } | null)?.message ?? '';
    if (/PAY_WEEK_CLOSED/.test(message)) return t('bfix.week_closed');
    if (/DAY_CLOSED/.test(message)) return dayClosedText(t);
    if (/BUCKET_CHANGED/.test(message)) return t('bfix.changed');
    return serverErrorText(t, error);
}

export default function BucketFixView({ orchardId }: { orchardId: string }) {
    const { t, locale } = useTranslation();
    const { toast, showToast, hideToast } = useToast();
    const [day, setDay] = useState(todayNZST);
    const [query, setQuery] = useState('');
    const [person, setPerson] = useState<BucketPerson | null>(null);
    const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const [pending, setPending] = useState<{ action: CorrectionAction; ids: string[] } | null>(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const people = useRead(`${orchardId}|${day}`, () => repo.peopleOfDay(orchardId, day));
    const buckets = useRead(`${orchardId}|${day}|${person?.picker_id ?? ''}`,
        (): Promise<PersonBucket[]> => (person ? repo.bucketsOf(orchardId, person.picker_id, day) : Promise.resolve([])));
    // Si no se puede saber, se deja: el servidor lo vuelve a comprobar y lo dice
    const closure = useRead(`${orchardId}|${day}`, () => dayClosureRepository.getForDate(orchardId, day));
    const closed = closure.data?.status === 'closed';

    const open = (p: BucketPerson | null) => { setPerson(p); setPicked(new Set()); setFrom(''); setTo(''); };
    const ask = (action: CorrectionAction, ids: string[]) => { setError(null); setPending({ action, ids }); };
    const toggle = (id: string) => setPicked(prev => {
        const next = new Set(prev);
        if (!next.delete(id)) next.add(id);
        return next;
    });

    const confirm = async (reason: string, toPickerId: string | null) => {
        if (!pending || !person) return;
        setSaving(true);
        setError(null);
        try {
            const n = await repo.correct({ action: pending.action, bucketIds: pending.ids, pickerId: person.picker_id, reason, toPickerId });
            setPending(null);
            setPicked(new Set());
            showToast(t('bfix.done', { n }), 'success');
            // Las cifras de la semana que hay en memoria (payInputs.ts) son ya las de antes
            void queryClient.invalidateQueries({ queryKey: queryKeys.attendance.all });
            // Los números de hoy de la app, sin esperar al canal en vivo
            const { orchard, fetchGlobalData } = useHarvestStore.getState();
            if (day === todayNZST() && orchard?.id === orchardId) void fetchGlobalData();
        } catch (e) {
            setError(whyNot(t, e));
        } finally {
            setSaving(false);
        }
        void people.reload();
        void buckets.reload();
        void closure.reload();
    };

    const shownPeople = (people.data ?? []).filter(p =>
        query.trim() ? matchesSearch(query, p.name, p.code) : p.buckets + p.taken_out > 0);
    const visible = (buckets.data ?? []).filter(b => {
        const at = clock(b.scanned_at).slice(0, 5);
        return (!from || at >= from) && (!to || at <= to);
    });
    const chosen = visible.filter(b => picked.has(b.id) && !b.taken_out).map(b => b.id);
    // Al deshacer un cambio de pegatinas, las que se acaban de pasar aquí no vuelven con las demás
    const untouched = visible.filter(b => !b.taken_out && b.change !== 'reassign').map(b => b.id);

    const timeField = (label: string, value: string, set: (v: string) => void) => (
        <label className="flex-1 text-xs font-bold text-text-sub">
            {label}
            <input type="time" value={value} onChange={e => set(e.target.value)} className={inputClass} />
        </label>
    );

    const bucketRow = (b: PersonBucket) => {
        const note = b.taken_out ? t('bfix.is_out') : b.change === 'reassign' ? t('bfix.moved_from', { name: b.change_from ?? '?' }) : null;
        const text = (
            <span className="min-w-0 flex-1 py-2 text-sm">
                <span className={`font-bold tabular-nums ${b.taken_out ? 'text-text-muted line-through' : 'text-text-main'}`}>{clock(b.scanned_at)}</span>
                <span className="text-text-sub">
                    {b.row_number !== null && ` · ${t('panel.picker.row', { n: b.row_number })}`}{isKnownVariety(b.variety) && ` · ${b.variety}`}
                </span>
                {b.scanned_by_name && <span className="block text-xs text-text-muted">{t('bfix.scanned_by', { name: b.scanned_by_name })}</span>}
                {b.quality_grade === 'reject' && <span className="block text-xs font-bold text-red-700">{t('bfix.not_paid')}</span>}
                {note && <span className="block break-words text-xs font-bold text-amber-800">{note}{b.change_reason && `: ${b.change_reason}`}</span>}
            </span>
        );
        return (
            <li key={b.id} className="px-3">
                {b.taken_out || closed ? (
                    <div className="flex min-h-12 items-center gap-3">
                        {text}
                        {!closed && (
                            <button type="button" onClick={() => ask('put_back', [b.id])} className="min-h-11 shrink-0 px-2 text-xs font-bold text-primary underline">
                                {t('bfix.put_back')}
                            </button>
                        )}
                    </div>
                ) : (
                    <label className="flex min-h-12 items-center gap-3">
                        <input type="checkbox" checked={picked.has(b.id)} onChange={() => toggle(b.id)} className="size-5 shrink-0" />
                        {text}
                    </label>
                )}
            </li>
        );
    };

    const listOf = (unread: boolean, failed: boolean, retry: () => unknown, content: () => React.ReactNode) => (
        unread ? <NotReadYet status={failed ? 'failed' : 'loading'} onRetry={retry} /> : (
            <>
                {failed && <SavedCopyNotice onRetry={retry} />}
                {content()}
            </>
        )
    );
    const empty = (text: string) => <p className="rounded-xl border border-border-light bg-white p-6 text-center text-sm text-text-muted">{text}</p>;

    return (
        <div className="mx-auto max-w-3xl space-y-4 p-4 pb-36">
            {toast && <Toast message={toast.message} type={toast.type} onClose={hideToast} />}
            <div>
                <h2 className="text-xl font-black text-text-main">{t('nav.buckets')}</h2>
                <p className="text-sm text-text-sub">{t('bfix.subtitle')}</p>
            </div>

            <div className="flex gap-3">
                <label className="flex-1 text-xs font-bold text-text-sub">
                    {t('bfix.day')}
                    <input type="date" value={day} max={todayNZST()} onChange={e => { if (e.target.value) { setDay(e.target.value); setPicked(new Set()); } }} className={inputClass} />
                </label>
                {!person && (
                    <label className="flex-1 text-xs font-bold text-text-sub">
                        {t('bfix.search')}
                        <input type="search" value={query} onChange={e => setQuery(e.target.value)} className={inputClass} />
                    </label>
                )}
            </div>

            {closed && (
                <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-medium text-amber-900">{dayClosedText(t)}</p>
            )}

            {!person && listOf(!people.data, people.failed, people.reload, () => shownPeople.length === 0
                ? empty(query.trim() ? t('ui.no_results') : t('bfix.empty', { date: formatNZDate(day, 'medium', locale) }))
                : (
                    <ul className="divide-y divide-border-light overflow-hidden rounded-xl border border-border-light bg-white">
                        {shownPeople.map(p => (
                            <li key={p.picker_id}>
                                <button type="button" onClick={() => open(p)} className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left">
                                    <span className="min-w-0 flex-1 break-words text-sm font-bold text-text-main">
                                        {p.name} <span className="font-normal text-text-muted">{p.code}</span>
                                    </span>
                                    <span className="shrink-0 text-right text-xs font-semibold text-text-sub">
                                        {t('bfix.count', { n: p.buckets })}
                                        {p.taken_out > 0 && <span className="block text-amber-800">{t('bfix.count_out', { n: p.taken_out })}</span>}
                                    </span>
                                    <span aria-hidden="true" className="material-symbols-outlined text-text-muted">chevron_right</span>
                                </button>
                            </li>
                        ))}
                    </ul>
                ))}

            {person && (
                <>
                    <div className="flex items-center gap-2">
                        <button type="button" onClick={() => open(null)} aria-label={t('common.back')} className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-border-light bg-white">
                            <span aria-hidden="true" className="material-symbols-outlined">arrow_back</span>
                        </button>
                        <h3 className="min-w-0 break-words text-base font-black text-text-main">{person.name} <span className="font-normal text-text-muted">{person.code}</span></h3>
                    </div>
                    {listOf(!buckets.data, buckets.failed, buckets.reload, () => buckets.data?.length === 0
                        ? empty(t('bfix.empty', { date: formatNZDate(day, 'medium', locale) }))
                        : (
                            <>
                                <div className="flex gap-3">
                                    {timeField(t('bfix.from'), from, setFrom)}
                                    {timeField(t('bfix.to'), to, setTo)}
                                </div>
                                {!closed && untouched.length > 0 && (
                                    <button type="button" onClick={() => setPicked(new Set(untouched))} className="min-h-11 rounded-xl border border-border-medium bg-white px-4 text-sm font-bold text-text-main">
                                        {t('bfix.select_all', { n: untouched.length })}
                                    </button>
                                )}
                                {visible.length === 0
                                    ? empty(t('bfix.none_shown'))
                                    : <ul className="divide-y divide-border-light rounded-xl border border-border-light bg-white">{visible.map(bucketRow)}</ul>}
                            </>
                        ))}
                    {!closed && chosen.length > 0 && createPortal(
                        <div className="fixed inset-x-4 bottom-20 z-40 mx-auto max-w-xl space-y-2 rounded-xl border border-border-medium bg-white p-3 shadow-lg lg:bottom-4">
                            <div className="flex items-center justify-between">
                                <p className="text-sm font-bold text-text-main" aria-live="polite">{t('tse.batch.selected', { n: chosen.length })}</p>
                                <button type="button" onClick={() => setPicked(new Set())} className="min-h-11 px-3 text-sm font-bold text-text-sub">{t('common.cancel')}</button>
                            </div>
                            <div className="flex gap-2">
                                <button type="button" onClick={() => ask('reassign', chosen)} className="min-h-12 flex-1 rounded-xl bg-primary px-2 text-sm font-bold text-white">{t('bfix.reassign')}</button>
                                <button type="button" onClick={() => ask('remove', chosen)} className="min-h-12 flex-1 rounded-xl border-2 border-red-600 bg-white px-2 text-sm font-bold text-red-700">{t('bfix.remove')}</button>
                            </div>
                        </div>,
                        document.body, // la animación de la página dejaría un «fixed» de dentro al final de la lista
                    )}
                    {pending && (
                        <BucketFixDialog action={pending.action} count={pending.ids.length} owner={person} people={people.data ?? []}
                            saving={saving} error={error} onConfirm={(reason, target) => { void confirm(reason, target); }} onClose={() => setPending(null)} />
                    )}
                </>
            )}
        </div>
    );
}
