-- =============================================================================
-- Las invitaciones de admin solo las ve y las toca un admin
--
-- RRHH no puede invitar admins, pero veía las invitaciones pendientes de admin
-- con su email, y basta conocer ese email para registrarse con el rol invitado.
-- La política queda igual para admin; RRHH gestiona todas las demás.
-- Pendiente aparte: un token de un solo uso en el enlace (hoy vale el email).
-- =============================================================================

DROP POLICY IF EXISTS "Admin and HR manage invitations" ON public.allowed_registrations;
CREATE POLICY "Admin and HR manage invitations" ON public.allowed_registrations
    FOR ALL TO authenticated
    USING (
        (SELECT public.is_role(ARRAY['admin']))
        OR ((SELECT public.is_role(ARRAY['hr_admin'])) AND assigned_role <> 'admin')
    )
    WITH CHECK (
        (SELECT public.is_role(ARRAY['admin']))
        OR ((SELECT public.is_role(ARRAY['hr_admin'])) AND assigned_role <> 'admin')
    );
