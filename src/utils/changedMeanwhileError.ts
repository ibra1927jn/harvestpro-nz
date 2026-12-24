/** Otra persona lo cambió mientras se veía la copia de antes: no se escribe encima. */
export class ChangedMeanwhileError extends Error {
  constructor() {
    super('Somebody else changed this in the meantime');
    this.name = 'ChangedMeanwhileError';
  }
}
