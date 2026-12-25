/**
 * components/views/manager/TeamsView.tsx
 * REFACTORED: Uses crew prop from context with manual refresh + unlink support.
 */
import React, { useState, useMemo, useCallback } from 'react';
import { Picker, HarvestSettings } from '../../../types';
import TeamLeaderCard from './TeamLeaderCard';
import TeamLeaderSelectionModal from '../../modals/TeamLeaderSelectionModal';
import ImportCSVModal from '../../modals/ImportCSVModal';
import TeamsToolbar from './teams/TeamsToolbar';
import RunnersSection from './teams/RunnersSection';
import EmptyState from '@/components/ui/EmptyState';
import LoadingSkeleton from '@/components/ui/LoadingSkeleton';
import OrchardReadNotice from '@/components/common/OrchardReadNotice';
import { useHarvestStore } from '@/stores/useHarvestStore';
import { belongsToOrchard, selectStaff, selectTeamLeaders, selectRunners, selectTeamOf, selectUnassigned } from '@/services/harvestMetrics/roster';
import { useTranslation } from '@/i18n';
import { useLeaveOnDay } from '@/hooks/useLeave';
import { useToast } from '@/hooks/useToast';
import Toast from '@/components/ui/Toast';
import { logger } from '@/utils/logger';
import { PersonElsewhereError } from '@/utils/personElsewhereError';
import { matchesSearch, searchWords } from '@/utils/searchText';
import { PresenceBadge } from '@/components/common/PresenceBadge';
import { presenceOf } from '@/services/presence';

interface TeamsViewProps {
    crew: Picker[];
    setShowAddUser?: (show: boolean) => void;
    setSelectedUser: (user: Picker) => void;
    settings: HarvestSettings | null;
    orchardId?: string;
    onRefresh?: () => Promise<void>;
    onRemoveUser?: (userId: string) => Promise<void>;
}

