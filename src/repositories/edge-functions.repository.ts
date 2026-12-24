/**
 * Edge Functions Repository — Supabase Edge Function invocation wrapper
 *
 * All calls go through gatewayService.withResilience() for automatic
 * retry with exponential backoff on 502/504/timeout errors.
 */
import { supabase } from '@/services/supabase';
import { gatewayService, GatewayOptions } from '@/services/gateway.service';

/**
 * Error con el motivo real que devuelve la función (campo hint/error), en vez
 * del genérico "Edge Function returned a non-2xx status code". Los errores de
 * servidor (5xx) conservan su código para que se reintenten; de su texto solo se
 * enseña el que ponen nuestras funciones («PAY_WEEK_CLOSING: …»).
 */
export async function readableError(
    error: { name?: string; message?: string; context?: unknown },
    functionName: string
): Promise<Error> {
    // No llegó al servidor. El texto de supabase-js («Failed to send a request…») no se
    // reconocía como fallo de red: ni se reintentaba ni se guardaba el fichaje en el móvil
    if (error.name === 'FunctionsFetchError') return new Error('Network error: the server could not be reached');
    // El intermediario de Supabase no alcanzó la función: pasajero
    if (error.name === 'FunctionsRelayError') return new Error(`Edge Function gateway error (${functionName})`);
    const fallback = error.message || `Edge Function ${functionName} failed`;
    const ctx = error.context;
    if (!(ctx instanceof Response)) return new Error(fallback);
    const transient = ctx.status >= 500 || ctx.status === 429;
    try {
        const json = await ctx.clone().json() as { hint?: string; error?: string };
        const reason = json?.hint || json?.error;
        if (transient) return new Error(`${/^[A-Z][A-Z_]+: /.test(reason ?? '') ? reason : fallback} (${ctx.status})`);
        if (reason) return Object.assign(new Error(reason), { status: ctx.status });
    } catch { /* cuerpo sin JSON */ }
    return new Error(transient ? `${fallback} (${ctx.status})` : fallback);
}

export const edgeFunctionsRepository = {
    /** Invoke a Supabase Edge Function with gateway resilience */
    async invoke<T = unknown>(
        functionName: string,
        body: Record<string, unknown>,
        options?: Partial<GatewayOptions>
    ): Promise<{ data: T | null; error: { message: string } | null }> {
        return gatewayService.withResilience(
            async signal => {
                const { data, error } = await supabase.functions.invoke(functionName, { body, signal });
                if (error) throw await readableError(error, functionName);
                return { data: data as T | null, error: null };
            },
            { operationName: functionName, ...options }
        );
    },
};
