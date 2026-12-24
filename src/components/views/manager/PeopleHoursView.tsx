/**
 * PeopleHoursView — las horas de todo el huerto, en la pantalla del manager: el pase de lista
 * de hoy y las hojas de cualquier día. Antes solo el jefe de equipo tenía las de su equipo, y
 * las de corredores, jefes y gente sin equipo no las podía ver ni corregir nadie.
 */
import React, { Suspense, useState } from 'react';
import { useTranslation } from '@/i18n';
import OrchardRollCall from './OrchardRollCall';

const TimesheetEditor = React.lazy(() => import('./TimesheetEditor'));

interface PeopleHoursViewProps {
  orchardId: string;
  /** Abre las hojas de ese día (desde el aviso de turnos sin salida) */
  initialDate?: string;
}

export default function PeopleHoursView({ orchardId, initialDate }: PeopleHoursViewProps) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'roll_call' | 'timesheets'>(initialDate ? 'timesheets' : 'roll_call');

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 pb-24 md:p-6">
      <div className="flex rounded-xl border border-border-light bg-white p-1">
        {(['roll_call', 'timesheets'] as const).map(m => (
          <button
            key={m} type="button" onClick={() => setMode(m)} aria-pressed={mode === m}
            className={`flex-1 min-h-[44px] rounded-lg text-sm font-bold ${mode === m ? 'bg-primary text-white' : 'text-text-sub hover:bg-slate-50'}`}
          >
            {t(`nav.${m}`)}
          </button>
        ))}
      </div>
      {mode === 'roll_call' ? <OrchardRollCall /> : (
        <Suspense fallback={<p role="status" className="py-12 text-center text-sm text-text-muted">{t('common.loading')}</p>}>
          <TimesheetEditor orchardId={orchardId} initialDate={initialDate} />
        </Suspense>
      )}
    </div>
  );
}
