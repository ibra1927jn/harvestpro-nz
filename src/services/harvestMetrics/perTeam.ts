/**
 * harvestMetrics/perTeam.ts — Roll-up por equipo (Team Leader)
 *
 * Pure helper — sin React.
 */
import type { Picker } from '@/types';
import type { PickerMetrics } from './perPicker';
import { round2 } from './pay';

export interface TeamMetrics {
    /** null = sin team leader en la plantilla (la pantalla pone el texto en su idioma) */
    teamLeaderName: string | null;
    teamLeaderId: string;
    pickerCount: number;
    totalBins: number;
    totalHours: number;
    totalEarnings: number;
    costPerBin: number;
}

/**
 * Agrupa PickerMetrics por team leader.
 * Devuelve array ordenado por costPerBin ascendente (más eficiente primero).
 */
export function computePerTeam(
    pickerMetrics: PickerMetrics[],
    crew: Picker[]
): TeamMetrics[] {
    // Construir mapa leaderId → Picker para lookups rápidos
    const leaderMap = new Map<string, Picker>();
    for (const c of crew) {
        if (c.role === 'team_leader' || c.role === 'runner') leaderMap.set(c.id, c);
    }

    const teamMap = new Map<string, PickerMetrics[]>();
    for (const pm of pickerMetrics) {
        // Un team leader que ya no está en la plantilla: su gente va con los que no tienen
        const key = pm.teamLeaderId && leaderMap.has(pm.teamLeaderId) ? pm.teamLeaderId : 'unassigned';
        if (!teamMap.has(key)) teamMap.set(key, []);
        teamMap.get(key)!.push(pm);
    }

    const teams: TeamMetrics[] = [];
    for (const [leaderId, members] of teamMap) {
        const teamLeaderName = leaderMap.get(leaderId)?.name ?? null;
        const totalBins = members.reduce((s, m) => s + m.bins, 0);
        const totalHours = round2(members.reduce((s, m) => s + m.hoursWorked, 0));
        const totalEarnings = round2(members.reduce((s, m) => s + m.earned, 0));
        const costPerBin = totalBins > 0 ? totalEarnings / totalBins : 0;

        teams.push({
            teamLeaderName,
            teamLeaderId: leaderId,
            pickerCount: members.length,
            totalBins,
            totalHours,
            totalEarnings,
            costPerBin,
        });
    }

    return teams.sort((a, b) => a.costPerBin - b.costPerBin);
}
