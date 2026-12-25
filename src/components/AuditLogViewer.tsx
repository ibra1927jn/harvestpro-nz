/**
 * AuditLogViewer — registro de cambios (Admin). Se lee por páginas: en temporada
 * hay más de 1000 cambios al día, así que siempre dice si quedan más antiguos.
 * Fechas y horas de NZ; el archivo lleva todos los cambios de los filtros.
 */
import React, { useState } from 'react';
import { AUDIT_PAGE_SIZE, useAuditLogs } from '../hooks/useAuditLogs';
import { auditRepository, type AuditAction, type AuditExportRow, type AuditFilters } from '@/repositories/audit.repository';
import { useTranslation } from '@/i18n';
import { addDaysYMD, todayNZST, toNZST } from '@/utils/nzst';
import { formatNZDate, formatNZNumber } from '@/utils/nzFormat';
import { CSV_BOM, escapeCsvCell } from '@/utils/escape';
import { logger } from '@/utils/logger';
import { saveFile } from '@/utils/saveFile';
import SaveInBrowser from '@/components/common/SaveInBrowser';

/** Tablas con registro automático (trigger log_audit_trail) */
const TABLES = ['daily_attendance', 'bucket_records', 'pickers', 'piece_rates', 'harvest_settings', 'day_closures', 'users', 'orchards'];
const ACTIONS: AuditAction[] = ['INSERT', 'UPDATE', 'DELETE', 'CUSTOM'];
/** Más las que escribe el servidor al cerrar o reabrir una semana */
const SHOWN_TABLES = [...TABLES, 'pay_weeks'];
const ACTION_COLORS: Record<AuditAction, string> = {
    INSERT: 'bg-green-100 text-green-800',
    UPDATE: 'bg-blue-100 text-blue-800',
    DELETE: 'bg-red-100 text-red-800',
    CUSTOM: 'bg-purple-100 text-purple-800',
};
const inputClass = 'w-full px-3 py-2 border border-border-medium rounded-md';

/** Con un máximo de cuatro cifras el navegador no deja escribir más en el año */
const LAST_DAY = '9999-12-31';

/** "2026-12-18 14:34:05", hora de NZ con segundos */
const nzStamp = (iso: string) => toNZST(new Date(iso)).slice(0, 19).replace('T', ' ');

function downloadCSV(rows: AuditExportRow[]): void {
    const lines = [
        ['Date (NZ time)', 'User', 'Action', 'Table', 'Record ID'],
        ...rows.map(r => [nzStamp(r.created_at), r.user_email || 'System', r.action, r.table_name, r.record_id || 'N/A']),
    ];
    saveFile(CSV_BOM + lines.map(line => line.map(escapeCsvCell).join(',')).join('\n'), `audit-logs-${todayNZST()}.csv`, 'text/csv');
}

