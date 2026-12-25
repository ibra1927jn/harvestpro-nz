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
import { matchCode } from '@/services/scanLookup';
import { docTypeLabel } from './docTypeLabel';
import { roleLabel } from '@/i18n/roleLabel';
import { statusLabel } from '@/i18n/statusLabel';
import { useTranslation } from '@/i18n';
import { formatNZD, formatNZDate } from '@/utils/nzFormat';
import { logger } from '@/utils/logger';
import { CouldNotLoad } from '@/components/common/LoadState';

/** Guarda un cambio de la persona; devuelve un mensaje si no se pudo */
type ChangePerson = (employee: Employee, changes: Partial<Employee>) => Promise<string | null>;
type FieldProps = { employee: Employee; employees: Employee[]; onChange: ChangePerson };
type Outcome = { ok: boolean; text: string } | null;

const FIELD = 'mt-1 block w-full min-h-11 rounded-xl border border-border-light bg-white px-3 text-sm font-medium normal-case text-text-main';

const Result: React.FC<{ outcome: Outcome }> = ({ outcome }) =>
    outcome && <p role={outcome.ok ? 'status' : 'alert'} className={`mt-1 text-sm ${outcome.ok ? 'text-emerald-700' : 'text-red-700'}`}>{outcome.text}</p>;

interface EmployeeDrawerProps {
    employee: Employee | null;
    /** Toda la plantilla: de ahí salen los team leaders y quién tiene cada ID */
    employees: Employee[];
    /** Sin esto la ficha solo se lee */
    onChange?: ChangePerson;
    onClose: () => void;
}

/** Nombre o ID de la pegatina mal escritos en el alta: así salían en el archivo de nómina */
const NameAndIdFields: React.FC<FieldProps> = ({ employee, employees, onChange }) => {
    const { t } = useTranslation();
    // null = sin tocar: lo que diga la lista, que otra persona pudo corregir mientras
    const [name, setName] = useState<string | null>(null);
    const [code, setCode] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState<Outcome>(null);
    useEffect(() => { setName(null); }, [employee.full_name]);
    useEffect(() => { setCode(null); }, [employee.code]);
    const typed = { full_name: (name ?? employee.full_name).trim(), code: (code ?? employee.code ?? '').trim() };
    const changes: Partial<Employee> = {
        ...(typed.full_name !== employee.full_name && { full_name: typed.full_name }),
        ...(typed.code !== (employee.code ?? '') && { code: typed.code }),
    };

    const save = async () => {
        const [holder] = changes.code ? matchCode(employees.filter(e => e.id !== employee.id), changes.code, e => [e.code]) : [];
        if (holder) { setResult({ ok: false, text: t('addPicker.badge_taken', { badge: typed.code, name: holder.full_name }) }); return; }
        setBusy(true);
        setResult(null);
        const problem = await onChange(employee, changes);
        setResult(problem ? { ok: false, text: problem } : { ok: true, text: t('account.details.saved') });
        setBusy(false);
    };

    return (
        <section className="space-y-3">
            <label className="block text-xs font-bold uppercase text-text-muted">{t('addPicker.full_name')}
                <input value={name ?? employee.full_name} onChange={e => setName(e.target.value)} className={FIELD} />
            </label>
            <label className="block text-xs font-bold uppercase text-text-muted">{t('tl.team.picker_id')}
                <input value={code ?? employee.code ?? ''} onChange={e => setCode(e.target.value)} maxLength={100} autoComplete="off" autoCapitalize="off" className={`${FIELD} font-mono`} />
            </label>
            <p className="text-xs text-text-secondary">
                {employee.status === 'terminated' && `${t('hr.file.id_free')} `}{t('hr.file.id_hint')}
            </p>
            <button type="button" onClick={() => void save()} disabled={busy || !typed.full_name || !typed.code || Object.keys(changes).length === 0}
                className="min-h-11 w-full rounded-xl bg-indigo-600 px-4 text-sm font-bold text-white disabled:opacity-40">{t('common.save')}</button>
            <Result outcome={result} />
        </section>
    );
};

/** Equipo de un picker: el team leader no puede pasarlo a otro y remite a RRHH */
const TeamField: React.FC<FieldProps> = ({ employee, employees, onChange }) => {
    const { t } = useTranslation();
    const current = employee.team_leader_id ?? '';
    // Mientras se guarda y se vuelve a leer la lista, lo elegido
    const [chosen, setChosen] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState<Outcome>(null);
    useEffect(() => { setChosen(null); }, [current]);

    // Los de su huerto que siguen trabajando, y el que tiene aunque ya no esté
    const leaders = employees
        .filter(e => e.id === current || (e.role === 'team_leader' && e.status !== 'terminated' && (!employee.orchard_id || e.orchard_id === employee.orchard_id)))
        .sort((a, b) => a.full_name.localeCompare(b.full_name));

    const save = async (value: string) => {
        setChosen(value);
        setBusy(true);
        setResult(null);
        const problem = await onChange(employee, { team_leader_id: value || null });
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
                    className={FIELD}
                >
                    <option value="">{t('addPicker.no_team')}</option>
                    {leaders.map(l => <option key={l.id} value={l.id}>{personWithRef(l)}</option>)}
                </select>
            </label>
            <Result outcome={result} />
        </section>
    );
};

const EmployeeDrawer: React.FC<EmployeeDrawerProps> = ({ employee, employees, onChange, onClose }) => {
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

                {onChange && employee.source !== 'office' && <NameAndIdFields key={employee.id} employee={employee} employees={employees} onChange={onChange} />}
                {onChange && employee.source !== 'office' && employee.role === 'picker' && employee.status !== 'terminated' && (
                    <TeamField key={`team ${employee.id}`} employee={employee} employees={employees} onChange={onChange} />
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
