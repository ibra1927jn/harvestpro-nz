/**
 * EmployeeDrawer — ficha de una persona en RRHH › Employees (auditoría 2026-10-23, E).
 *
 * Antes la fila y la flecha no abrían nada. Reúne lo que RRHH ya tiene:
 * contrato vigente (de la lista), documentos (hr_documents), ausencias
 * (leave_requests) y el semáforo «qué falta» para el alta completa.
 */
import React, { useEffect, useState } from 'react';
import Drawer from '@/components/ui/Drawer';
import type { Employee } from '@/services/hhrr.service';
import { leaveService, type LeaveRequest } from '@/services/leave.service';
import { hrDocumentsRepository, type HRDocumentRow } from '@/repositories/hr-documents.repository';
import { loadOrchardNames } from '@/repositories/pay-rates.repository';
import { personWithRef } from '@/services/hhrr/hrLogic';
import { docTypeLabel } from './docTypeLabel';
import { roleLabel } from '@/i18n/roleLabel';
import { statusLabel } from '@/i18n/statusLabel';
import { useTranslation } from '@/i18n';
import { formatNZD, formatNZDate } from '@/utils/nzFormat';
import { logger } from '@/utils/logger';
import { CouldNotLoad } from '@/components/common/LoadState';

type ChangeTeam = (employee: Employee, teamLeaderId: string | null) => Promise<string | null>;

interface EmployeeDrawerProps {
    employee: Employee | null;
    /** Toda la plantilla: de ahí salen los team leaders */
    employees: Employee[];
    /** Cambiar de equipo; devuelve un mensaje si no se pudo guardar */
    onChangeTeam?: ChangeTeam;
    onClose: () => void;
}

/** Equipo de un picker: el team leader no puede pasarlo a otro y remite a RRHH */
const TeamField: React.FC<{ employee: Employee; employees: Employee[]; onChangeTeam: ChangeTeam }> = ({ employee, employees, onChangeTeam }) => {
    const { t } = useTranslation();
    const current = employee.team_leader_id ?? '';
    // Mientras se guarda y se vuelve a leer la lista, lo elegido
    const [chosen, setChosen] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
    useEffect(() => { setChosen(null); }, [current]);

    // Los de su huerto que siguen trabajando, y el que tiene aunque ya no esté
    const leaders = employees
        .filter(e => e.id === current || (e.role === 'team_leader' && e.status !== 'terminated' && (!employee.orchard_id || e.orchard_id === employee.orchard_id)))
        .sort((a, b) => a.full_name.localeCompare(b.full_name));

    const save = async (value: string) => {
        setChosen(value);
        setBusy(true);
        setResult(null);
        const problem = await onChangeTeam(employee, value || null);
        if (problem) setChosen(null);
        setResult(problem ? { ok: false, text: problem } : { ok: true, text: t('hr.file.team_changed') });
        setBusy(false);
    };

    return (
        <section>
            <label className="block text-xs font-bold uppercase text-text-muted">{t('addPicker.team')}
                <select
                    value={chosen ?? current}
                    disabled={busy}
                    onChange={e => void save(e.target.value)}
                    className="mt-1 block w-full min-h-11 rounded-xl border border-border-light bg-white px-3 text-sm font-medium normal-case text-text-main"
                >
                    <option value="">{t('addPicker.no_team')}</option>
                    {leaders.map(l => <option key={l.id} value={l.id}>{personWithRef(l)}</option>)}
                </select>
            </label>
            {result && <p role={result.ok ? 'status' : 'alert'} className={`mt-1 text-sm ${result.ok ? 'text-emerald-700' : 'text-red-700'}`}>{result.text}</p>}
        </section>
    );
};

