/**
 * TimesheetRow — una fila del editor de hojas de horas (ver o corregir).
 */
import { todayNZST } from '@/utils/nzst';
import { AttendanceRow, BREAK_MAX_MINUTES, CorrectionForm, buildCorrectionUpdates, endsNextDay, formatTime, calculateHours, isAbnormal, isBreakUnfinished, isMealBreakMissing, reviewStatusOf } from './timesheet-utils';
import { statusLabel } from '@/i18n/statusLabel';
import { useTranslation } from '@/i18n';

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
}

export default function TimesheetRow({
  record, isEditing, form, saving, onChangeForm, onStartEdit, onCancel, onSave,
  selected = false, onToggleSelect,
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

  return (
    <tr
      className={`border-t border-border-light ${abnormal ? 'bg-red-50' : ''} ${isEditing || selected ? 'bg-amber-50' : ''}`}
    >
      {/* Casilla de selección (lote) */}
      {onToggleSelect && (
        <td className="pl-4 pr-1 py-3">
          <input
            type="checkbox"
            checked={selected}
            onChange={() => onToggleSelect(record)}
            disabled={saving}
            aria-label={t('tse.select_of', { name: record.picker?.name ?? '' })}
            className="size-4 accent-amber-600"
          />
        </td>
      )}

      {/* Picker Name */}
      <td className="px-4 py-3">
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
      <td className="px-4 py-3">
        {isEditing ? (
          <input
            type="time"
            value={form.checkIn}
            onChange={e => onChangeForm({ checkIn: e.target.value })}
            title={t('tse.check_in_time')}
            className="px-2 py-1 border border-amber-300 rounded-lg text-sm w-24 focus:ring-2 focus:ring-amber-500 outline-none"
          />
        ) : (
          <span className="font-mono">{formatTime(record.check_in)}</span>
        )}
      </td>

      {/* Check-Out */}
      <td className="px-4 py-3">
        {isEditing ? (
          <input
            type="time"
            value={form.checkOut}
            onChange={e => onChangeForm({ checkOut: e.target.value })}
            title={t('tse.check_out_time')}
            className="px-2 py-1 border border-amber-300 rounded-lg text-sm w-24 focus:ring-2 focus:ring-amber-500 outline-none"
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
      <td className="px-4 py-3">
        {isEditing ? (
          <div className="flex flex-col gap-1">
            <input
              type="time"
              value={form.breakStart}
              onChange={e => onChangeForm({ breakStart: e.target.value })}
              title={t('tse.break_start')}
              className="px-2 py-1 border border-amber-300 rounded-lg text-sm w-24 focus:ring-2 focus:ring-amber-500 outline-none"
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
              className="px-2 py-1 border border-amber-300 rounded-lg text-sm w-24 focus:ring-2 focus:ring-amber-500 outline-none disabled:opacity-50"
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
      <td className="px-4 py-3">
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

      {/* Status */}
      <td className="px-4 py-3">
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
      <td className="px-4 py-3 text-right">
        {isEditing ? (
          <div className="space-y-2">
            <input
              type="text"
              placeholder={t('tse.reason_placeholder')}
              value={form.reason}
              onChange={e => onChangeForm({ reason: e.target.value })}
              className="w-full px-2 py-1 border border-amber-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-500 outline-none"
            />
            <div className="flex gap-1 justify-end">
              <button
                onClick={onCancel}
                className="p-1.5 text-text-muted hover:text-text-sub rounded-lg"
                aria-label={t('tse.cancel_edit')}
                disabled={saving}
              >
                <span aria-hidden="true" className="material-symbols-outlined text-base">close</span>
              </button>
              <button
                onClick={() => onSave(record)}
                disabled={saving || !form.reason.trim()}
                className="p-1.5 text-green-600 hover:text-green-700 rounded-lg disabled:opacity-50"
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
          </div>
        ) : (
          <button
            onClick={() => onStartEdit(record)}
            className="p-2 text-text-muted hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors"
            aria-label={t('tse.edit_of', { name: record.picker?.name ?? '' })}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-base">edit</span>
          </button>
        )}
      </td>
    </tr>
  );
}
