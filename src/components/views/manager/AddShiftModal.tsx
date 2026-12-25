/**
 * AddShiftModal — el turno de un día en que nadie fichó a esa persona: no se podía añadir
 * desde ninguna pantalla y, con cubetas ese día, la semana de pago no se cerraba.
 * El servidor mira quién puede, que no se pise con otro turno, el día y la semana
 * (manage-attendance `add_shift`); queda sin aprobar. Va directo, como las correcciones.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import ModalOverlay from '@/components/ui/ModalOverlay';
import { CouldNotLoad } from '@/components/common/LoadState';
import { pickerCrudRepository, type ShiftPerson } from '@/repositories/picker-crud.repository';
import { attendanceService } from '@/services/attendance.service';
import { findElsewhere } from '@/services/harvestMetrics/roster';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { useTranslation } from '@/i18n';
import { serverErrorText } from '@/i18n/serverErrorText';
import { logger } from '@/utils/logger';
import { matchesSearch } from '@/utils/searchText';
import { todayNZST } from '@/utils/nzst';
import { BREAK_MAX_MINUTES, EMPTY_CORRECTION, buildCorrectionUpdates, correctionProblem, type CorrectionForm } from './timesheet-utils';

interface AddShiftModalProps {
  orchardId: string;
  /** Día que se estaba mirando */
  date: string;
  /** Solo estas personas (team leader: su equipo) */
  pickerIds?: string[];
  onClose: () => void;
  onAdded: (name: string, date: string) => void;
}

type Person = Pick<ShiftPerson, 'id' | 'name' | 'picker_id' | 'status'> & { elsewhere?: boolean };

const field = 'w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-2 text-sm text-text-main disabled:opacity-50';
const label = 'block text-xs font-bold text-text-sub';

