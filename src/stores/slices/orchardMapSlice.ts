/**
 * orchardMapSlice — Orchard Map state (The Shared Brain)
 *
 * Manages block selection, variety filtering, and block data.
 * All 3 map views (Tactical, HeatMap, RowList) read from this single slice —
 * "dumb monitors" fed by one brain.
 *
 * KEY: Blocks and rows are fetched via orchardMapRepository.
 * No more mock data. The active season scopes all queries.
 */
import type { OrchardBlock } from '@/types';
import type { StateCreator } from 'zustand';
import type { HarvestStoreState, ReadStatus } from '../storeTypes';
import { orchardMapRepository } from '@/repositories/orchard-map.repository';
import { logger } from '@/utils/logger';
import { markLoad } from '../loadState';
import { UNKNOWN_VARIETY } from '@/i18n/varietyLabel';

// --- Slice Interface ---
export interface OrchardMapSlice {
    orchardBlocks: OrchardBlock[];
    /** Mapa global row_number → target_buckets, cargado desde block_rows */
    rowTargets: Record<number, number>;
    selectedBlockId: string | null;
    selectedVariety: string | 'ALL';
    activeSeasonId: string | null;
    /** Última lectura de bloques y filas; 'failed' no es «este huerto no tiene bloques» */
    blocksStatus: ReadStatus;
    setSelectedBlock: (id: string | null) => void;
    setSelectedVariety: (variety: string | 'ALL') => void;
    fetchBlocks: (orchardId: string) => Promise<void>;
}

// --- Slice Creator ---
export const createOrchardMapSlice: StateCreator<
    HarvestStoreState,
    [],
    [],
    OrchardMapSlice
> = (set, get) => ({
    orchardBlocks: [],
    rowTargets: {},
    selectedBlockId: null,
    selectedVariety: 'ALL',
    activeSeasonId: null,
    blocksStatus: 'loading',

    setSelectedBlock: (id) => set({ selectedBlockId: id, selectedVariety: 'ALL' }),
    setSelectedVariety: (variety) => set({ selectedVariety: variety }),

    /**
     * Fetch real blocks via orchardMapRepository:
     * 1. Get the active season for this orchard
     * 2. Get all blocks in that season
     * 3. Get all rows for each block (to build rowVarieties map)
     * 4. Transform into OrchardBlock[] shape the UI expects
     */
    fetchBlocks: async (orchardId: string) => {
        // Contestado con la copia del móvil tampoco es «leído»: al volver la señal se pide otra vez
        const done = (ok: boolean, read: Partial<OrchardMapSlice> = {}) => {
            // Con red lenta, la respuesta del huerto anterior llega cuando ya se está en otro
            const here = get().orchard?.id;
            if (here && here !== orchardId) return;
            markLoad(set, ok, 'blocks');
            set({ ...read, blocksStatus: get().loadState.blocks === 'ok' ? 'ok' : 'failed' });
        };
        try {
            // Step 1: Get active season
            const { data: seasons, error: seasonErr } = await orchardMapRepository.getActiveSeason(orchardId);

            if (seasonErr) {
                logger.error('[OrchardMap] Error fetching season:', seasonErr);
                done(false);
                return;
            }

            const activeSeason = seasons?.[0];
            if (!activeSeason) {
                logger.warn('[OrchardMap] No active season found for orchard:', orchardId);
                done(true, { orchardBlocks: [], rowTargets: {}, activeSeasonId: null });
                return;
            }

            // Step 2: Get all blocks for this season
            const { data: blocks, error: blockErr } = await orchardMapRepository.getBlocks(orchardId, activeSeason.id);

            if (blockErr) {
                logger.error('[OrchardMap] Error fetching blocks:', blockErr);
                done(false);
                return;
            }

            if (!blocks || blocks.length === 0) {
                logger.info('[OrchardMap] No blocks found — orchard may need setup');
                done(true, { orchardBlocks: [], rowTargets: {}, activeSeasonId: activeSeason.id });
                return;
            }

            // Step 3: Get all rows for all blocks in one query
            const blockIds = blocks.map((b: { id: string }) => b.id);
            const { data: rows, error: rowErr } = await orchardMapRepository.getBlockRows(blockIds);

            if (rowErr) {
                logger.error('[OrchardMap] Error fetching rows:', rowErr);
                // Sin las filas no se sabe la variedad de cada una: mejor los bloques que ya había
                if (get().orchardBlocks.length > 0) {
                    done(false);
                    return;
                }
            }

            // Step 4: Build rowVarieties map per block, and global rowTargets map
            const rowsByBlock = new Map<string, Record<number, string>>();
            const rowTargets: Record<number, number> = {};
            for (const row of (rows || [])) {
                if (!rowsByBlock.has(row.block_id)) {
                    rowsByBlock.set(row.block_id, {});
                }
                rowsByBlock.get(row.block_id)![row.row_number] = row.variety || UNKNOWN_VARIETY;
                // Guardar target_buckets por row_number para calcular el progreso de bloque
                if (row.target_buckets != null) {
                    rowTargets[row.row_number] = row.target_buckets;
                }
            }

            // Step 5: Transform to OrchardBlock[] shape
            const orchardBlocks: OrchardBlock[] = blocks.map((block: { id: string; name: string; total_rows: number; start_row: number; color_code: string | null; status: string }) => ({
                id: block.id,
                name: block.name,
                totalRows: block.total_rows,
                startRow: block.start_row,
                colorCode: block.color_code || '#dc2626',
                status: block.status as OrchardBlock['status'],
                rowVarieties: rowsByBlock.get(block.id) || {},
            }));

            done(!rowErr, { orchardBlocks, rowTargets, activeSeasonId: activeSeason.id });

            logger.info(`[OrchardMap] Loaded ${orchardBlocks.length} blocks, ${(rows || []).length} rows from season "${activeSeason.name}"`);
        } catch (error) {
            logger.error('[OrchardMap] Unexpected error fetching blocks:', error);
            done(false);
        }
    },
});

