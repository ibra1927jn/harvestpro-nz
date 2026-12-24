/**
 * El distintivo ya lo lleva otra persona. El nombre y el distintivo no van en el
 * mensaje porque los errores acaban en Sentry: solo se enseñan en pantalla.
 */
export class BadgeTakenError extends Error {
  readonly #holder?: string;

  /** Sin `holder`: lo dice el servidor (la lleva alguien de otro huerto), que no da el nombre */
  constructor(readonly badge: string, holder?: string) {
    super('This ID is already used by another person');
    this.name = 'BadgeTakenError';
    this.#holder = holder;
  }

  get holder(): string | undefined {
    return this.#holder;
  }
}
