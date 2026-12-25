import { PersonElsewhereError } from './personElsewhereError';

/** Sigue fichada: antes de quitarla del huerto hay que ficharle la salida (con su hora de verdad) */
export class StillCheckedInError extends Error {
  constructor() {
    super('This person is still checked in');
    this.name = 'StillCheckedInError';
  }
}

/** Por qué no se ha quitado a alguien del huerto: clave del texto (con `{tab}`, dónde se ficha la salida) */
export function unlinkErrorKey(error: unknown): string {
  if (error instanceof StillCheckedInError) return 'staff.still_checked_in';
  return error instanceof PersonElsewhereError ? 'staff.works_elsewhere' : 'staff.unlink_failed';
}
