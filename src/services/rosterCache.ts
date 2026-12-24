/**
 * La lista del pase de lista (React Query) tras dar de alta a alguien. Solo se volvía
 * a leer al refrescar a mano o pasados 5 minutos: la persona estaba dada de alta y no
 * se la podía fichar.
 */
import { queryClient, queryKeys } from '@/config/queryClient';
import type { Picker } from '@/types';
import type { PickerPayload } from './sync-processors/types';

/** El alta guardada en la cola, como persona de las listas */
export function personFromPayload(payload: PickerPayload): Picker {
  return {
    avatar: payload.name.slice(0, 2).toUpperCase(),
    current_row: 0, total_buckets_today: 0, hours: 0, safety_verified: false, qcStatus: [],
    status: 'active', role: 'picker',
    ...payload,
  } as Picker;
}

/** Ya está en el servidor: se añade a la lista que haya en el móvil y se vuelve a leer */
export function addToRoster(person: Picker): void {
  queryClient.setQueriesData<Picker[]>({ queryKey: [...queryKeys.pickers.all, 'team', person.team_leader_id] }, old =>
    old && person.team_leader_id && !old.some(p => p.id === person.id) ? [...old, person] : old
  );
  void queryClient.invalidateQueries({ queryKey: queryKeys.pickers.all });
}
