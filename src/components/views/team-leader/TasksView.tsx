/**
 * TasksView — pestaña «Mapa» del team leader.
 *
 * Mapa táctico (el mismo OrchardMapView del manager: bloques → filas →
 * avatares) a pantalla completa, con las filas de MI equipo resaltadas y las
 * de otros equipos en gris con el nombre de su team leader. Debajo, el
 * recorrido de filas de mi equipo y las asignaciones activas de mi equipo
 * (las de los otros equipos solo se ven en el mapa).
 */
import { buttonLike } from '@/utils/pressable';
import React, { useState, useMemo } from 'react';
import RowHistory from '@/components/common/row-history/RowHistory';
import { useAuth } from '@/context/AuthContext';
import { useMessaging } from '../../../context/MessagingContext';
import { useHarvestStore as useHarvest } from '@/stores/useHarvestStore';
import RowAssignmentModal, { PickerForAssignment } from '../../modals/RowAssignmentModal';
import OrchardMapView from '../manager/OrchardMapView';
import ComponentErrorBoundary from '@/components/ui/ComponentErrorBoundary';
import { useTranslation } from '@/i18n';
import Toast from '@/components/ui/Toast';
import { useToast } from '@/hooks/useToast';
import { selectTeamOf } from '@/services/harvestMetrics/roster';
import { selectTeamRowAssignments } from '@/services/harvestMetrics/rowTeams';
import { bucketsByRow, countsAsBucket, DEFAULT_ROW_TARGET } from '@/services/harvestMetrics/buckets';
import { useOrchardLoad } from '@/hooks/useOrchardLoad';
import { isUnread, NotReadYet, SavedCopyNotice } from '@/components/common/LoadState';

