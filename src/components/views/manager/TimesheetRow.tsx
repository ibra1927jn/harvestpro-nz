/**
 * TimesheetRow — una fila del editor de hojas de horas (ver o corregir).
 */
import { todayNZST } from '@/utils/nzst';
import { AttendanceRow, BREAK_MAX_MINUTES, CorrectionForm, buildCorrectionUpdates, endsNextDay, formatTime, calculateHours, isAbnormal, isBreakUnfinished, isMealBreakMissing, reviewStatusOf } from './timesheet-utils';
import { statusLabel } from '@/i18n/statusLabel';
import { useTranslation } from '@/i18n';

/** 44 px al dedo; en la tabla de escritorio, más pequeño */
const iconButton = 'min-h-[44px] min-w-[44px] lg:min-h-0 lg:min-w-0 lg:p-2 rounded-lg transition-colors';

interface TimesheetRowProps {
  record: AttendanceRow;
  isEditing: boolean;
  form: CorrectionForm;
  saving: boolean;
  onChangeForm: (patch: Partial<CorrectionForm>) => void;
  onStartEdit: (record: AttendanceRow) => void;
  onCancel: () => void;
  onSave: (record: AttendanceRow) => void;
  /** Selección múltiple para corregir en lote (casilla al principio de la fila) */
  selected?: boolean;
  onToggleSelect?: (record: AttendanceRow) => void;
  /** Otra acción sobre la hoja abierta (el admin quita un turno que no existió) */
  extra?: { label: string; run: (record: AttendanceRow) => void };
}

