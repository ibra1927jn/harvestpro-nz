import React, { useState, useEffect, useMemo, useRef } from 'react';
import { userService } from '../../services/user.service';
import { logger } from '@/utils/logger';
import { useToast } from '@/hooks/useToast';
import ModalOverlay from '@/components/ui/ModalOverlay';
import Toast from '@/components/ui/Toast';
import { PersonElsewhereError } from '@/utils/personElsewhereError';
import { unlinkErrorKey } from '@/utils/unlinkError';
import {
    batchAssignToast,
    countRole,
    emptyStaffMessage,
    filterStaff,
    mergeStaff,
    selectableIds,
    toggleId,
    type StaffFilter,
    type StaffInfo,
} from './staff-selection/staffSelectionLogic';
import { StaffRow } from './staff-selection/StaffRow';
import { useTranslation } from '@/i18n';


interface TeamLeaderSelectionModalProps {
    isOpen?: boolean;
    onClose: () => void;
    orchardId?: string;
    /** Cierra y relee los equipos; `message` = lo que se ha hecho */
    onAdd: (message: string, type?: 'warning' | 'success') => void;
    onRemoveUser?: (userId: string) => Promise<void>;
    selectedLeaderIds?: string[];
    onSave?: (ids: string[]) => void;
    onViewDetails?: (leader: StaffInfo) => void;
}