export default function AddShiftModal({ orchardId, date: firstDate, pickerIds, onClose, onAdded }: AddShiftModalProps) {
  const { t } = useTranslation();
  const crew = useHarvestStore(s => s.crew);
  const [date, setDate] = useState(firstDate);
  const [staff, setStaff] = useState<ShiftPerson[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [person, setPerson] = useState<Person | null>(null);
  const [form, setForm] = useState<CorrectionForm>(EMPTY_CORRECTION);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Según el día: quien se dio de baja después también pudo trabajar
  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    pickerCrudRepository.listForShift(orchardId, date)
      .then(rows => { if (!cancelled) setStaff(rows); })
      .catch((err: unknown) => {
        logger.warn('[AddShift] People could not be read:', err);
        if (!cancelled) setFailed(true);
      });
    return () => { cancelled = true; };
  }, [orchardId, date, attempt]);

  const people = useMemo<Person[]>(() => {
    const here = (staff ?? []).filter(p => !pickerIds || pickerIds.includes(p.id));
    // El team leader no puede fichar a gente de otro huerto: el servidor lo rechaza
    const elsewhere = pickerIds ? [] : findElsewhere(crew, query, orchardId).filter(p => !here.some(q => q.id === p.id));
    return [
      ...here.filter(p => matchesSearch(query, p.name, p.picker_id)),
      ...elsewhere.map(p => ({ id: p.id, name: p.name, picker_id: p.picker_id, status: p.status, elsewhere: true })),
    ];
  }, [staff, pickerIds, crew, query, orchardId]);

  // El id va con lo escrito: reenviar lo mismo tras perder la respuesta no lo repite, y con
  // otras horas es otro turno (con el mismo id se daría por guardado lo anterior)
  const sent = useRef({ content: '', id: '' });

  const save = async () => {
    if (!person || !date || !form.checkIn || !form.checkOut) { setError(t('tse.add.choose')); return; }
    const day = { date, check_in: null, check_out: null, break_start: null, break_end: null, break_minutes: null };
    const { check_in, check_out, break_start, break_minutes } = buildCorrectionUpdates(day, form);
    const problem = correctionProblem(day, form, { check_in, check_out, break_start });
    if (problem) { setError(t(problem)); return; }
    if (!check_in || !check_out) return;

    const reason = form.reason.trim();
    const content = [person.id, check_in, check_out, break_start, break_minutes, reason].join('|');
    if (sent.current.content !== content) sent.current = { content, id: crypto.randomUUID() };
    setError(null);
    setSaving(true);
    try {
      await attendanceService.addShift({ clientId: sent.current.id, pickerId: person.id, orchardId, check_in, check_out, break_start, break_minutes }, reason);
      onAdded(person.name, date);
    } catch (err) {
      setError(serverErrorText(t, err));
      setSaving(false);
    }
  };

  const input = (key: keyof CorrectionForm, text: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className={label}>{text}
      <input {...props} className={field} value={form[key]} onChange={e => { const { value } = e.target; setForm(f => ({ ...f, [key]: value })); }} />
    </label>
  );

  return (
    <ModalOverlay onClose={onClose} isStatic={saving} ariaLabel={t('tse.add_missing')}>
      <div className="p-4 space-y-3">
        <h3 className="text-lg font-bold text-text-main">{t('tse.add_missing')}</h3>

        {person ? (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2">
            <PersonLine person={person} />
            <button type="button" onClick={() => setPerson(null)} disabled={saving} aria-label={t('hr.agenda.person_required')} className="size-11 shrink-0 text-text-sub">
              <span aria-hidden="true" className="material-symbols-outlined">close</span>
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <input
              type="search" className={field} value={query} onChange={e => setQuery(e.target.value)}
              placeholder={t('qc.search_placeholder')} aria-label={t('qc.search_placeholder')}
            />
            {failed ? <CouldNotLoad onRetry={() => setAttempt(n => n + 1)} /> : !staff ? (
              <p role="status" className="py-4 text-center text-sm text-text-muted">{t('common.loading')}</p>
            ) : (
              <ul className="max-h-48 divide-y divide-border-light overflow-y-auto rounded-lg border border-border-light">
                {people.map(p => (
                  <li key={p.id}>
                    <button type="button" onClick={() => setPerson(p)} className="w-full min-h-[44px] px-3 py-1.5 text-left hover:bg-amber-50">
                      <PersonLine person={p} />
                    </button>
                  </li>
                ))}
                {people.length === 0 && <li className="px-3 py-3 text-sm text-text-muted">{t('staff.no_results', { q: query })}</li>}
              </ul>
            )}
            {!pickerIds && <p className="text-xs text-text-muted">{t('tse.elsewhere_hint')}</p>}
          </div>
        )}

        <label className={label}>{t('tse.date')}
          <input type="date" className={field} value={date} max={todayNZST()} onChange={e => setDate(e.target.value)} />
        </label>
        <div className="grid grid-cols-2 gap-2">
          {input('checkIn', t('tse.check_in_time'), { type: 'time' })}
          {input('checkOut', t('tse.check_out_time'), { type: 'time' })}
          {input('breakStart', t('tse.break_start'), { type: 'time' })}
          {input('breakMinutes', t('tse.break_minutes'), { type: 'number', min: 0, max: BREAK_MAX_MINUTES, placeholder: '30', disabled: !form.breakStart })}
        </div>
        {input('reason', t('tse.reason_placeholder'), { type: 'text', maxLength: 500 })}

        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-800">{error}</p>}

        <div className="flex gap-2">
          <button type="button" onClick={onClose} disabled={saving} className="flex-1 min-h-[48px] rounded-xl border border-border-light bg-white text-sm font-bold text-text-sub">
            {t('common.cancel')}
          </button>
          <button type="button" onClick={() => void save()} disabled={saving} className="flex-1 min-h-[48px] rounded-xl bg-amber-600 text-sm font-bold text-white hover:bg-amber-700 disabled:opacity-50">
            {t('common.save')}
          </button>
        </div>
      </div>
    </ModalOverlay>
  );
}

function PersonLine({ person }: { person: Person }) {
  const { t } = useTranslation();
  const note = person.elsewhere ? t('tse.elsewhere') : person.status === 'active' ? null : t('tse.left');
  return (
    <span className="block min-w-0">
      <span className="block truncate text-sm font-semibold text-text-main">{person.name}</span>
      <span className="block text-xs text-text-muted">
        {person.picker_id}
        {note && <span className="ml-2 font-semibold text-amber-700">{note}</span>}
      </span>
    </span>
  );
}