export default function TimesheetRow({
  record, isEditing, form, saving, onChangeForm, onStartEdit, onCancel, onSave,
  selected = false, onToggleSelect, extra,
}: TimesheetRowProps) {
  const { t } = useTranslation();
  const hours = calculateHours(record);
  const unclosed = !!record.check_in && !record.check_out && record.date < todayNZST();
  const abnormal = isAbnormal(hours);
  const breakMissing = isMealBreakMissing(record);
  const review = reviewStatusOf(record);
  // Turno que pasa de medianoche: al corregir, según la hora que se está poniendo
  const nextDay = endsNextDay(isEditing
    ? { date: record.date, check_out: buildCorrectionUpdates(record, form).check_out ?? record.check_out }
    : record);

  // Por debajo de lg la fila es una ficha: casilla, nombre y lápiz arriba; entrada, salida,
  // descanso y horas, cada una con su nombre, debajo. Corrigiendo, los campos van de dos en dos
  const cell = 'block lg:table-cell lg:px-4 lg:py-3';
  const captioned = `${cell} before:block before:content-[attr(data-label)] before:whitespace-nowrap before:text-[11px] before:font-semibold before:text-text-muted lg:before:hidden`;
  const timeInput = 'w-full lg:w-24 min-h-[44px] lg:min-h-0 px-2 py-1 border border-amber-300 rounded-lg bg-white text-sm focus:ring-2 focus:ring-amber-500 outline-none disabled:opacity-50';

  return (
    <tr
      className={`relative grid items-start gap-x-2 gap-y-2 px-3 py-3 lg:table-row ${isEditing ? 'grid-cols-2' : 'grid-cols-[1fr_1fr_1.6fr_1fr]'} border-t border-border-light first:border-t-0 lg:first:border-t ${abnormal ? 'bg-red-50' : ''} ${isEditing || selected ? 'bg-amber-50' : ''}`}
    >
      {/* Casilla de selección (lote) */}
      {onToggleSelect && (
        <td className={`${isEditing ? 'hidden' : 'absolute left-0.5 top-1 size-11 flex items-center justify-center'} lg:static lg:table-cell lg:size-auto lg:pl-4 lg:pr-1 lg:py-3`}>
          <input
            type="checkbox"
            checked={selected}
            onChange={() => onToggleSelect(record)}
            disabled={saving}
            aria-label={t('tse.select_of', { name: record.picker?.name ?? '' })}
            className="size-5 lg:size-4 accent-amber-600"
          />
        </td>
      )}

      {/* Picker Name */}
      <td className={`${cell} ${isEditing ? 'col-span-2' : 'col-span-4 min-h-10 pl-9 pr-10'}`}>
        <div className="font-medium text-text-main">
          {record.picker?.name || t('common.unknown')}
        </div>
        <div className="text-xs text-text-muted">{record.picker?.picker_id}</div>
        {/* Lo que decidió Nómina / el manager sobre esta hoja (antes el TL no lo veía) */}
        {review === 'approved' && (
          <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
            <span aria-hidden="true" className="material-symbols-outlined text-sm">verified</span>
            {t('tse.review.approved')}
          </span>
        )}
        {review === 'rejected' && (
          <span className="mt-1 flex items-start gap-1 rounded-lg bg-red-50 border border-red-200 px-2 py-0.5 text-[11px] font-semibold text-red-700">
            <span aria-hidden="true" className="material-symbols-outlined text-sm">block</span>
            {record.rejection_reason
              ? t('tse.review.rejected', { reason: record.rejection_reason })
              : t('tse.review.rejected_no_reason')}
          </span>
        )}
      </td>

      {/* Check-In */}
      <td data-label={t('tse.check_in')} className={captioned}>
        {isEditing ? (
          <input
            type="time"
            value={form.checkIn}
            onChange={e => onChangeForm({ checkIn: e.target.value })}
            title={t('tse.check_in_time')}
            aria-label={t('tse.check_in_time')}
            className={timeInput}
          />
        ) : (
          <span className="font-mono">{formatTime(record.check_in)}</span>
        )}
      </td>

      {/* Check-Out */}
      <td data-label={t('tse.check_out')} className={captioned}>
        {isEditing ? (
          <input
            type="time"
            value={form.checkOut}
            onChange={e => onChangeForm({ checkOut: e.target.value })}
            title={t('tse.check_out_time')}
            aria-label={t('tse.check_out_time')}
            className={timeInput}
          />
        ) : (
          <span
            className={`font-mono ${!record.check_out ? 'text-red-500' : ''}`}
          >
            {!record.check_out && (
              <span aria-hidden="true" className="material-symbols-outlined text-sm inline mr-1 text-red-500">
                warning
              </span>
            )}
            {formatTime(record.check_out)}
          </span>
        )}
        {nextDay && (
          <span className="ml-1 text-xs font-semibold text-amber-700" title={t('tse.next_day_title')}>{t('tse.next_day')}</span>
        )}
      </td>

      {/* Break (descanso de 30 min no pagado, lo anota el team leader; solo se descuenta si está anotado) */}
      <td data-label={t('tse.break')} className={`${captioned} ${isEditing ? 'col-span-2' : ''}`}>
        {isEditing ? (
          <div className="flex gap-3 lg:flex-col lg:gap-1">
            <input
              type="time"
              value={form.breakStart}
              onChange={e => onChangeForm({ breakStart: e.target.value })}
              title={t('tse.break_start')}
              aria-label={t('tse.break_start')}
              className={timeInput}
            />
            <input
              type="number"
              min={0}
              max={BREAK_MAX_MINUTES}
              step={1}
              value={form.breakMinutes}
              onChange={e => onChangeForm({ breakMinutes: e.target.value })}
              disabled={!form.breakStart}
              title={t('tse.break_minutes')}
              aria-label={t('tse.break_minutes')}
              placeholder="30"
              className={timeInput}
            />
          </div>
        ) : record.break_start ? (
          <>
            <span className="font-mono">{formatTime(record.break_start)}</span>
            {record.break_minutes != null && (
              <span className="ml-1 text-xs text-text-muted">{t('tse.break_length', { n: record.break_minutes })}</span>
            )}
            {isBreakUnfinished(record) && (
              // Nadie marcó el fin: se descuentan los minutos de la fila hasta que se confirme
              <span className="flex items-center gap-1 text-xs font-semibold text-amber-700" title={t('tse.break_unfinished_title', { n: record.break_minutes ?? 30 })}>
                <span aria-hidden="true" className="material-symbols-outlined text-sm">warning</span>
                {t('tse.break_unfinished')}
              </span>
            )}
          </>
        ) : breakMissing ? (
          // Sin anotar en un turno de más de 4 h: no se descuenta nada, hay que anotarlo
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700" title={t('tse.break_missing_title')}>
            <span aria-hidden="true" className="material-symbols-outlined text-sm">warning</span>
            {t('tse.break_missing')}
          </span>
        ) : (
          <span className="text-xs text-text-muted">—</span>
        )}
      </td>

      {/* Hours */}
      <td data-label={t('pay.col.hours')} className={isEditing ? 'hidden lg:table-cell lg:px-4 lg:py-3' : captioned}>
        <span
          className={`font-mono font-bold ${abnormal || unclosed ? 'text-red-600' : 'text-text-sub'}`}
          title={unclosed ? t('tse.unclosed_title') : undefined}
        >
          {hours !== null ? `${hours}h` : unclosed ? t('tse.not_closed') : '—'}
        </span>
        {abnormal && (
          <span aria-hidden="true" className="material-symbols-outlined text-sm inline ml-1 text-red-500">
            warning
          </span>
        )}
      </td>

      {/* Status (en la ficha del móvil, solo si dice algo: con turno ya se sabe que vino) */}
      <td className={isEditing || (!record.corrected_at && record.status === 'present') ? 'hidden lg:table-cell lg:px-4 lg:py-3' : `${cell} col-span-4`}>
        {record.corrected_at ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-100 text-amber-700 rounded-full text-xs font-medium">
            <span aria-hidden="true" className="material-symbols-outlined text-xs">edit</span>
            {t('tse.corrected_badge')}
          </span>
        ) : (
          <span className="text-xs text-text-muted">{statusLabel(t, record.status)}</span>
        )}
      </td>

      {/* Actions */}
      <td className={isEditing ? `${cell} col-span-2 text-right` : 'absolute right-1 top-1 lg:static lg:table-cell lg:px-4 lg:py-3 text-right whitespace-nowrap'}>
        {isEditing ? (
          <div className="space-y-2">
            <input
              type="text"
              placeholder={t('tse.reason_placeholder')}
              value={form.reason}
              onChange={e => onChangeForm({ reason: e.target.value })}
              className="w-full min-h-[44px] lg:min-h-0 px-2 py-1 border border-amber-300 rounded-lg bg-white text-sm focus:ring-2 focus:ring-amber-500 outline-none"
            />
            <div className="flex gap-3 lg:gap-1 justify-end">
              <button
                onClick={onCancel}
                className={`${iconButton} text-text-muted hover:text-text-sub`}
                aria-label={t('tse.cancel_edit')}
                disabled={saving}
              >
                <span aria-hidden="true" className="material-symbols-outlined text-base">close</span>
              </button>
              <button
                onClick={() => onSave(record)}
                disabled={saving || !form.reason.trim()}
                className={`${iconButton} text-green-700 hover:text-green-800 disabled:opacity-50`}
                aria-label={t('tse.save_correction')}
              >
                {saving ? (
                  <span aria-hidden="true" className="material-symbols-outlined text-base animate-spin">
                    progress_activity
                  </span>
                ) : (
                  <span aria-hidden="true" className="material-symbols-outlined text-base">save</span>
                )}
              </button>
            </div>
            {extra && (
              <button
                type="button"
                onClick={() => extra.run(record)}
                disabled={saving}
                className="min-h-[44px] lg:min-h-0 text-xs font-bold text-red-700 underline disabled:opacity-50"
              >
                {extra.label}
              </button>
            )}
          </div>
        ) : (
          <button
            onClick={() => onStartEdit(record)}
            className={`${iconButton} text-text-muted hover:text-amber-600 hover:bg-amber-50`}
            aria-label={t('tse.edit_of', { name: record.picker?.name ?? '' })}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-base">edit</span>
          </button>
        )}
      </td>
    </tr>
  );
}
