/**
 * Tablas en memoria con la forma del cliente de Supabase, para probar qué filas
 * cambia de verdad una consulta (con sus filtros) y no solo que se llamó.
 */
type Row = Record<string, unknown>;
type Result = { data: unknown; error: { message: string; code?: string } | null };

export class FakeTables {
  constructor(readonly tables: Record<string, Row[]>) {}

  from(name: string): FakeQuery {
    return new FakeQuery((this.tables[name] ??= []));
  }
}

class FakeQuery implements PromiseLike<Result> {
  private readonly filters: Array<(r: Row) => boolean> = [];
  private patch: Row | null = null;
  private added: Row[] | null = null;
  private returning = false;
  private one: 'single' | 'maybe' | null = null;

  constructor(private readonly rows: Row[]) {}

  select(): this { this.returning = true; return this; }
  update(patch: Row): this { this.patch = patch; return this; }
  insert(rows: Row | Row[]): this { this.added = Array.isArray(rows) ? rows : [rows]; return this; }
  eq(col: string, value: unknown): this { this.filters.push(r => r[col] === value); return this; }
  in(col: string, values: unknown[]): this { this.filters.push(r => values.includes(r[col])); return this; }
  is(col: string, value: unknown): this { this.filters.push(r => (r[col] ?? null) === value); return this; }
  lte(col: string, value: string): this { this.filters.push(r => String(r[col] ?? '') <= value && r[col] != null); return this; }
  /** Solo «col.is.null» y «col.gt.valor», separados por comas */
  or(conditions: string): this {
    const tests = conditions.split(',').map(c => {
      const [col, op, ...value] = c.split('.');
      return (r: Row) => (op === 'is' ? r[col] == null : r[col] != null && String(r[col]) > value.join('.'));
    });
    this.filters.push(r => tests.some(t => t(r)));
    return this;
  }
  order(): this { return this; }
  limit(): this { return this; }
  single(): this { this.one = 'single'; return this; }
  maybeSingle(): this { this.one = 'maybe'; return this; }

  private run(): Result {
    let hit: Row[];
    if (this.added) {
      if (this.added.some(a => a.id !== undefined && this.rows.some(r => r.id === a.id))) {
        return { data: null, error: { message: 'duplicate key value violates unique constraint', code: '23505' } };
      }
      this.rows.push(...this.added);
      hit = this.added;
    } else {
      hit = this.rows.filter(r => this.filters.every(f => f(r)));
      // updated_at lo pone la base (set_updated_at), como en las tablas de verdad
      if (this.patch) for (const r of hit) Object.assign(r, this.patch, r.updated_at ? { updated_at: `${r.updated_at}+` } : {});
    }
    if (!this.returning) return { data: null, error: null };
    if (!this.one) return { data: hit.map(r => ({ ...r })), error: null };
    if (hit.length === 0 && this.one === 'single') return { data: null, error: { message: 'no rows', code: 'PGRST116' } };
    return { data: hit[0] ? { ...hit[0] } : null, error: null };
  }

  then<A = Result, B = never>(ok?: ((v: Result) => A | PromiseLike<A>) | null, bad?: ((e: unknown) => B | PromiseLike<B>) | null): PromiseLike<A | B> {
    return Promise.resolve().then(() => this.run()).then(ok, bad);
  }
}
