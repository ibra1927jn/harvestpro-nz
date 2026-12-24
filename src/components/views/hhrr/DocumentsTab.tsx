/**
 * DocumentsTab — HR Document Management (LIVE, not stub)
 *
 * Implementado 2026-04-18:
 * - Lista docs del orchard activo desde hr_documents table (RLS hr_admin/admin/manager)
 * - Upload a bucket privado "hr-documents" con path orchard_id/doc_type/uuid.ext
 * - Badge de expiration (rojo si < 0 días, amber si < 60d)
 * - Delete con confirmation (primero el archivo; si falla, sigue en la lista)
 * - Download via signed URL (5 min expiry)
 */
import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { useDialogA11y } from '@/hooks/useDialogA11y';
import {
    hrDocumentsRepository,
    HR_DOCUMENT_TYPE_LABELS,
    type HRDocumentRow,
    type HRDocumentType,
} from '@/repositories/hr-documents.repository';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { useOrchardLoad } from '@/hooks/useOrchardLoad';
import { NotReadYet, isUnread } from '@/components/common/LoadState';
import { logger } from '@/utils/logger';
import { daysBetweenYMD, todayNZST } from '@/utils/nzst';
import { userRepository2, type StaffMember } from '@/repositories/user.repository';
import { useAuth } from '@/context/AuthContext';
import FilterBar from '@/components/ui/FilterBar';
import { openWhenReady } from '@/utils/openWhenReady';
import { docTypeLabel } from './docTypeLabel';
import { personWithRef } from '@/services/hhrr/hrLogic';
import { bringIntoView } from '@/utils/bringIntoView';
import { useTranslation } from '@/i18n';

const daysUntil = (ymd: string | null): number | null => (ymd ? daysBetweenYMD(todayNZST(), ymd) : null);

