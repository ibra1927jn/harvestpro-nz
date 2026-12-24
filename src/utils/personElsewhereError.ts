/** La persona trabaja ahora en otro huerto: desde este no se la desvincula ni se la archiva. */
export class PersonElsewhereError extends Error {
  constructor() {
    super('This person now works in another orchard');
    this.name = 'PersonElsewhereError';
  }

  /** Lo que contesta la base (guard_user_changes / guard_picker_team_changes) */
  static is(error: unknown): boolean {
    return error instanceof PersonElsewhereError
      || String((error as { message?: unknown } | null)?.message ?? '').includes('PERSON_IN_ANOTHER_ORCHARD');
  }
}
