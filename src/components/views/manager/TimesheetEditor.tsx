/**
 * Timesheet Editor
 *
 * Manager / team leader view for correcting past attendance records.
 * Shows daily attendance with inline editing of check-in/out times and a
 * multi-select to apply the same correction to several timesheets at once.
 * All corrections require a reason and create an audit trail.
 *
 * `pickerIds` (team leader): only those people's timesheets are loaded and
 * shown. Without it (manager) the whole orchard is shown.
 */

import { logger } from '@/utils/logger';
import { useToast } from '@/hooks/useToast';
import Toast from '@/components/ui/Toast';
import { NotReadYet, SavedCopyNotice } from '@/components/common/LoadState';
import { useOrchardLoad } from '@/hooks/useOrchardLoad';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';

import { attendanceService } from '@/services/attendance.service';
import { payrollService, DailyTimesheetRecord } from '@/services/payroll.service';
import { todayNZST } from '@/utils/nzst';
import { useAuth } from '@/context/AuthContext';
import {
  AttendanceRow,
  CorrectionForm,
  EMPTY_CORRECTION,
  buildBatchItems,
  buildCorrectionUpdates,
  correctionFormFor,
  endsNextDay,
  isBreakMinutesValid,
  isBreakOutsideShift,
  isCheckOutBeforeCheckIn,
  isFlagged,
  isMealBreakMissing,
  isOvernightTooLong,
  isTimeInFuture,
} from './timesheet-utils';
import TimesheetRow from './TimesheetRow';
import TimesheetBatchPanel from './TimesheetBatchPanel';
import DailyTimesheetSummary from './DailyTimesheetSummary';
import { formatNZDate } from '@/utils/nzFormat';
import { useTranslation } from '@/i18n';
import { serverErrorText } from '@/i18n/serverErrorText';
import { useAttendanceLiveRefresh } from '@/hooks/useAttendanceLiveRefresh';
import { isPayWeekClosing } from '@/utils/payWeekClosing';

const NO_ROWS: AttendanceRow[] = [];

interface TimesheetEditorProps {
  orchardId: string;
  /** Solo los fichajes de estas personas (el team leader ve y corrige su equipo) */
  pickerIds?: string[];
}