const EmployeeDrawer: React.FC<EmployeeDrawerProps> = ({ employee, employees, onChangeTeam, onClose }) => {
    const { t, locale } = useTranslation();
    const [docs, setDocs] = useState<HRDocumentRow[]>([]);
    const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
    const [loading, setLoading] = useState(false);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [orchards, setOrchards] = useState<Record<string, string>>({});
    const personId = employee?.id;

    useEffect(() => {
        if (!personId) return;
        let cancelled = false;
        setLoading(true);
        setFailed(false);
        Promise.all([hrDocumentsRepository.listByPerson(personId), leaveService.listByPerson(personId)])
            .then(([d, l]) => { if (!cancelled) { setDocs(d); setLeaves(l); } })
            .catch(e => { logger.warn('[HR] Could not load the person file:', e); if (!cancelled) setFailed(true); })
            .finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
    }, [personId, attempt]);

    const isOpen = !!employee;
    useEffect(() => {
        if (isOpen) loadOrchardNames().then(setOrchards).catch(() => undefined);
    }, [isOpen]);

    if (!employee) return null;
    const hasContract = !!employee.contract_id;

    return (
        <Drawer isOpen={!!employee} onClose={onClose} title={personWithRef(employee)} icon="badge">
            <div className="space-y-5 p-1" data-testid="employee-drawer">
                <p className="text-sm text-text-secondary">
                    {[roleLabel(t, employee.role), employee.orchard_id && orchards[employee.orchard_id], employee.email].filter(Boolean).join(' · ')}
                </p>

                {onChangeTeam && employee.source !== 'office' && employee.role === 'picker' && employee.status !== 'terminated' && (
                    <TeamField key={employee.id} employee={employee} employees={employees} onChangeTeam={onChangeTeam} />
                )}

                <section>
                    <h4 className="text-xs font-bold uppercase text-text-muted mb-2">{t('hr.file.contract')}</h4>
                    {hasContract ? (
                        <dl className="grid grid-cols-2 gap-y-1 text-sm">
                            <dt className="text-text-secondary">{t('hr.contract_type')}</dt>
                            <dd>{statusLabel(t, employee.contract_type)}</dd>
                            <dt className="text-text-secondary">{t('hr.file.from')}</dt>
                            <dd>{formatNZDate(employee.contract_start, 'medium', locale)}</dd>
                            <dt className="text-text-secondary">{t('hr.file.to')}</dt>
                            <dd>{employee.contract_end ? formatNZDate(employee.contract_end, 'medium', locale) : t('hr.file.open_ended')}</dd>
                            <dt className="text-text-secondary">{t('hr.file.rate')}</dt>
                            <dd>{formatNZD(employee.hourly_rate)}/h</dd>
                            <dt className="text-text-secondary">{t('hr.file.signed_copy')}</dt>
                            <dd>{employee.documents_unread ? '—' : employee.contract_document ? t('hr.file.yes') : t('hr.file.no')}</dd>
                        </dl>
                    ) : (
                        <p className="text-sm text-amber-700">{t('hr.missing.contract')}</p>
                    )}
                </section>

                <section>
                    <h4 className="text-xs font-bold uppercase text-text-muted mb-2">{t('hr.file.missing')}</h4>
                    {employee.missing_items && employee.missing_items.length > 0 ? (
                        <ul className="flex flex-wrap gap-1" data-testid="employee-missing">
                            {employee.missing_items.map(item => (
                                <li key={item} className="px-2 py-0.5 rounded-md text-xs font-bold border bg-amber-50 text-amber-700 border-amber-200">{t(`hr.missing.${item}`)}</li>
                            ))}
                        </ul>
                    ) : employee.documents_unread ? <p className="text-sm text-text-muted">—</p> : (
                        <p className="text-sm text-emerald-700">{t('hr.missing.none')}</p>
                    )}
                </section>

                {loading && <p className="text-sm text-text-muted">{t('hr.file.loading')}</p>}
                {failed && !loading && <CouldNotLoad title={t('hr.file.load_failed')} onRetry={() => setAttempt(n => n + 1)} />}

                {!loading && !failed && (
                    <>
                        <section>
                            <h4 className="text-xs font-bold uppercase text-text-muted mb-2">{t('hr.file.documents', { n: docs.length })}</h4>
                            {docs.length === 0 ? <p className="text-sm text-text-muted">{t('hr.file.no_documents')}</p> : (
                                <ul className="space-y-1 text-sm">
                                    {docs.map(d => (
                                        <li key={d.id} className="flex justify-between gap-2">
                                            <span>{docTypeLabel(t, d.document_type)}</span>
                                            <span className="text-text-secondary">{d.expires_at ? t('hr.file.expires', { date: formatNZDate(d.expires_at, 'medium', locale) }) : formatNZDate(d.uploaded_at, 'medium', locale)}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>
                        <section>
                            <h4 className="text-xs font-bold uppercase text-text-muted mb-2">{t('hr.file.leave', { n: leaves.length })}</h4>
                            {leaves.length === 0 ? <p className="text-sm text-text-muted">{t('hr.file.no_leave')}</p> : (
                                <ul className="space-y-1 text-sm">
                                    {leaves.map(l => (
                                        <li key={l.id} className="flex justify-between gap-2">
                                            <span>{t(`leave.type.${l.type}`)} · {formatNZDate(l.start_date, 'dayMonth', locale)}{l.end_date !== l.start_date ? ` → ${formatNZDate(l.end_date, 'dayMonth', locale)}` : ''}</span>
                                            <span className="text-text-secondary">{statusLabel(t, l.status)}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>
                    </>
                )}
            </div>
        </Drawer>
    );
};

export default EmployeeDrawer;