function formatBytes(bytes: number | null): string {
    if (!bytes) return '—';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Documentos que se pintan de una vez (con 300 personas hay más de 1000) */
const PAGE_SIZE = 50;

/** Para buscar sin tildes ni macrones: «Pérez» = «perez», «Māhina» = «mahina» */
const searchable = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const DocumentsTab: React.FC = () => {
    const { t } = useTranslation();
    const orchardId = useHarvestStore(s => s.orchard?.id);
    const [docs, setDocs] = useState<HRDocumentRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [uploadOpen, setUploadOpen] = useState(false);
    const [err, setErr] = useState<string | null>(null);
    /** El error es de leer (se puede volver a pedir), no de borrar o abrir uno */
    const [loadFailed, setLoadFailed] = useState(false);
    const { status: orchardStatus, retry: reloadOrchard } = useOrchardLoad('team');
    // Plantilla de la empresa: a quién pertenece cada documento
    const [staff, setStaff] = useState<StaffMember[]>([]);
    const nameById = useMemo(() => new Map(staff.map(s => [s.id, personWithRef(s)])), [staff]);
    const nameOf = useCallback(
        (d: HRDocumentRow) => nameById.get(d.picker_id || d.user_id || '') ?? '—',
        [nameById]
    );
    const [search, setSearch] = useState('');
    const [shown, setShown] = useState(PAGE_SIZE);
    const matching = useMemo(() => {
        const words = searchable(search).split(/\s+/).filter(Boolean);
        if (words.length === 0) return docs;
        return docs.filter(d => {
            const text = searchable(`${nameOf(d)} ${d.title}`);
            return words.every(w => text.includes(w));
        });
    }, [docs, search, nameOf]);

    const reload = useCallback(async () => {
        if (!orchardId) return;
        setLoading(true);
        try {
            // RRHH trabaja con toda la empresa (la gente rota entre huertos)
            const [rows, people] = await Promise.all([
                hrDocumentsRepository.listAll(),
                userRepository2.getStaff().catch(() => null),
            ]);
            setDocs(rows);
            if (people) setStaff(people);
            // Sin la plantilla los documentos salen, pero sin saber de quién son
            setLoadFailed(!people);
            setErr(people ? null : t('hr.load_partial'));
        } catch (e) {
            logger.error('[DocumentsTab] load failed:', e);
            setLoadFailed(true);
            setErr(e instanceof Error ? e.message : t('hr.docs.load_failed'));
        } finally {
            setLoading(false);
        }
    }, [orchardId, t]);

    useEffect(() => {
        reload();
    }, [reload]);

    const handleDelete = async (doc: HRDocumentRow) => {
        if (!confirm(t('hr.docs.confirm_delete', { title: doc.title }))) return;
        try {
            await hrDocumentsRepository.softDelete(doc.id, doc.storage_path);
            setDocs(prev => prev.filter(d => d.id !== doc.id));
            if (!loadFailed) setErr(null);
        } catch (e) {
            logger.error('[DocumentsTab] delete failed:', e);
            setErr(t('hr.docs.delete_failed', { title: doc.title }));
        }
    };

    const handleDownload = async (doc: HRDocumentRow) => {
        try {
            const opened = await openWhenReady(() => hrDocumentsRepository.getSignedUrl(doc.storage_path));
            if (!opened) setErr(t('hr.docs.tab_blocked'));
        } catch (e) {
            logger.error('[DocumentsTab] download failed:', e);
            setErr(e instanceof Error ? e.message : t('hr.docs.download_failed'));
        }
    };

    if (!orchardId) {
        if (isUnread(orchardStatus)) return <NotReadYet status={orchardStatus} onRetry={reloadOrchard} />;
        return (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
                <p className="text-sm font-medium text-amber-800">{t('hr.docs.select_orchard')}</p>
            </div>
        );
    }

    return (
        <div className="space-y-4">
            {err && (
                <div ref={bringIntoView} role="alert" className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-red-800 text-sm">
                    {err}
                    {loadFailed && <button type="button" onClick={() => void reload()} className="min-h-11 px-3 font-bold underline">{t('common.retry')}</button>}
                </div>
            )}

            {/* Upload panel */}
            <div className="bg-white rounded-xl p-6 shadow-sm border border-border-light">
                <div className="flex items-center justify-between">
                    <div>
                        <h3 className="font-bold text-text-primary mb-1">{t('hr.docs.title')}</h3>
                        <p className="text-sm text-text-secondary">{t('hr.docs.subtitle')}</p>
                    </div>
                    <button
                        data-testid="hr-docs-upload-btn"
                        onClick={() => setUploadOpen(true)}
                        className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-sm transition-colors"
                    >
                        <span aria-hidden="true" className="material-symbols-outlined text-base align-middle mr-1">cloud_upload</span>
                        {t('hr.docs.upload')}
                    </button>
                </div>
            </div>

            {loading && (
                <div data-testid="hr-docs-loading" className="text-center py-8 text-text-secondary">{t('common.loading')}</div>
            )}

            {!loading && !err && docs.length === 0 && (
                <div data-testid="hr-docs-empty" className="bg-slate-50 rounded-xl p-8 text-center border border-dashed border-slate-200">
                    <span aria-hidden="true" className="material-symbols-outlined text-5xl text-slate-300 mb-2 block">folder_open</span>
                    <p className="text-sm text-text-secondary">{t('hr.docs.empty')}</p>
                </div>
            )}

            {!loading && docs.length > 0 && (
                <FilterBar
                    searchValue={search}
                    onSearchChange={value => { setSearch(value); setShown(PAGE_SIZE); }}
                    searchPlaceholder={t('hr.docs.search')}
                    filters={[]}
                    activeFilters={{}}
                    onFilterChange={() => undefined}
                    onClearAll={() => { setSearch(''); setShown(PAGE_SIZE); }}
                />
            )}

            {!loading && docs.length > 0 && matching.length === 0 && (
                <p className="text-sm text-text-secondary text-center py-6">{t('hr.docs.no_match')}</p>
            )}

            {!loading && matching.length > 0 && (
                <div data-testid="hr-docs-list" className="space-y-2">
                    {matching.slice(0, shown).map(doc => {
                        const days = daysUntil(doc.expires_at);
                        const expBadge =
                            days === null ? null :
                            days < 0 ? <span className="ml-2 inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-700">{t('hr.docs.expired_days', { n: Math.abs(days) })}</span> :
                            days < 60 ? <span className="ml-2 inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-700">{t('hr.docs.expires_in', { n: days })}</span> :
                            <span className="ml-2 inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">OK</span>;
                        return (
                            <div key={doc.id} data-testid={`hr-doc-${doc.id}`} className="bg-white rounded-xl p-4 shadow-sm border border-border-light flex items-center gap-3">
                                <div className="size-10 rounded-lg bg-indigo-50 flex items-center justify-center">
                                    <span aria-hidden="true" className="material-symbols-outlined text-indigo-600">description</span>
                                </div>
                                <div className="flex-1 min-w-0">
                                    <h4 className="font-bold text-text-primary text-sm truncate">
                                        {doc.title}
                                        {expBadge}
                                    </h4>
                                    <p className="text-xs text-text-secondary">
                                        {nameOf(doc)} · {docTypeLabel(t, doc.document_type)} · {formatBytes(doc.file_size_bytes)}
                                    </p>
                                </div>
                                <button aria-label={t('hr.docs.download')}
                                    data-testid={`hr-doc-download-${doc.id}`}
                                    onClick={() => handleDownload(doc)}
                                    className="text-indigo-600 hover:text-indigo-800 p-1"
                                    title={t('hr.docs.download')}
                                >
                                    <span aria-hidden="true" className="material-symbols-outlined">download</span>
                                </button>
                                <button aria-label={t('hr.docs.delete')}
                                    data-testid={`hr-doc-delete-${doc.id}`}
                                    onClick={() => handleDelete(doc)}
                                    className="text-red-500 hover:text-red-700 p-1"
                                    title={t('hr.docs.delete')}
                                >
                                    <span aria-hidden="true" className="material-symbols-outlined">delete</span>
                                </button>
                            </div>
                        );
                    })}
                    {matching.length > shown && (
                        <button
                            type="button"
                            data-testid="hr-docs-more"
                            onClick={() => setShown(n => n + PAGE_SIZE)}
                            className="w-full py-3 rounded-xl border border-border-light bg-white text-sm font-bold text-indigo-600 hover:bg-indigo-50"
                        >
                            {t('hr.docs.show_more', { shown, total: matching.length })}
                        </button>
                    )}
                </div>
            )}

            {uploadOpen && (
                <UploadModal
                    orchardId={orchardId}
                    staff={staff}
                    onClose={() => setUploadOpen(false)}
                    onUploaded={() => {
                        setUploadOpen(false);
                        reload();
                    }}
                />
            )}
        </div>
    );
};

// ── Upload Modal ─────────────────────────────────────────

interface UploadModalProps {
    orchardId: string;
    staff: StaffMember[];
    onClose: () => void;
    onUploaded: () => void;
}

const UploadModal: React.FC<UploadModalProps> = ({ orchardId, staff, onClose, onUploaded }) => {
    const { t } = useTranslation();
    const dialogRef = useRef<HTMLDivElement>(null);
    useDialogA11y(dialogRef, { onClose });
    const { appUser } = useAuth();
    const [personId, setPersonId] = useState('');
    const [file, setFile] = useState<File | null>(null);
    const [title, setTitle] = useState('');
    const [docType, setDocType] = useState<HRDocumentType>('employment_agreement');
    const [expiresAt, setExpiresAt] = useState<string>('');
    const [notes, setNotes] = useState('');
    const [uploading, setUploading] = useState(false);
    const [err, setErr] = useState<string | null>(null);

    const handleSubmit = async () => {
        const person = staff.find(s => s.id === personId);
        if (!person || !file || !title.trim()) {
            setErr(t('hr.docs.required'));
            return;
        }
        if (file.size === 0) { setErr(t('hr.contracts.pdf_empty')); return; }
        setUploading(true);
        setErr(null);
        try {
            await hrDocumentsRepository.upload(file, {
                // Huerto de la persona (o el activo); plantilla → picker_id, oficina → user_id
                orchardId: person.orchard_id || orchardId,
                pickerId: person.source === 'staff' ? person.id : null,
                userId: person.source === 'office' ? person.id : null,
                uploadedBy: appUser?.id ?? null,
                documentType: docType,
                title: title.trim(),
                expiresAt: expiresAt || null,
                notes: notes.trim() || null,
            });
            onUploaded();
        } catch (e) {
            setErr(e instanceof Error ? e.message : t('hr.docs.upload_failed'));
        } finally {
            setUploading(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="hr-upload-title" className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
                <h3 id="hr-upload-title" className="font-bold text-lg">{t('hr.docs.upload_title')}</h3>

                {err && <div role="alert" className="bg-red-50 border border-red-200 text-red-800 text-sm rounded px-3 py-2">{err}</div>}

                <label className="block">
                    <span className="text-sm font-medium">{t('hr.docs.employee')}</span>
                    <select
                        data-testid="upload-person"
                        value={personId}
                        onChange={e => setPersonId(e.target.value)}
                        className="mt-1 block w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
                    >
                        <option value="">{t('hr.docs.choose_person')}</option>
                        {[...staff].sort((a, b) => a.full_name.localeCompare(b.full_name)).map(s => (
                            <option key={s.id} value={s.id}>{personWithRef(s)}</option>
                        ))}
                    </select>
                </label>

                <label className="block">
                    <span className="text-sm font-medium">{t('hr.docs.file')}</span>
                    <input
                        data-testid="upload-file"
                        type="file"
                        onChange={e => setFile(e.target.files?.[0] ?? null)}
                        className="mt-1 block w-full text-sm"
                    />
                </label>

                <label className="block">
                    <span className="text-sm font-medium">{t('broadcast.title_label')}</span>
                    <input
                        data-testid="upload-title"
                        type="text"
                        value={title}
                        onChange={e => setTitle(e.target.value)}
                        className="mt-1 block w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
                    />
                </label>

                <label className="block">
                    <span className="text-sm font-medium">{t('hr.docs.type')}</span>
                    <select
                        data-testid="upload-type"
                        value={docType}
                        onChange={e => setDocType(e.target.value as HRDocumentType)}
                        className="mt-1 block w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
                    >
                        {Object.keys(HR_DOCUMENT_TYPE_LABELS).map(value => (
                            <option key={value} value={value}>{docTypeLabel(t, value)}</option>
                        ))}
                    </select>
                </label>

                <label className="block">
                    <span className="text-sm font-medium">{t('hr.docs.expires_optional')}</span>
                    <input
                        data-testid="upload-expires"
                        type="date"
                        value={expiresAt}
                        onChange={e => setExpiresAt(e.target.value)}
                        className="mt-1 block w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
                    />
                </label>

                <label className="block">
                    <span className="text-sm font-medium">{t('hr.docs.notes')}</span>
                    <textarea
                        data-testid="upload-notes"
                        rows={2}
                        value={notes}
                        onChange={e => setNotes(e.target.value.slice(0, 500))}
                        className="mt-1 block w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
                    />
                </label>

                <div className="flex gap-2 pt-2">
                    <button
                        onClick={onClose}
                        disabled={uploading}
                        className="flex-1 px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium"
                    >
                        {t('common.cancel')}
                    </button>
                    <button
                        data-testid="upload-submit"
                        onClick={handleSubmit}
                        disabled={uploading}
                        className="flex-1 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-bold disabled:opacity-50"
                    >
                        {uploading ? t('hr.docs.uploading') : t('hr.docs.upload')}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default DocumentsTab;
