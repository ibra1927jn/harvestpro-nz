// provision-orchard/index.ts — Customer Onboarding Edge Function
// Creates a new orchard account with all required defaults in one atomic operation.
// Called from the public signup flow — no existing auth required.

import { serve } from 'https://deno.land/std@0.210.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders, handlePreflight } from '../_shared/security.ts';
import { dbErrorKind } from '../_shared/errors.ts';
import { auditProvisioning, isInstallationSetUp } from '../_shared/installation.ts';
import { z } from 'npm:zod@^4.3.6';

// Esquema de validacion con Zod para el request de provision
const ProvisionRequestSchema = z.object({
  // Mismos límites que el formulario (onboarding.service)
  orchard_name: z.string().trim().min(1, 'orchard_name is required').max(100, 'orchard_name is too long'),
  orchard_address: z.string().trim().max(300, 'orchard_address is too long').optional(),
  total_rows: z.number().int().positive().max(500, 'total_rows must be 500 or less').optional(),
  admin_email: z.string().email('Valid admin_email is required'),
  admin_password: z.string().min(8, 'admin_password must be at least 8 characters'),
  admin_name: z.string().trim().min(1, 'admin_name is required').max(200, 'admin_name is too long'),
  accepted_terms: z.literal(true, { error: 'You must accept the Terms of Service' }),
  accepted_privacy: z.literal(true, { error: 'You must accept the Privacy Policy' }),
  terms_version: z.string().min(1),
  privacy_version: z.string().min(1),
});

const ALREADY_SET_UP = 'This HarvestPro installation is already set up. Ask your administrator for an account.';

// Simple in-memory rate limiter (5 signups per IP per hour)
const ipAttempts = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = ipAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    ipAttempts.set(ip, { count: 1, resetAt: now + 3600_000 });
    return true;
  }
  if (entry.count >= 5) return false;
  entry.count++;
  return true;
}

serve(async (req: Request) => {
  // ── CORS preflight ────────────────────────────────────────────────────────
  const preflight = handlePreflight(req);
  if (preflight) return preflight;

  const origin = req.headers.get('Origin');
  const headers = { ...corsHeaders(origin), 'Content-Type': 'application/json' };
  const clientIp = req.headers.get('x-forwarded-for') ?? 'unknown';

  // ── Rate limiting ─────────────────────────────────────────────────────────
  if (!checkRateLimit(clientIp)) {
    return new Response(
      JSON.stringify({ error: 'Too many signup attempts. Please try again in 1 hour.' }),
      { status: 429, headers }
    );
  }

  // ── Service role client ───────────────────────────────────────────────────
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    return err(500, 'Server is not configured', headers);
  }

  const supabase = createClient(
    supabaseUrl,
    serviceRoleKey,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );

  try {
    const rawBody = await req.json();

    // ── Validacion con Zod ────────────────────────────────────────────────
    const parseResult = ProvisionRequestSchema.safeParse(rawBody);
    if (!parseResult.success) {
      // zod 4: la lista de fallos está en .issues (antes .errors → undefined → 500)
      const firstError = parseResult.error.issues[0]?.message ?? 'Invalid input';
      return err(400, firstError, headers);
    }
    const body = parseResult.data;

    // ── Una instalación por empresa ───────────────────────────────────────
    // El registro solo crea la PRIMERA empresa de esta instalación. Si ya hay
    // huertos (aunque estén archivados) o un admin, las cuentas nuevas las da
    // el admin desde la app.
    let setUp: boolean;
    try {
      setUp = await isInstallationSetUp(supabase);
    } catch {
      return err(503, 'Could not check this installation. Please try again.', headers);
    }
    if (setUp) {
      return err(403, ALREADY_SET_UP, headers);
    }

    // ── Paso 1: usuario admin ─────────────────────────────────────────────
    const { data: authData, error: authError } = await supabase.auth.admin.createUser({
      email: body.admin_email,
      password: body.admin_password,
      email_confirm: true,
      user_metadata: {
        name: body.admin_name,
        role: 'admin',
        onboarding_source: 'self-signup',
        accepted_terms_at: new Date().toISOString(),
        terms_version: body.terms_version,
        privacy_version: body.privacy_version,
      },
    });

    if (authError) {
      // GoTrue: «A user with this email address has already been registered»
      if (authError.code === 'email_exists' || /already (been )?registered/.test(authError.message))
        return err(409, 'An account with this email already exists. Please log in.', headers);
      if ((authError.status ?? 0) >= 500 || !authError.status) {
        console.error('[provision-orchard] createUser failed:', authError);
        return err(503, 'Could not create the account. Please try again.', headers);
      }
      return err(400, `Account creation failed: ${authError.message}`, headers);
    }

    const userId = authData.user.id;

    // ── Paso 2: huerto, perfil de admin y configuración de pago ───────────
    // Todo o nada en la BD, que vuelve a mirar que no haya ya una empresa: de
    // dos altas a la vez solo entra una.
    const { data: created, error: companyError } = await supabase.rpc('create_first_company', {
      p_user_id: userId,
      p_email: body.admin_email,
      p_full_name: body.admin_name,
      p_orchard_name: body.orchard_name,
      p_location: body.orchard_address || null,
      p_total_rows: body.total_rows || 20,
      p_piece_rate: 6.5,
      p_min_wage: 23.95,
    });
    let orchardId = created as string | null;
    if (companyError && dbErrorKind(companyError) !== 'refused') {
      // Se pudo perder solo la respuesta: borrar entonces la cuenta dejaba una
      // empresa sin admin y el registro cerrado para siempre
      const { data: profile, error: lookupError } = await supabase.from('users').select('orchard_id').eq('id', userId).maybeSingle();
      if (lookupError) {
        console.error('[provision-orchard] create_first_company, unknown result:', companyError, lookupError);
        return err(503, 'The server did not answer. Try to log in, or sign up again in a minute.', headers);
      }
      orchardId = (profile?.orchard_id as string | undefined) ?? null;
    }
    if (!orchardId) {
      console.error('[provision-orchard] create_first_company failed:', companyError);
      const { error: undoError } = await supabase.auth.admin.deleteUser(userId);
      if (undoError) console.error(`[provision-orchard] Account ${userId} left without a company:`, undoError);
      if (companyError?.message?.includes('INSTALLATION_SET_UP')) return err(403, ALREADY_SET_UP, headers);
      return err(500, 'Failed to create the company. Please try again.', headers);
    }

    // ── Paso 3: registro de auditoría (no crítico) ────────────────────────
    await auditProvisioning(supabase, { orchardId, orchardName: body.orchard_name, userId });

    return new Response(
      JSON.stringify({
        success: true,
        orchardId,
        orchardName: body.orchard_name,
        userId,
        message: 'Account created successfully. You can now log in.',
      }),
      { status: 201, headers }
    );

  } catch (e) {
    console.error('[provision-orchard] Unexpected error:', e);
    return err(500, 'An unexpected error occurred. Please try again.', headers);
  }
});

function err(status: number, message: string, headers: Record<string, string>): Response {
  return new Response(JSON.stringify({ error: message }), { status, headers });
}
