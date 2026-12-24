/**
 * RowListView — Filas del huerto con las cubetas de hoy recogidas en cada una
 *
 * Mismas filas, objetivos y cubetas que el mapa táctico (useOrchardMap). Antes
 * sumaba el total del día de quien estaba en la fila, contra 150 cubetas y 10 por
 * hora puestas a mano, y enseñaba «LIVE» y unas coordenadas inventadas.
 */
import React from 'react';
import { useTranslation } from '@/i18n';
import { useOrchardMap, type RowData } from '@/hooks/useOrchardMap';
import { bucketsByRow, DEFAULT_ROW_TARGET } from '@/services/harvestMetrics/buckets';
import { formatNZNumber } from '@/utils/nzFormat';
import type { BucketRecord, Picker } from '@/types';
import { buttonLike } from '@/utils/pressable';

interface RowListViewProps {
    crew: Picker[];
    bucketRecords: BucketRecord[];
    onRowClick?: (rowNum: number) => void;
    blockName: string;
    /** Filas del huerto si aún no tiene bloques: 1..totalRows, sin objetivo */
    totalRows: number;
}

type ListRow = Pick<RowData, 'rowNum' | 'buckets' | 'pickers' | 'binsPerHour' | 'progress'> & { rowTarget: number | null };

const RowListView: React.FC<RowListViewProps> = ({ crew, bucketRecords, onRowClick, blockName, totalRows }) => {
    const { t } = useTranslation();
    const map = useOrchardMap(crew, bucketRecords, DEFAULT_ROW_TARGET);

    let rows: ListRow[] = map.allRows;
    if (rows.length === 0) {
        const counts = bucketsByRow(bucketRecords);
        rows = Array.from({ length: Math.max(1, totalRows) }, (_, i) => ({
            rowNum: i + 1, buckets: counts.get(i + 1) ?? 0, pickers: map.pickersByRow[i + 1] ?? [],
            binsPerHour: null, progress: 0, rowTarget: null,
        }));
    }
    const target = rows.reduce((sum, r) => sum + (r.rowTarget ?? 0), 0);

    return (
        <div className="flex flex-col h-full bg-white text-text-sub font-mono relative overflow-hidden">
            {/* Background Grid */}
            <div className="absolute inset-0 technical-grid z-0"></div>

            {/* HEADER DINÁMICO */}
            <div className="z-50 px-4 pt-6 pb-4 flex flex-col gap-4 bg-white/90 backdrop-blur-sm border-b border-border-light relative">
                <div className="flex items-center gap-3">
                    <div className="p-2 border border-primary/30 bg-primary/5 rounded">
                        <span aria-hidden="true" className="material-symbols-outlined text-primary text-xl">grid_view</span>
                    </div>
                    <h1 className="text-sm font-bold tracking-widest text-text-main uppercase">{blockName}</h1>
                </div>

                <div className="grid grid-cols-2 gap-2">
                    <div className="bg-slate-50 p-2 border border-border-light rounded-sm">
                        <div className="text-[8px] text-text-muted uppercase">{t('orchardMap.list.pickers_online')}</div>
                        <div className="text-lg font-bold text-text-main leading-tight" data-testid="pickers-working">{map.totalActivePickers}</div>
                    </div>
                    <div className="bg-slate-50 p-2 border border-border-light rounded-sm">
                        <div className="text-[8px] text-text-muted uppercase">{t('orchardMap.list.row_count')}</div>
                        <div className="text-lg font-bold text-text-main leading-tight">{rows.length}</div>
                    </div>
                </div>

                <div className="space-y-1.5">
                    <div className="flex justify-between text-[10px] uppercase tracking-wider">
                        <span className="text-slate-400">{t('orchardMap.list.total_yield')}</span>
                        <span className="text-primary">
                            {`${formatNZNumber(map.totalBuckets)}${target > 0 ? ` / ${formatNZNumber(target)}` : ''} ${t('orchardMap.list.buckets')}`}
                        </span>
                    </div>
                    {target > 0 && (
                        <div className="relative w-full h-1.5 bg-slate-100 border border-border-light rounded-full overflow-hidden">
                            <div
                                className="h-full dynamic-width bg-primary relative z-10 shadow-[0_0_8px_rgba(99,102,241,0.4)] transition-all duration-700"
                                style={{ '--w': `${Math.min(100, (map.totalBuckets / target) * 100)}%` } as React.CSSProperties}
                            ></div>
                        </div>
                    )}
                </div>
            </div>

            {/* MAIN LIST */}
            <div className="flex-1 overflow-y-auto custom-scrollbar px-4 py-4 space-y-2 relative z-10 pb-24">
                {/* Column Headers */}
                <div className="grid grid-cols-12 px-3 text-[8px] text-text-muted uppercase tracking-widest mb-1">
                    <div className="col-span-2">{t('orchardMap.list.col.id')}</div>
                    <div className="col-span-2">{t('orchardMap.list.col.status')}</div>
                    <div className="col-span-4">{t('orchardMap.list.col.harvest_progress')}</div>
                    <div className="col-span-2 text-right">{t('orchardMap.list.col.units')}</div>
                    <div className="col-span-2 text-right">{t('dashboard.kpi.bins_per_hour')}</div>
                </div>

                {/* Rows Loop */}
                {rows.map(row => {
                    const isActive = row.pickers.length > 0;
                    return (
                        <div
                            key={row.rowNum}
                            data-testid={`row-${row.rowNum}`}
                            {...buttonLike(onRowClick && (() => onRowClick(row.rowNum)))}
                            className={`row-card p-3 rounded-xl grid grid-cols-12 items-center cursor-pointer transition-all hover:shadow-md ${isActive ? 'border-l-3 border-l-primary bg-white' : 'opacity-60 hover:opacity-100'}`}
                        >
                            <div className={`col-span-2 font-bold text-xs tracking-tighter ${isActive ? 'text-text-main' : 'text-text-muted'}`}>
                                {`R${String(row.rowNum).padStart(2, '0')}`}
                            </div>

                            <div className="col-span-2 flex items-center gap-1.5">
                                <div className={`status-dot ${isActive ? 'bg-primary shadow-[0_0_4px_var(--color-primary)]' : 'bg-slate-300'}`}></div>
                                <span className={`text-[9px] uppercase font-medium ${isActive ? 'text-primary' : 'text-text-muted'}`}>
                                    {isActive ? t('orchardMap.list.status.active') : t('orchardMap.list.status.idle')}
                                </span>
                            </div>

                            <div className="col-span-4 px-2">
                                <div className="w-full bg-slate-100 h-1 relative border border-border-light rounded-full overflow-hidden">
                                    <div
                                        className={`h-full transition-all duration-500 dynamic-width ${isActive ? 'bg-primary shadow-[0_0_5px_rgba(99,102,241,0.3)]' : 'bg-slate-200'}`}
                                        style={{ '--w': `${Math.round(row.progress * 100)}%` } as React.CSSProperties}
                                    ></div>
                                </div>
                            </div>

                            <div className="col-span-2 text-right text-[10px] font-mono">
                                {row.rowTarget === null ? row.buckets : `${row.buckets}/${row.rowTarget}`}
                            </div>
                            <div className="col-span-2 text-right text-[10px] font-mono text-text-muted">{row.binsPerHour ?? '—'}</div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

export default RowListView;