const TeamsView: React.FC<TeamsViewProps> = ({
    crew,
    setSelectedUser,
    settings,
    orchardId,
    onRefresh,
    onRemoveUser
}) => {
    const { t } = useTranslation();
    const [search, setSearch] = useState('');
    const [isAddTeamLeaderModalOpen, setIsAddTeamLeaderModalOpen] = useState(false);
    const [showImportCSV, setShowImportCSV] = useState(false);
    // Ausencias aprobadas de hoy: «De permiso» en cada persona, sin el tipo
    const leaveToday = useLeaveOnDay(orchardId);

    const { toast, showToast, hideToast } = useToast();

    // Si desvincular falla la persona vuelve a la lista: hay que decirlo
    const removeUser = useMemo(() => onRemoveUser && (async (userId: string) => {
        try {
            await onRemoveUser(userId);
        } catch (err) {
            logger.error('[Teams] Unlink failed:', err);
            showToast(t(err instanceof PersonElsewhereError ? 'staff.works_elsewhere' : 'staff.unlink_failed'), 'error');
        }
    }), [onRemoveUser, showToast, t]);

    const handleImportComplete = useCallback((_count: number) => {
        setShowImportCSV(false);
        onRefresh?.();
    }, [onRefresh]);

    // Mismas listas que el resto de pantallas (harvestMetrics/roster.ts)
    const { leaders, runners, groupedCrew, unassigned } = useMemo(() => {
        const leaders = selectTeamLeaders(crew);
        const runners = selectRunners(crew);
        const grouped: Record<string, Picker[]> = {};
        leaders.forEach(l => { grouped[l.id] = selectTeamOf(crew, l.id); });
        return { leaders, runners, groupedCrew: grouped, unassigned: selectUnassigned(crew) };
    }, [crew]);

    // Por nombre o número de pegatina. Si quien coincide es un picker, su equipo sale abierto y solo con él
    const searching = searchWords(search).length > 0;
    const matches = (p: Picker) => matchesSearch(search, p.name, p.picker_id);
    const foundIn = (leader: Picker) => (matches(leader) ? undefined : groupedCrew[leader.id].filter(matches));
    const filteredLeaders = leaders.filter(l => foundIn(l)?.length !== 0);
    const filteredRunners = runners.filter(matches);
    const filteredUnassigned = unassigned.filter(matches);
    // Al buscar solo salen los apartados con alguien; si no hay nadie en ninguno, se dice una vez
    const noResults = searching && filteredLeaders.length + filteredRunners.length + filteredUnassigned.length === 0
        ? t('staff.no_results', { q: search.trim() })
        : null;

    // Estado vacio global: sin equipo completo
    const isCrewEmpty = crew.length === 0;
    // Sin haber podido leer a la gente no se dice que no hay
    const dataStatus = useHarvestStore(s => s.dataStatus);

    return (
        <div className="flex flex-col h-full">
            {toast && <Toast message={toast.message} type={toast.type} onClose={hideToast} />}
            <TeamsToolbar
                orchardId={orchardId}
                usersCount={isCrewEmpty && (dataStatus === 'failed' || dataStatus === 'loading') ? null : selectStaff(crew).length}
                setIsAddTeamLeaderModalOpen={setIsAddTeamLeaderModalOpen}
                setShowImportCSV={setShowImportCSV}
                search={search}
                setSearch={setSearch}
            />

            <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-8">
                <OrchardReadNotice />
                {isCrewEmpty && dataStatus === 'loading' && <LoadingSkeleton type="card" count={3} />}
                {/* Estado vacio: sin miembros del equipo */}
                {isCrewEmpty ? dataStatus === 'ok' && (
                    <EmptyState
                        icon="group_add"
                        title={t('teams.no_team_members')}
                        subtitle={t('teams.no_team_members_sub')}
                        iconColor="text-orange-400"
                        action={{
                            label: t('teams.add_first'),
                            onClick: () => setIsAddTeamLeaderModalOpen(true),
                            icon: 'person_add',
                        }}
                    />
                ) : (
                    <>
                        {noResults && <p className="text-sm text-text-muted">{noResults}</p>}
                        {(!searching || filteredRunners.length > 0) && <div className="section-enter stagger-1">
                            <RunnersSection
                                runners={filteredRunners}
                                onSelectUser={setSelectedUser}
                                onRemoveUser={removeUser}
                                orchardId={orchardId}
                                leaveToday={leaveToday}
                            />
                        </div>}

                        {(!searching || filteredLeaders.length > 0) && <section className="glass-card p-5 section-enter stagger-3">
                            <div className="flex items-center justify-between mb-4">
                                <h3 className="text-lg font-black flex items-center gap-2">
                                    <span aria-hidden="true" className="material-symbols-outlined text-orange-500">groups</span>
                                    {t('teams.harvest_teams')}
                                </h3>
                                <span className="text-xs bg-orange-50 text-orange-600 px-3 py-1 rounded-full font-bold">
                                    {filteredLeaders.length === 1
                                        ? t('teams.leaders_one').replace('{n}', '1')
                                        : t('teams.leaders_other').replace('{n}', String(filteredLeaders.length))}
                                </span>
                            </div>
                            {filteredLeaders.length > 0 ? (
                                <div className="space-y-4">
                                    {filteredLeaders.map((leader, idx) => (
                                        <TeamLeaderCard
                                            key={leader.id}
                                            leader={leader}
                                            crew={groupedCrew[leader.id] || []}
                                            found={foundIn(leader)}
                                            onSelectUser={setSelectedUser}
                                            settings={settings}
                                            staggerIndex={idx}
                                            onRemoveUser={belongsToOrchard(leader, orchardId) ? removeUser : undefined}
                                            leaveToday={leaveToday}
                                        />
                                    ))}
                                </div>
                            ) : (
                                <EmptyState
                                    icon="group_off"
                                    title={t('teams.no_harvest_teams')}
                                    subtitle={t('teams.no_harvest_teams_sub')}
                                    compact
                                    action={{
                                        label: t('teams.assign_leader'),
                                        onClick: () => setIsAddTeamLeaderModalOpen(true),
                                        icon: 'person_add',
                                    }}
                                />
                            )}
                        </section>}

                        {/* Pickers sin team leader: antes no salían en ninguna parte */}
                        {filteredUnassigned.length > 0 && (
                            <section className="glass-card p-5" data-testid="unassigned-pickers">
                                <h3 className="text-lg font-black flex items-center gap-2 mb-3">
                                    <span aria-hidden="true" className="material-symbols-outlined text-amber-500">person_off</span>
                                    {t('mgr.without_leader')}
                                    <span className="text-xs bg-amber-50 text-amber-700 px-3 py-1 rounded-full font-bold">{filteredUnassigned.length}</span>
                                </h3>
                                <div className="flex flex-wrap gap-2">
                                    {filteredUnassigned.map(p => (
                                        <button
                                            key={p.id}
                                            type="button"
                                            onClick={() => setSelectedUser(p)}
                                            className="px-3 py-1.5 rounded-xl bg-white border border-amber-200 text-sm font-bold text-text-main hover:bg-amber-50"
                                        >
                                            {p.name}
                                            <span className="ml-2 align-middle">
                                                <PresenceBadge
                                                    testId={`presence-${p.id}`}
                                                    presence={presenceOf(p, leaveToday.has(p.id))}
                                                />
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            </section>
                        )}
                    </>
                )}
            </div>

            {isAddTeamLeaderModalOpen && (
                <TeamLeaderSelectionModal
                    onClose={() => setIsAddTeamLeaderModalOpen(false)}
                    orchardId={orchardId}
                    onRemoveUser={onRemoveUser}
                    onAdd={async (message, type = 'success') => {
                        setIsAddTeamLeaderModalOpen(false);
                        if (message) showToast(message, type);
                        // Refresh the crew list after assignment
                        await onRefresh?.();
                    }}
                />
            )}

            <ImportCSVModal
                isOpen={showImportCSV}
                onClose={() => setShowImportCSV(false)}
                orchardId={orchardId || ''}
                existingPickers={crew.map(p => ({ picker_id: p.picker_id, name: p.name }))}
                onImportComplete={handleImportComplete}
            />
        </div>
    );
};

export default React.memo(TeamsView);
