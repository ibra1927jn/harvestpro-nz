/**
 * Supabase mínimo en memoria para ejecutar el handler real de una Edge
 * Function: select / insert / update con filtros, 1000 filas como máximo por
 * respuesta (como PostgREST), y auth.getUser.
 */
export type EdgeRow = Record<string, unknown>;

type Result = { data: EdgeRow | EdgeRow[] | null; error: { message: string } | null };

class EdgeQuery implements PromiseLike<Result> {
    private filters: Array<(r: EdgeRow) => boolean> = [];
    private patch: EdgeRow | null = null;
    private inserted: EdgeRow[] | null = null;
    private mode: 'many' | 'one' | 'maybe' = 'many';
    private window: [number, number] = [0, 1000];

    constructor(private readonly rows: EdgeRow[]) {}

    select(): this { return this; }
    order(): this { return this; }
    limit(): this { return this; }
    eq(col: string, v: unknown): this { this.filters.push(r => r[col] === v); return this; }
    is(col: string, v: unknown): this { this.filters.push(r => (r[col] ?? null) === v); return this; }
    lt(col: string, v: string): this { this.filters.push(r => String(r[col]) < v); return this; }
    in(col: string, v: readonly unknown[]): this { this.filters.push(r => v.includes(r[col])); return this; }
    gt(col: string, v: string): this { this.filters.push(r => String(r[col] ?? '') > v); return this; }
    gte(col: string, v: string): this { this.filters.push(r => String(r[col] ?? '') >= v); return this; }
    lte(col: string, v: string): this { this.filters.push(r => String(r[col] ?? '') <= v); return this; }
    range(from: number, to: number): this { this.window = [from, to + 1]; return this; }
    update(patch: EdgeRow): this { this.patch = patch; return this; }
    insert(rows: EdgeRow | EdgeRow[]): this { this.inserted = Array.isArray(rows) ? rows : [rows]; return this; }
    single(): this { this.mode = 'one'; return this; }
    maybeSingle(): this { this.mode = 'maybe'; return this; }

    private run(): Result {
        if (this.inserted) {
            this.rows.push(...this.inserted);
            return { data: this.mode === 'many' ? this.inserted : this.inserted[0], error: null };
        }
        const found = this.rows.filter(r => this.filters.every(f => f(r)));
        if (this.patch) for (const r of found) Object.assign(r, this.patch);
        // Copias: el handler no debe ver cambios posteriores en lo que ya leyó
        const data = found.slice(...this.window).map(r => ({ ...r }));
        if (this.mode === 'many') return { data, error: null };
        if (this.mode === 'one' && data.length === 0) return { data: null, error: { message: 'no rows' } };
        return { data: data[0] ?? null, error: null };
    }

    then<A = Result, B = never>(ok?: ((v: Result) => A | PromiseLike<A>) | null, fail?: ((e: unknown) => B | PromiseLike<B>) | null): PromiseLike<A | B> {
        return Promise.resolve(this.run()).then(ok, fail);
    }
}

/** `rpc`: lo que contesta cada función SQL; las demás, true (mfa_satisfied) */
export function fakeEdgeDb(
    tables: Record<string, EdgeRow[]>,
    user: { id: string; email: string },
    rpc: Record<string, (args: Record<string, unknown>) => unknown> = {},
) {
    return {
        from: (table: string) => new EdgeQuery(tables[table] ??= []),
        rpc: async (name: string, args: Record<string, unknown> = {}) => ({ data: rpc[name] ? rpc[name](args) : true, error: null }),
        auth: { getUser: async () => ({ data: { user }, error: null }) },
    };
}