const TasksView = () => {
    const { t } = useTranslation();
    // Confirmación al asignar fila (el modal se cierra; los errores los enseña el modal)
    const { toast, showToast, hideToast } = useToast();
    const { appUser } = useAuth();
    const { rowAssignments, bucketRecords, moveTeamToRow, crew, rowTargets, orchardBlocks } = useHarvest();
    const { broadcasts } = useMessaging();
    // Fila preseleccionada al abrir el modal desde el mapa (null = sin preselección)
    const [assignRowNumber, setAssignRowNumber] = useState<number | null>(null);
    const [isModalOpen, setIsModalOpen] = useState(false);

    // Mi equipo (misma regla que Inicio y Equipo) y sus asignaciones de fila
    const team = useMemo(() => selectTeamOf(crew, appUser?.id), [crew, appUser?.id]);
    const teamAssignments = useMemo(
        () => selectTeamRowAssignments(rowAssignments ?? [], crew, appUser?.id),
        [rowAssignments, crew, appUser?.id],
    );

    // Sin leer: ni «0 filas» en el mapa ni «no tienes filas, toca para asignar»
    const teamLoad = useOrchardLoad('team');
    const rowsLoad = useOrchardLoad('rows');
    const blocksLoad = useOrchardLoad('blocks');
    const noMap = isUnread(blocksLoad.status) && !orchardBlocks?.length;
    // Las filas de mi equipo salen de las filas y de quién es mi equipo
    const listStatus = isUnread(teamLoad.status) && crew.length === 0 ? teamLoad.status : rowsLoad.status;
    const noRows = isUnread(listStatus) && teamAssignments.length === 0;
    const savedCopy = !(noMap && noRows) && [teamLoad, rowsLoad, blocksLoad].some(l => l.status === 'failed' || l.status === 'stale');

    // Obtener última alerta REAL (Filtrar por prioridad alta/urgente, rol manager y ventana de 12h)
    const latestAlert = useMemo(() => {
        if (!broadcasts || broadcasts.length === 0) return null;

        const twelveHoursAgo = new Date(Date.now() - 12 * 60 * 60 * 1000);

        return broadcasts.find(b =>
            (b.priority === 'urgent' || b.priority === 'high') &&
            new Date(b.created_at || '') > twelveHoursAgo
        );
    }, [broadcasts]);

    // Las mismas cubetas y el mismo objetivo por fila que el mapa de arriba (useOrchardMap)
    const rowCounts = useMemo(() => bucketsByRow(bucketRecords.filter(countsAsBucket)), [bucketRecords]);
    const getRowProgress = (rowNumber: number) =>
        Math.min(((rowCounts.get(rowNumber) ?? 0) / (rowTargets?.[rowNumber] || DEFAULT_ROW_TARGET)) * 100, 100);

    // Filas que el manager asignó a mi equipo: las únicas a las que puedo moverlo
    // (el servidor rechaza otras: migración 20261027040000)
    const allowedRows = useMemo(
        () => (rowAssignments ?? []).filter(ra => ra.team_leader_id === appUser?.id).map(ra => ra.row_number),
        [rowAssignments, appUser?.id],
    );

    // Solo mi equipo se puede mover de fila (el team leader gestiona su equipo)
    const pickersForAssignment: PickerForAssignment[] = team.map(p => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        idNumber: p.picker_id,
        status: p.status === 'active' ? 'Active' : p.status === 'break' ? 'Break' : 'Off Duty'
    }));

    // Sin haber leído las filas, la ventana diría que el manager no ha asignado ninguna
    const rowsUnknown = isUnread(rowsLoad.status) && allowedRows.length === 0;
    const openAssign = (rowNumber: number | null = null) => {
        if (rowsUnknown) return;
        setAssignRowNumber(rowNumber);
        setIsModalOpen(true);
    };

    return (
        <div className="flex flex-col bg-background-light pb-24">
            {toast && <Toast message={toast.message} type={toast.type} onClose={hideToast} />}
            {/* MAPA TÁCTICO — a pantalla completa, la página hace scroll.
                OrchardMapView trae pt-14 (hueco para la barra de modos del manager,
                que aquí no existe): se compensa para no dejar un vacío bajo la cabecera. */}
            <ComponentErrorBoundary componentName="Tactical Map">
                {noMap ? <NotReadYet status={blocksLoad.status} onRetry={blocksLoad.retry} /> : (
                <div className="-mt-10">
                <OrchardMapView
                    crew={crew}
                    bucketRecords={bucketRecords}
                    onRowClick={rowNum => openAssign(rowNum)}
                    highlightTeamLeaderId={appUser?.id}
                />
                </div>
                )}
            </ComponentErrorBoundary>

            {/* CONTENIDO */}
            <div className="px-4 space-y-5">
                {savedCopy && <SavedCopyNotice onRetry={teamLoad.retry} />}
                {/* Recorrido de filas de mi equipo */}
                {appUser?.id && <RowHistory teamLeaderId={appUser.id} title={t('tl.tasks.my_rows')} />}

                {/* BROADCASTS */}
                {latestAlert && (
                    <div className={`rounded-xl p-4 border shadow-sm relative overflow-hidden ${latestAlert.priority === 'urgent' ? 'border-primary/30 bg-primary/5' : 'border-warning/30 bg-warning/5'}`}>
                        <div className="flex items-start gap-3">
                            <div className={`flex-shrink-0 size-8 rounded-full flex items-center justify-center mt-0.5 ${latestAlert.priority === 'urgent' ? 'bg-primary/20 text-primary' : 'bg-warning/20 text-warning'}`}>
                                <span aria-hidden="true" className="material-symbols-outlined text-sm">campaign</span>
                            </div>
                            <div className="flex-1">
                                <h3 className="text-text-main font-bold text-sm">{latestAlert.title}</h3>
                                <p className="text-sm text-text-sub mt-1 leading-snug">{latestAlert.content}</p>
                            </div>
                        </div>
                    </div>
                )}

                {/* FILAS ACTIVAS — solo las de mi equipo */}
                <div>
                    <div className="flex justify-between items-center mb-3">
                        <h3 className="font-bold text-text-main text-lg flex items-center gap-2">
                            <span aria-hidden="true" className="material-symbols-outlined text-primary">format_list_bulleted</span>
                            {t('tl.tasks.active_rows')}
                        </h3>
                        <button
                            onClick={() => openAssign()}
                            disabled={rowsUnknown}
                            className="disabled:opacity-50 text-primary-vibrant text-xs font-bold uppercase flex items-center gap-1 bg-white border border-border-light px-3 py-1.5 rounded-lg shadow-sm active:scale-95 transition-transform"
                        >
                            <span aria-hidden="true" className="material-symbols-outlined text-sm">add</span> {t('tl.tasks.assign')}
                        </button>
                    </div>

                    {noRows ? <NotReadYet status={listStatus} onRetry={rowsLoad.retry} /> : teamAssignments.length > 0 ? (
                        <div className="space-y-3">
                            {teamAssignments.map((assignment) => {
                                const progress = getRowProgress(assignment.row_number);
                                return (
                                    <div key={assignment.id} className="p-4 border border-border-light rounded-2xl bg-surface-white shadow-sm">
                                        <div className="flex justify-between items-center mb-3">
                                            <div className="flex items-center gap-3">
                                                <span className="size-10 bg-text-main text-white rounded-xl flex items-center justify-center text-lg font-bold shadow-sm">
                                                    {assignment.row_number}
                                                </span>
                                                <div>
                                                    <span className="text-sm font-bold text-text-main capitalize block">
                                                        {assignment.side === 'north' ? t('assignModal.side.north') : assignment.side === 'south' ? t('assignModal.side.south') : t('tl.tasks.side_center')}
                                                    </span>
                                                    <span className="text-[10px] text-text-sub font-medium">
                                                        {t('tl.tasks.pickers_n', { n: assignment.assigned_pickers?.length || 0 })}
                                                    </span>
                                                </div>
                                            </div>
                                            <div className="flex flex-col items-end">
                                                <span className="text-xs font-bold text-text-main">{isUnread(teamLoad.status) ? '—' : `${Math.round(progress)}%`}</span>
                                            </div>
                                        </div>
                                        <div className="w-full bg-background-light rounded-full h-2.5 overflow-hidden">
                                            <div
                                                className="bg-primary-vibrant h-full rounded-full transition-all duration-1000 ease-out dynamic-width"
                                                style={{ '--w': `${progress}%` } as React.CSSProperties}
                                            ></div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    ) : (
                        <div {...buttonLike(() => openAssign())} className="text-center p-8 border-2 border-dashed border-border-light rounded-2xl bg-surface-white cursor-pointer hover:bg-slate-50 transition-colors group">
                            <span aria-hidden="true" className="material-symbols-outlined text-4xl text-text-sub mb-2 group-hover:scale-110 transition-transform">add_location_alt</span>
                            <p className="text-text-sub text-sm font-bold">{t('tl.tasks.no_rows')}</p>
                            <p className="text-xs text-primary-vibrant font-bold uppercase mt-1">{t('tl.tasks.tap_to_start')}</p>
                        </div>
                    )}
                </div>
            </div>

            {isModalOpen && (
                <RowAssignmentModal
                    onClose={() => setIsModalOpen(false)}
                    onAssign={async (row, pickers) => {
                        await moveTeamToRow(row, pickers);
                        showToast(t('comms.rows_assigned', { rows: String(row) }), 'success');
                    }}
                    pickers={pickersForAssignment}
                    initialRow={assignRowNumber ?? undefined}
                    allowedRows={allowedRows}
                />
            )}
        </div>
    );
};

export default TasksView;