export default function TimesheetEditor({ orchardId, pickerIds }: TimesheetEditorProps) {
  const { t, locale } = useTranslation();
  const { appUser } = useAuth();
  const { isOnline } = useNetworkStatus();
  const [selectedDate, setSelectedDate] = useState(todayNZST());
  // Timesheet completo con produccion y earnings (generado bajo demanda)
  const [daily, setDaily] = useState<{ key: string; rows: DailyTimesheetRecord[] }>({ key: '', rows: [] });
  const [generatingTimesheet, setGeneratingTimesheet] = useState(false);
  // Cada lista con su huerto y su día: la de un día nunca se enseña bajo otra fecha
  const dayKey = `${orchardId}|${selectedDate}`;
  const [loaded, setLoaded] = useState<{ key: string; rows: AttendanceRow[] } | null>(null);
  const records = loaded?.key === dayKey ? loaded.rows : NO_ROWS;
  const dailyTimesheet = daily.key === dayKey ? daily.rows : [];
  const [reading, setReading] = useState(false);
  /** Día que no se ha podido leer (o releer) */
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const orchard = useOrchardLoad('team');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValues, setEditValues] = useState<CorrectionForm>(EMPTY_CORRECTION);
  // La hoja con la que se rellenó el formulario: la lista se recarga sola mientras se
  // edita, y comparadas con la versión nueva las horas viejas desharían lo que cambió otro
  const opened = useRef<AttendanceRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  // Selección múltiple y formulario del lote
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [batchValues, setBatchValues] = useState<CorrectionForm>(EMPTY_CORRECTION);
  const [batchSaving, setBatchSaving] = useState(false);
  const { toast, showToast, hideToast } = useToast();
  const breaksMissing = records.filter(r => isMealBreakMissing(r)).length;
  const flaggedCount = records.filter(r => isFlagged(r)).length;
  const selectedRecords = records.filter(r => selectedIds.has(r.id));
  // Salidas del lote que caen en el día siguiente (turnos que pasan de medianoche)
  const batchNextDay = batchValues.checkOut
    ? buildBatchItems(selectedRecords, batchValues)
      .filter((item, i) => endsNextDay({ date: selectedRecords[i].date, check_out: item.check_out ?? null })).length
    : 0;
  const allSelected = records.length > 0 && selectedRecords.length === records.length;

  // Alcance: clave estable para no recargar si el padre pasa un array nuevo cada render
  const pickerKey = pickerIds ? pickerIds.join(',') : null;
  const pickerSet = useMemo(
    () => (pickerKey === null ? null : new Set(pickerKey ? pickerKey.split(',') : [])),
    [pickerKey],
  );
  // ========================================
  // DATA LOADING
  // ========================================

  // soft: recarga en vivo sin vaciar la lista (no se pierde lo que se está editando)
  const current = useRef(dayKey);
  current.current = dayKey;
  const loadRecords = useCallback(async (soft = false) => {
    if (!orchardId) return;
    const key = `${orchardId}|${selectedDate}`;
    if (!soft) setReading(true);
    try {
      const data = await attendanceService.getAttendanceByDate(orchardId, selectedDate);
      // Ya se está mirando otro día: esta respuesta llega tarde
      if (current.current !== key) return;
      // Los fichajes borrados no se muestran ni cuentan; con pickerIds, solo esas personas
      const rows = (data as AttendanceRow[])
        .filter(r => !r.deleted_at)
        .filter(r => !pickerSet || pickerSet.has(r.picker_id));
      setLoaded({ key, rows });
      setFailedKey(null);
      // La selección no sobrevive a una recarga con filas distintas
      setSelectedIds(prev => {
        const ids = new Set(rows.map(r => r.id));
        return new Set([...prev].filter(id => ids.has(id)));
      });
    } catch (err) {
      logger.error('Failed to load attendance:', err);
      if (current.current === key) setFailedKey(key);
    } finally {
      if (current.current === key) setReading(false);
    }
  }, [orchardId, selectedDate, pickerSet]);

  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  const isRead = loaded?.key === dayKey;
  const failed = orchardId ? failedKey === dayKey : orchard.status === 'failed';
  // Aún sin leer no es «no hay fichajes» (sin huerto en la empresa, sí)
  const loading = reading || (!isRead && !failed && (!!orchardId || orchard.status === 'loading'));

  // En vivo (C5): nómina aprueba o rechaza, o alguien corrige un fichaje
  // (realtime de daily_attendance), o se vuelve a la pestaña. Como Nómina.
  useAttendanceLiveRefresh(() => { void loadRecords(true); }, { enabled: !!orchardId });

  // ========================================
  // SELECCIÓN MÚLTIPLE / LOTE
  // ========================================

  const toggleSelect = (record: AttendanceRow) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(record.id)) next.delete(record.id);
      else next.add(record.id);
      return next;
    });
  };

  const selectAll = (on: boolean) => {
    setSelectedIds(on ? new Set(records.map(r => r.id)) : new Set());
  };

  const selectFlagged = () => {
    setSelectedIds(new Set(records.filter(r => isFlagged(r)).map(r => r.id)));
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
    setBatchValues(EMPTY_CORRECTION);
  };

  /** Por qué no se guardó la corrección */
  const saveError = (err: unknown) => isPayWeekClosing(err)
    ? t('pay.week_closing')
    : t('tse.error', { error: serverErrorText(t, err) });

  const applyBatch = async () => {
    if (!appUser?.id || selectedRecords.length === 0) return;
    if (!batchValues.reason.trim()) {
      showToast(t('tse.reason_required'), 'warning');
      return;
    }
    if (!isBreakMinutesValid(batchValues.breakMinutes)) {
      showToast(t('tse.break_minutes_invalid'), 'warning');
      return;
    }
    const items = buildBatchItems(selectedRecords, batchValues);
    if (items.some(item => isTimeInFuture(item))) {
      showToast(t('tse.time_in_future'), 'warning');
      return;
    }
    setBatchSaving(true);
    try {
      const result = await attendanceService.correctAttendanceBatch(items, batchValues.reason.trim(), appUser.id);
      if (result.failed === 0) {
        setSuccessMsg(t('tse.batch.done', { n: result.succeeded }));
        setTimeout(() => setSuccessMsg(''), 3000);
        clearSelection();
      } else {
        // Los que fallaron se quedan seleccionados para reintentar o corregir a mano
        const failedIds = new Set(result.results.filter(r => !r.success).map(r => r.attendance_id));
        setSelectedIds(failedIds);
        const changed = result.results.some(r => r.error?.includes('TIMESHEET_CHANGED')) ? `. ${t('tse.changed_meanwhile')}` : '';
        showToast(t('tse.batch.partial', { ok: result.succeeded, failed: result.failed }) + changed, 'warning');
      }
      await loadRecords();
    } catch (err) {
      showToast(saveError(err), 'error');
    } finally {
      setBatchSaving(false);
    }
  };

  // ========================================
  // EDITING
  // ========================================

  const startEdit = (record: AttendanceRow) => {
    opened.current = record;
    setEditingId(record.id);
    setEditValues(correctionFormFor(record));
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditValues(EMPTY_CORRECTION);
  };

  const saveCorrection = async (record: AttendanceRow) => {
    if (!editValues.reason.trim()) {
      showToast(t('tse.reason_required'), 'warning');
      return;
    }

    if (!isBreakMinutesValid(editValues.breakMinutes)) {
      showToast(t('tse.break_minutes_invalid'), 'warning');
      return;
    }

    if (!appUser?.id) return;

    // Horas NZ de ese día → instante UTC (desfase correcto en verano e invierno)
    const seen = opened.current ?? record;
    const updates = buildCorrectionUpdates(seen, editValues);
    if (isCheckOutBeforeCheckIn(seen, updates)) {
      showToast(t('tse.check_out_before_check_in'), 'warning');
      return;
    }
    if (isOvernightTooLong(seen, updates)) {
      showToast(t('tse.overnight_too_long'), 'warning');
      return;
    }
    if (isTimeInFuture(updates)) {
      showToast(t('tse.time_in_future'), 'warning');
      return;
    }
    if (isBreakOutsideShift(seen, updates)) {
      showToast(t('tse.break_outside_shift'), 'warning');
      return;
    }

    setSaving(true);
    try {
      await attendanceService.correctAttendance(
        record.id,
        updates,
        editValues.reason.trim(),
        appUser.id,
        seen.updated_at
      );

      setEditingId(null);
      setSuccessMsg(t('tse.corrected', { name: record.picker?.name || t('roles.picker') }));
      setTimeout(() => setSuccessMsg(''), 3000);
      await loadRecords();
    } catch (err) {
      if (err instanceof Error && err.message.includes('TIMESHEET_CHANGED')) {
        showToast(t('tse.changed_meanwhile'), 'warning');
        cancelEdit();
        await loadRecords();
        return;
      }
      showToast(saveError(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {toast && <Toast message={toast.message} type={toast.type} onClose={hideToast} />}
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-amber-100 rounded-xl flex items-center justify-center">
            <span aria-hidden="true" className="material-symbols-outlined text-xl text-amber-600">schedule</span>
          </div>
          <div>
            <h2 className="text-lg font-bold text-text-main">{t('timesheet.title')}</h2>
            <p className="text-sm text-text-muted">{t('tse.subtitle')}</p>
            {pickerSet && <p className="text-xs text-text-muted">{t('tse.team_only')}</p>}
          </div>
        </div>

        {/* Date Picker */}
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="material-symbols-outlined text-base text-text-muted">
            calendar_today
          </span>
          <input
            type="date"
            value={selectedDate}
            onChange={e => setSelectedDate(e.target.value)}
            max={todayNZST()}
            title={t('tse.select_date')}
            aria-label={t('tse.date')}
            className="px-3 py-2 border border-border-light rounded-xl text-sm font-medium text-text-sub bg-white focus:ring-2 focus:ring-amber-500 outline-none"
          />
        </div>
      </div>

      {/* Success Banner */}
      {successMsg && (
        <div className="flex items-center gap-2 bg-green-50 border border-green-200 rounded-xl px-4 py-3">
          <span aria-hidden="true" className="material-symbols-outlined text-lg text-green-600">check_circle</span>
          <span className="text-sm font-medium text-green-700">{successMsg}</span>
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div className="flex justify-center py-12">
          <span aria-hidden="true" className="material-symbols-outlined text-3xl text-text-muted animate-spin">
            progress_activity
          </span>
        </div>
      )}

      {!loading && failed && (isRead
        ? <SavedCopyNotice onRetry={() => loadRecords(true)} />
        : <NotReadYet status="failed" onRetry={orchardId ? () => loadRecords() : orchard.retry} />)}

      {/* Empty State */}
      {!loading && !(failed && !isRead) && records.length === 0 && (
        <div className="text-center py-12 bg-white rounded-xl border border-border-light">
          <span aria-hidden="true" className="material-symbols-outlined text-5xl mx-auto text-slate-300 mb-4">
            schedule
          </span>
          <p className="text-text-muted font-medium">{t('tse.empty', { date: formatNZDate(selectedDate, 'medium', locale) })}</p>
          <p className="text-sm text-text-muted mt-1">{t('tse.empty_hint')}</p>
        </div>
      )}

      {/* Descansos sin anotar: solo se descuenta lo anotado, hay que anotarlos antes de cerrar el día */}
      {!loading && breaksMissing > 0 && (
        <div role="status" className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
          <span aria-hidden="true" className="material-symbols-outlined text-lg text-amber-600">warning</span>
          <span className="text-sm font-medium text-amber-800">{t('tse.break_missing_banner', { n: breaksMissing })}</span>
        </div>
      )}

      {/* Selección para corregir en lote */}
      {!loading && records.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <button
            type="button"
            onClick={selectFlagged}
            disabled={flaggedCount === 0 || batchSaving}
            className="px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-amber-800 font-semibold text-xs hover:bg-amber-50 disabled:opacity-50"
          >
            {t('tse.batch.select_flagged', { n: flaggedCount })}
          </button>
          {selectedRecords.length > 0 && (
            <span className="text-xs text-text-muted">{t('tse.batch.selected', { n: selectedRecords.length })}</span>
          )}
        </div>
      )}

      {/* Panel «Corregir N fichajes» */}
      {!loading && selectedRecords.length > 0 && (
        <TimesheetBatchPanel
          count={selectedRecords.length}
          form={batchValues}
          saving={batchSaving}
          isOnline={isOnline}
          nextDayCount={batchNextDay}
          onChangeForm={patch => setBatchValues(v => ({ ...v, ...patch }))}
          onApply={applyBatch}
          onClear={clearSelection}
        />
      )}

      {/* Table */}
      {!loading && records.length > 0 && (
        <div className="bg-white rounded-xl border border-border-light overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="pl-4 pr-1 py-3">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={e => selectAll(e.target.checked)}
                    disabled={batchSaving}
                    aria-label={t('tse.batch.select_all')}
                    className="size-4 accent-amber-600"
                  />
                </th>
                <th className="text-left px-4 py-3 text-text-sub font-semibold">{t('roles.picker')}</th>
                <th className="text-left px-4 py-3 text-text-sub font-semibold">{t('tse.check_in')}</th>
                <th className="text-left px-4 py-3 text-text-sub font-semibold">{t('tse.check_out')}</th>
                <th className="text-left px-4 py-3 text-text-sub font-semibold" title={t('tse.break_title')}>{t('tse.break')}</th>
                <th className="text-left px-4 py-3 text-text-sub font-semibold" title={t('tse.hours_title')}>{t('pay.col.hours')}</th>
                <th className="text-left px-4 py-3 text-text-sub font-semibold">{t('hr.status')}</th>
                <th className="text-right px-4 py-3 text-text-sub font-semibold">{t('tse.action')}</th>
              </tr>
            </thead>
            <tbody>
              {records.map(record => (
                <TimesheetRow
                  key={record.id}
                  record={record}
                  isEditing={editingId === record.id}
                  form={editValues}
                  saving={saving || batchSaving}
                  onChangeForm={patch => setEditValues(v => ({ ...v, ...patch }))}
                  onStartEdit={startEdit}
                  onCancel={cancelEdit}
                  onSave={saveCorrection}
                  selected={selectedIds.has(record.id)}
                  onToggleSelect={toggleSelect}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Boton para generar timesheet completo con produccion */}
      {!loading && records.length > 0 && (
        <div className="flex justify-end">
          <button
            onClick={async () => {
              setGeneratingTimesheet(true);
              try {
                const key = dayKey;
                const data = await payrollService.generateDailyTimesheet(orchardId, selectedDate);
                // Mismo alcance que la tabla (el team leader solo ve su equipo)
                setDaily({ key, rows: pickerSet ? data.filter(r => pickerSet.has(r.picker_id)) : data });
              } catch (err) {
                logger.error('[Timesheet] Failed to generate daily timesheet:', err);
                showToast(t('tse.generate_failed'), 'error');
              } finally {
                setGeneratingTimesheet(false);
              }
            }}
            disabled={generatingTimesheet}
            className="bg-primary text-white px-4 py-2.5 rounded-xl font-bold text-sm hover:bg-primary/90 transition-all flex items-center gap-2 shadow-sm disabled:opacity-50"
          >
            {generatingTimesheet ? (
              <span aria-hidden="true" className="material-symbols-outlined text-lg animate-spin">progress_activity</span>
            ) : (
              <span aria-hidden="true" className="material-symbols-outlined text-lg">summarize</span>
            )}
            {t('tse.generate')}
          </button>
        </div>
      )}

      {/* Timesheet completo con produccion y earnings */}
      {dailyTimesheet.length > 0 && <DailyTimesheetSummary rows={dailyTimesheet} date={selectedDate} />}

      {/* Info Box */}
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
        <div className="flex items-start gap-3">
          <span aria-hidden="true" className="material-symbols-outlined text-lg text-amber-600 mt-0.5">warning</span>
          <div>
            <p className="text-sm font-medium text-amber-800">{t('tse.audit_title')}</p>
            <p className="text-xs text-amber-700 mt-1">
              {t('tse.audit_body')}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