const TeamLeaderSelectionModal: React.FC<TeamLeaderSelectionModalProps> = ({
    onClose,
    orchardId,
    onAdd,
    onRemoveUser
}) => {
    const { t } = useTranslation();
    const [staff, setStaff] = useState<StaffInfo[]>([]);
    const [loading, setLoading] = useState(false);
    const [loadFailed, setLoadFailed] = useState(false);
    const [reloadKey, setReloadKey] = useState(0);
    const [assigning, setAssigning] = useState(false);
    const [filter, setFilter] = useState<StaffFilter>('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [unlinkingId, setUnlinkingId] = useState<string | null>(null);
    const { toast, showToast, hideToast } = useToast();
    /** Se ha vinculado a alguien: al cerrar hay que releer los equipos */
    const [linkedSome, setLinkedSome] = useState(false);
    const searchRef = useRef<HTMLInputElement>(null);
    // Se puede cerrar mientras se vincula (con mala señal tarda)
    const closed = useRef(false);
    useEffect(() => {
        closed.current = false;
        return () => { closed.current = true; };
    }, []);

    // Focus search input after mount (delayed to override ModalOverlay's dialog focus)
    useEffect(() => {
        const timer = setTimeout(() => {
            searchRef.current?.focus();
        }, 100);
        return () => clearTimeout(timer);
    }, []);

    // Personal real con cuenta (team leaders y runners activos). Antes iba por
    // la fachada databaseService y un fallo de carga se quedaba en «0 staff»
    // como si no hubiera nadie (auditoría 2026-10-23, E): ahora se dice y se reintenta.
    useEffect(() => {
        let cancelled = false;
        const fetchStaff = async () => {
            setLoading(true);
            setLoadFailed(false);
            try {
                const [leaders, runners] = await Promise.all([
                    userService.getAvailableTeamLeaders(),
                    userService.getAvailableRunners(),
                ]);
                const active = <T extends { is_active?: boolean | null }>(rows: T[]) => rows.filter(r => r.is_active !== false);
                if (!cancelled) setStaff(mergeStaff(active(leaders), active(runners)));
            } catch (error) {
                logger.error("Error loading staff:", error);
                if (!cancelled) setLoadFailed(true);
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        fetchStaff();
        return () => { cancelled = true; };
    }, [reloadKey]);

    // Filter by role, then by search query
    const filteredStaff = useMemo(
        () => filterStaff(staff, filter, searchQuery),
        [staff, filter, searchQuery]
    );

    const toggleSelection = (id: string) => {
        setSelectedIds(prev => toggleId(prev, id));
    };

    const selectAll = () => {
        setSelectedIds(selectableIds(filteredStaff, orchardId));
    };

    const clearSelection = () => {
        setSelectedIds(new Set());
    };

    const handleBatchAssign = async () => {
        if (!orchardId || selectedIds.size === 0) return;
        setAssigning(true);
        let successCount = 0;
        const failed = new Set<string>();

        for (const userId of selectedIds) {
            try {
                await userService.assignUserToOrchard(userId, orchardId);
                successCount++;
            } catch (error) {
                logger.error(`Error assigning staff ${userId}:`, error);
                failed.add(userId);
            }
        }

        setAssigning(false);
        const result = batchAssignToast(successCount, failed.size);
        if (failed.size === 0) {
            onAdd(result.message);
            return;
        }
        if (closed.current) {
            // Sin ventana donde decirlo: lo dice la pantalla de equipos, con quién se quedó fuera
            const names = staff.filter(s => failed.has(s.id)).map(s => s.full_name).join(', ');
            onAdd(`${result.message} (${names})`, result.type);
            return;
        }
        // Alguien no se ha vinculado: sigue abierto, con esas personas marcadas para reintentar
        if (successCount > 0) setLinkedSome(true);
        setStaff(prev => prev.map(s => (selectedIds.has(s.id) && !failed.has(s.id) ? { ...s, orchard_id: orchardId } : s)));
        setSelectedIds(failed);
        showToast(result.message, result.type);
    };

    const close = () => (linkedSome ? onAdd('') : onClose());

    const handleUnlink = async (e: React.MouseEvent, { id: userId, full_name: name }: StaffInfo) => {
        e.stopPropagation();
        // Con ventana: el segundo toque en el mismo botón era también un doble toque
        if (!window.confirm(t('mgr.unlink_confirm', { name }))) return;

        setUnlinkingId(userId);
        try {
            if (onRemoveUser) {
                await onRemoveUser(userId);
            } else {
                await userService.unassignUserFromOrchard(userId, orchardId);
            }
            // Update local state to reflect the change
            setStaff(prev => prev.map(s =>
                s.id === userId ? { ...s, orchard_id: undefined } : s
            ));
            showToast(t('staff.unlinked'), 'success');
        } catch (err) {
            logger.error('Failed to unlink from modal:', err);
            showToast(t(unlinkErrorKey(err), { tab: t('nav.timesheets') }), 'error');
            if (err instanceof PersonElsewhereError) setReloadKey(k => k + 1);
        } finally {
            setUnlinkingId(null);
        }
    };

    return (
        <ModalOverlay onClose={close} ariaLabel={t('staff.title')}>
            {toast && <Toast message={toast.message} type={toast.type} onClose={hideToast} />}
            <div className="max-h-[85vh] flex flex-col">
                {/* Header */}
                <div className="flex items-center justify-between p-6 border-b border-border-light">
                    <div>
                        <h3 className="text-xl font-black text-text-main">{t('staff.title')}</h3>
                        <p className="text-xs text-text-muted mt-1">
                            {t('staff.subtitle')}
                        </p>
                    </div>
                    <button aria-label={t('common.close')} onClick={close} className="text-text-muted hover:text-text-main transition-colors">
                        <span aria-hidden="true" className="material-symbols-outlined">close</span>
                    </button>
                </div>

                {/* Search Bar */}
                <div className="px-6 py-3 border-b border-border-light">
                    <div className="relative">
                        <span aria-hidden="true" className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-lg">search</span>
                        <input
                            ref={searchRef}
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            onMouseDown={(e) => e.stopPropagation()}
                            placeholder={t('staff.search')}
                            className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-border-light bg-white text-sm text-text-main placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400 transition-all"
                        />
                        {searchQuery && (
                            <button aria-label={t('ui.clear_search')}
                                onClick={() => { setSearchQuery(''); searchRef.current?.focus(); }}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-text-main transition-colors"
                            >
                                <span aria-hidden="true" className="material-symbols-outlined text-lg">close</span>
                            </button>
                        )}
                    </div>
                </div>

                {/* Filter Tabs + Select All/None */}
                <div className="px-6 py-3 flex flex-wrap gap-2 items-center justify-between border-b border-border-light bg-slate-50/50">
                    <div className="flex gap-2">
                        {([
                            { key: 'all' as const, label: t('staff.filter_all'), icon: 'people' },
                            { key: 'team_leader' as const, label: t('staff.filter_leaders'), icon: 'groups' },
                            { key: 'runner' as const, label: t('staff.filter_runners'), icon: 'local_shipping' },
                        ]).map(tab => (
                            <button
                                key={tab.key}
                                onClick={() => setFilter(tab.key)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all duration-200 ${filter === tab.key
                                    ? 'bg-indigo-600 text-white shadow-sm'
                                    : 'bg-white text-slate-500 border border-border-light hover:bg-slate-100'
                                    }`}
                            >
                                <span aria-hidden="true" className="material-symbols-outlined text-sm">{tab.icon}</span>
                                {tab.label}
                            </button>
                        ))}
                    </div>
                    <div className="flex gap-2">
                        <button
                            onClick={selectAll}
                            className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 transition-colors"
                        >
                            {t('staff.select_all')}
                        </button>
                        <span className="text-slate-300">|</span>
                        <button
                            onClick={clearSelection}
                            className="text-[11px] font-bold text-slate-400 hover:text-slate-600 transition-colors"
                        >
                            {t('ui.clear')}
                        </button>
                    </div>
                </div>

                {/* Staff List */}
                <div className="flex-1 min-h-48 overflow-y-auto p-6 space-y-2">
                    {loading ? (
                        <div className="text-center py-8">
                            <div className="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                            <p className="text-sm text-text-muted">{t('staff.loading')}</p>
                        </div>
                    ) : loadFailed ? (
                        <div role="alert" className="text-center py-8 text-red-700">
                            <p className="text-sm font-medium mb-2">{t('staff.load_failed')}</p>
                            <button type="button" onClick={() => setReloadKey(k => k + 1)} className="text-sm font-bold underline">{t('common.retry')}</button>
                        </div>
                    ) : filteredStaff.length === 0 ? (
                        <div className="text-center py-8 text-text-muted">
                            <span aria-hidden="true" className="material-symbols-outlined text-3xl mb-2 opacity-30">
                                {searchQuery ? 'search_off' : 'person_off'}
                            </span>
                            <p className="text-sm font-medium">
                                {emptyStaffMessage(searchQuery, filter)}
                            </p>
                        </div>
                    ) : (
                        filteredStaff.map(person => (
                            <StaffRow
                                key={person.id}
                                person={person}
                                alreadyHere={person.orchard_id === orchardId}
                                isSelected={selectedIds.has(person.id)}
                                isUnlinking={unlinkingId === person.id}
                                onToggle={toggleSelection}
                                onUnlink={handleUnlink}
                            />
                        ))
                    )}
                </div>

                {/* Footer with count + Link button */}
                <div className="px-6 py-4 border-t border-border-light bg-slate-50/50 flex items-center justify-between">
                    <span className="text-xs text-slate-400 font-medium">
                        {t('staff.counts', { n: filteredStaff.length, leaders: countRole(staff, 'team_leader'), runners: countRole(staff, 'runner') })}
                    </span>
                    <div className="flex items-center gap-3">
                        {selectedIds.size > 0 && (
                            <span className="text-xs font-bold text-indigo-600">
                                {t('staff.selected', { n: selectedIds.size })}
                            </span>
                        )}
                        <button
                            onClick={handleBatchAssign}
                            disabled={selectedIds.size === 0 || assigning}
                            className={`px-5 py-2.5 rounded-xl text-sm font-bold flex items-center gap-2 transition-all duration-200 ${selectedIds.size === 0
                                ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                                : assigning
                                    ? 'bg-indigo-400 text-white cursor-wait'
                                    : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm hover:shadow-md'
                                }`}
                        >
                            {assigning ? (
                                <>
                                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                    {t('staff.linking')}
                                </>
                            ) : (
                                <>
                                    <span aria-hidden="true" className="material-symbols-outlined text-sm">link</span>
                                    {selectedIds.size > 0 ? t('staff.link_n', { n: selectedIds.size }) : t('staff.link_selected')}
                                </>
                            )}
                        </button>
                    </div>
                </div>
            </div>
        </ModalOverlay>
    );
};

export default TeamLeaderSelectionModal;
