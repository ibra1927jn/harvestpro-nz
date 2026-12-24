/** Una respuesta lenta del huerto anterior no puede poner sus bloques en el nuevo */
import { afterEach, expect, it, vi } from 'vitest';
import { useHarvestStore } from '../useHarvestStore';
import { orchardMapRepository } from '@/repositories/orchard-map.repository';

afterEach(() => vi.restoreAllMocks());

it('blocks of the previous orchard that arrive late are thrown away', async () => {
  let reply: (v: unknown) => void = () => undefined;
  vi.spyOn(orchardMapRepository, 'getActiveSeason').mockImplementation(id => (id === 'old'
    ? new Promise(r => { reply = r; }) : Promise.resolve({ data: [{ id: 's-new', name: 'New' }], error: null })) as never);
  vi.spyOn(orchardMapRepository, 'getBlocks').mockImplementation((id: string) => Promise.resolve({ data: [{ id: `b-${id}`, name: id, total_rows: 1, start_row: 1, color_code: null, status: 'active' }], error: null }) as never);
  vi.spyOn(orchardMapRepository, 'getBlockRows').mockImplementation((ids: string[]) => Promise.resolve({ data: [{ block_id: ids[0], row_number: 1, variety: 'Gala', target_buckets: ids[0] === 'b-old' ? 99 : 10 }], error: null }) as never);

  useHarvestStore.setState({ orchard: { id: 'old' }, orchardBlocks: [], blocksStatus: 'loading', loadState: {} });
  const late = useHarvestStore.getState().fetchBlocks('old');
  useHarvestStore.setState({ orchard: { id: 'new' } });
  await useHarvestStore.getState().fetchBlocks('new');
  reply({ data: [{ id: 's-old', name: 'Old' }], error: null });
  await late;
  expect(useHarvestStore.getState()).toMatchObject({ orchardBlocks: [{ id: 'b-new' }], rowTargets: { 1: 10 }, activeSeasonId: 's-new', blocksStatus: 'ok' });
});
