/**
 * OrchardRollCall — el pase de lista de hoy de todo el huerto, para el manager: también quien
 * no sale en el de ningún jefe de equipo (sin equipo, jefes, corredores, prestados de otro
 * huerto) y los equipos cuyo jefe no ha venido. Sin señal funciona igual que el del jefe.
 */
import { useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useAttendance } from '@/hooks/useAttendance';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { useTranslation } from '@/i18n';
import Toast from '@/components/ui/Toast';
import DayClosedBanner from '@/components/common/DayClosedBanner';
import { CouldNotLoad, SavedCopyNotice } from '@/components/common/LoadState';
import { RollCallCard } from '@/components/common/rollcall/RollCallCard';
import { RollCallSummary } from '@/components/common/rollcall/RollCallSummary';
import { useRollCallActions, type RollCallPerson } from '@/components/common/rollcall/useRollCallActions';
import { belongsToOrchard, findElsewhere } from '@/services/harvestMetrics/roster';
import { groupRollCall, type RollCallGroup } from '@/services/rollCallGroups';
import { matchesSearch } from '@/utils/searchText';

/** Los equipos se abren al tocarlos: su jefe ya los ficha; el resto solo lo ficha el manager */
const OPEN_AT_START = ['leads', 'no_team', 'elsewhere'];

export default function OrchardRollCall() {
  const { t } = useTranslation();
  const { appUser } = useAuth();
  const orchardId = appUser?.orchard_id ?? '';
  const roll = useAttendance(appUser ?? undefined, { wholeOrchard: true });
  const { mergedList, status, attendanceKnown, loading, refresh } = roll;
  const { toast, hideToast, onLeaveCount, cardProps } = useRollCallActions(orchardId || undefined, roll);
  const crew = useHarvestStore(s => s.crew);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(OPEN_AT_START));

  const toggle = (id: string) => setOpen(prev => {
    const next = new Set(prev);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  const card = (person: RollCallPerson) => (
    <RollCallCard
      key={person.id}
      {...cardProps(person)}
      tag={person.elsewhere && !person.isPresent ? t('elsewhere.working_at', { orchard: person.elsewhere.orchard_name })
        : belongsToOrchard(person, orchardId) ? undefined : t('tse.elsewhere')}
    />
  );

  const title = (g: RollCallGroup<RollCallPerson>) => g.leader ? t('orchardMap.team.other', { name: g.leader.name })
    : t({ leads: 'mgr.roll.leads', no_team: 'mgr.without_leader', elsewhere: 'tse.elsewhere', team: '' }[g.kind]);

  const searching = query.trim() !== '';
  const found: RollCallPerson[] = searching ? [
    ...mergedList.filter(p => matchesSearch(query, p.name, p.picker_id)).sort((a, b) => a.name.localeCompare(b.name)),
    ...findElsewhere(crew, query, orchardId).filter(p => !mergedList.some(q => q.id === p.id))
      .map(p => ({ ...p, left: false, attendanceRecord: undefined, isPresent: false, onBreak: false, pending: false, breakMissing: false })),
  ] : [];

  return (
    <div className="space-y-4">
      {toast && <Toast message={toast.message} type={toast.type} onClose={hideToast} />}
      <DayClosedBanner />
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <RollCallSummary roll={roll} onLeaveCount={onLeaveCount} />
      </div>

      <div className="space-y-1">
        <input
          type="search" value={query} onChange={e => setQuery(e.target.value)}
          placeholder={t('qc.search_placeholder')} aria-label={t('qc.search_placeholder')}
          className="w-full min-h-[44px] rounded-xl border border-border-light bg-white px-3 text-sm outline-none focus:ring-2 focus:ring-primary"
        />
        <p className="px-1 text-xs text-text-muted">{t('tse.elsewhere_hint')}</p>
      </div>

      {status === 'failed' && <CouldNotLoad onRetry={refresh} />}
      {status === 'stale' && (attendanceKnown
        ? <SavedCopyNotice onRetry={refresh} />
        : <CouldNotLoad title={t('tl.attendance.unknown')} onRetry={refresh} />)}

      {searching ? (
        <div className="space-y-3">
          {found.map(card)}
          {found.length === 0 && <p className="py-8 text-center text-sm text-text-muted">{t('staff.no_results', { q: query.trim() })}</p>}
        </div>
      ) : groupRollCall(mergedList, orchardId).map(g => (
        <section key={g.id} aria-label={title(g)} className="space-y-3">
          <button
            type="button" onClick={() => toggle(g.id)} aria-expanded={open.has(g.id)}
            className="w-full min-h-[48px] flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-left"
          >
            <span className="flex-1 min-w-0 text-sm font-bold text-text-main">{title(g)}</span>
            {attendanceKnown && <span className="text-xs font-semibold text-text-muted">{t('mgr.roll.present_of', { n: g.present, total: g.people.length })}</span>}
            <span aria-hidden="true" className="material-symbols-outlined text-text-muted">{open.has(g.id) ? 'expand_less' : 'expand_more'}</span>
          </button>
          {open.has(g.id) && g.people.map(card)}
        </section>
      ))}

      {!searching && mergedList.length === 0 && !loading && status !== 'failed' && (
        <p className="py-12 text-center text-text-muted">{t('tl.attendance.empty')}</p>
      )}
    </div>
  );
}