export function AuditLogViewer() {
    const { t, locale } = useTranslation();
    const [filters, setFilters] = useState<AuditFilters>(() => ({ fromDay: addDaysYMD(todayNZST(), -7) }));
    const [selectedLog, setSelectedLog] = useState<string | null>(null);
    /** Cambios leídos del archivo en curso; null = no se está exportando */
    const [exporting, setExporting] = useState<number | null>(null);
    const [exportNote, setExportNote] = useState<{ text: string; isError: boolean } | null>(null);

    const { logs, hasMore, loadMore, isLoadingMore, isLoading, error, refetch } = useAuditLogs(filters);
    const tableLabel = (name: string) => {
        const table = name === 'picker' ? 'pickers' : name; // así lo apunta la app al dar de baja
        return SHOWN_TABLES.includes(table) ? t(`audit.table.${table}`) : name;
    };
    const change = (next: Partial<AuditFilters>) => { setExportNote(null); setFilters(f => ({ ...f, ...next })); };
    // Un año de seis cifras (202612-12-18) no es un día que se pueda pedir
    const changeDay = (key: 'fromDay' | 'toDay', day: string) => { if (day.length <= LAST_DAY.length) change({ [key]: day || undefined }); };

    const handleExport = async () => {
        setExportNote(null);
        setExporting(0);
        try {
            const { rows, truncated } = await auditRepository.queryAll(filters, setExporting);
            downloadCSV(rows);
            if (truncated) setExportNote({ text: t('audit.export_truncated', { n: formatNZNumber(rows.length) }), isError: false });
        } catch (e) {
            logger.error('[AuditLogViewer] export failed:', e);
            setExportNote({ text: t('audit.export_failed'), isError: true });
        } finally {
            setExporting(null);
        }
    };

    return (
        <div className="audit-log-viewer p-4 bg-white rounded-lg shadow">
            {/* Header */}
            <div className="mb-6">
                <h2 className="text-2xl font-bold flex items-center gap-2">
                    <span aria-hidden="true" className="material-symbols-outlined text-2xl">description</span>
                    {t('audit.title')}
                </h2>
                <p className="text-text-secondary mt-1">{t('audit.subtitle')}</p>
            </div>

            {/* Filters */}
            <div className="filters mb-6 grid grid-cols-1 md:grid-cols-5 gap-4">
                <label className="block text-sm font-medium">
                    <span className="block mb-1">{t('audit.table')}</span>
                    <select value={filters.tableName ?? ''} onChange={e => change({ tableName: e.target.value || undefined })} className={inputClass}>
                        <option value="">{t('audit.all_tables')}</option>
                        {SHOWN_TABLES.map(name => <option key={name} value={name}>{tableLabel(name)}</option>)}
                    </select>
                </label>

                <label className="block text-sm font-medium">
                    <span className="block mb-1">{t('audit.action')}</span>
                    <select
                        value={filters.action ?? ''}
                        onChange={e => change({ action: (e.target.value || undefined) as AuditAction | undefined })}
                        className={inputClass}
                    >
                        <option value="">{t('audit.all_actions')}</option>
                        {ACTIONS.map(action => <option key={action} value={action}>{t(`audit.action.${action}`)}</option>)}
                    </select>
                </label>

                <label className="block text-sm font-medium">
                    <span className="block mb-1">{t('audit.from')}</span>
                    <input type="date" value={filters.fromDay ?? ''} max={filters.toDay ?? LAST_DAY} onChange={e => changeDay('fromDay', e.target.value)} className={inputClass} />
                </label>

                <label className="block text-sm font-medium">
                    <span className="block mb-1">{t('audit.to')}</span>
                    <input type="date" value={filters.toDay ?? ''} min={filters.fromDay} max={LAST_DAY} onChange={e => changeDay('toDay', e.target.value)} className={inputClass} />
                </label>

                {/* Actions */}
                <div className="flex items-end gap-2">
                    <button
                        onClick={() => { void refetch(); }}
                        className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 flex items-center gap-2"
                        disabled={isLoading}
                    >
                        <span aria-hidden="true" className={`material-symbols-outlined text-base ${isLoading ? 'animate-spin' : ''}`}>refresh</span>
                        {t('audit.refresh')}
                    </button>
                    <SaveInBrowser>
                        <button
                            onClick={() => { void handleExport(); }}
                            className="px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 disabled:opacity-60 flex items-center gap-2"
                            disabled={logs.length === 0 || exporting !== null}
                        >
                            <span aria-hidden="true" className="material-symbols-outlined text-base">download</span>
                            {exporting === null ? t('audit.export') : t('audit.exporting', { n: formatNZNumber(exporting) })}
                        </button>
                    </SaveInBrowser>
                </div>
            </div>

            {exportNote && (
                <p role={exportNote.isError ? 'alert' : 'status'} className={`mb-4 px-4 py-3 rounded-md text-sm border ${exportNote.isError ? 'bg-red-50 border-red-200 text-red-800' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
                    {exportNote.text}
                </p>
            )}

            {/* Sin poder leer no se puede decir que no hay cambios */}
            {error && (
                <p role="alert" className="mb-4 px-4 py-3 rounded-md text-sm border bg-red-50 border-red-200 text-red-800">{t('audit.load_failed')}</p>
            )}

            {/* Loading State */}
            {isLoading && (
                <div className="text-center py-12">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
                    <p className="mt-4 text-text-secondary">{t('audit.loading')}</p>
                </div>
            )}

            {/* Empty State */}
            {!isLoading && !error && logs.length === 0 && (
                <div className="text-center py-12">
                    <span aria-hidden="true" className="material-symbols-outlined text-5xl mx-auto text-text-muted mb-4">description</span>
                    <p className="text-text-secondary">{t('audit.empty')}</p>
                </div>
            )}

            {/* Logs Table */}
            {!isLoading && logs.length > 0 && (
                <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-border-light">
                        <thead className="bg-background-light">
                            <tr>
                                <th className="px-6 py-3 text-left text-xs font-medium text-text-secondary uppercase tracking-wider">
                                    <span aria-hidden="true" className="material-symbols-outlined text-sm inline mr-1">calendar_today</span>
                                    {t('audit.col.date')}
                                </th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-text-secondary uppercase tracking-wider">
                                    <span aria-hidden="true" className="material-symbols-outlined text-sm inline mr-1">person</span>
                                    {t('audit.col.user')}
                                </th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-text-secondary uppercase tracking-wider">
                                    {t('audit.action')}
                                </th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-text-secondary uppercase tracking-wider">
                                    <span aria-hidden="true" className="material-symbols-outlined text-sm inline mr-1">description</span>
                                    {t('audit.table')}
                                </th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-text-secondary uppercase tracking-wider">
                                    {t('audit.col.details')}
                                </th>
                            </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-border-light">
                            {logs.map((log) => (
                                <React.Fragment key={log.id}>
                                    <tr className="hover:bg-background-light">
                                        <td className="px-6 py-4 whitespace-nowrap text-sm text-text-primary">
                                            {formatNZDate(log.created_at, 'medium', locale)}, {nzStamp(log.created_at).slice(11)}
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap text-sm text-text-primary">
                                            {log.user_email || (
                                                <span className="text-text-muted italic">{t('audit.system')}</span>
                                            )}
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap">
                                            <span
                                                className={`px-2 py-1 text-xs font-semibold rounded-full ${ACTION_COLORS[log.action]}`}
                                            >
                                                {t(`audit.action.${log.action}`)}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap text-sm text-text-primary">
                                            <code className="bg-surface-secondary px-2 py-1 rounded">
                                                {tableLabel(log.table_name)}
                                            </code>
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap text-sm">
                                            {(log.new_values || log.old_values) && (
                                                <button
                                                    onClick={() =>
                                                        setSelectedLog(selectedLog === log.id ? null : log.id)
                                                    }
                                                    className="text-blue-600 hover:text-blue-800 flex items-center gap-1"
                                                >
                                                    <span aria-hidden="true" className="material-symbols-outlined text-sm">visibility</span>
                                                    {t(selectedLog === log.id ? 'audit.hide_changes' : 'audit.view_changes')}
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                    {selectedLog === log.id && (
                                        <tr>
                                            <td colSpan={5} className="px-6 py-4 bg-background-light">
                                                <div className="grid grid-cols-2 gap-4">
                                                    {log.old_values && (
                                                        <div>
                                                            <h4 className="font-semibold mb-2 text-red-700">
                                                                {t('audit.old_values')}
                                                            </h4>
                                                            <pre className="bg-white p-3 rounded border text-xs overflow-x-auto">
                                                                {JSON.stringify(log.old_values, null, 2)}
                                                            </pre>
                                                        </div>
                                                    )}
                                                    {log.new_values && (
                                                        <div>
                                                            <h4 className="font-semibold mb-2 text-green-700">
                                                                {t('audit.new_values')}
                                                            </h4>
                                                            <pre className="bg-white p-3 rounded border text-xs overflow-x-auto">
                                                                {JSON.stringify(log.new_values, null, 2)}
                                                            </pre>
                                                        </div>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    )}
                                </React.Fragment>
                            ))}
                        </tbody>
                    </table>

                    {/* Cuántos se ven y si quedan más: con 100 de 9.000 parecía que eran todos */}
                    <div className="mt-4 flex items-center gap-4 flex-wrap text-sm text-text-secondary">
                        <p role="status">{t(hasMore ? 'audit.showing_latest' : 'audit.showing_all', { n: formatNZNumber(logs.length) })}</p>
                        {hasMore && (
                            <button
                                type="button"
                                onClick={() => { void loadMore(); }}
                                disabled={isLoadingMore}
                                className="px-4 py-2 border border-border-medium rounded-md font-medium text-blue-600 hover:bg-background-light disabled:opacity-60"
                            >
                                {isLoadingMore ? t('audit.loading') : t('audit.load_more', { n: AUDIT_PAGE_SIZE })}
                            </button>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
