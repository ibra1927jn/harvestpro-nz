-- =============================================================================
-- Un manager solo desvincula o archiva a gente de SU huerto
--
-- guard_user_changes dejaba a cualquier manager quitar el huerto a cualquier
-- persona de campo, y guard_picker_team_changes archivar su ficha, sin mirar
-- dónde trabaja ahora: con la lista de Equipos abierta desde antes (o una baja
-- en la cola del móvil) dejaba sin huerto y archivada, en mitad del día, a una
-- persona que ya estaba en otro huerto. Lo hace el manager de allí, RRHH o un
-- admin. Vincular a alguien al huerto propio sigue igual.
--
-- Mismas funciones que en 20261224045000 y 20261016000000, con esa regla más.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.guard_user_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_my_role text;
    v_my_orchard uuid;
    v_reg RECORD;
    v_basic text[] := ARRAY['team_leader', 'runner', 'qc_inspector', 'logistics'];
    -- Roles que trabajan para la empresa entera y cambian de huerto en la app
    v_switchers text[] := ARRAY['manager', 'hr_admin', 'payroll_admin'];
BEGIN
    -- Funciones del servidor (clave de servicio) y SQL directo: sin límites
    IF v_uid IS NULL THEN
        RETURN NEW;
    END IF;

    -- Solo cuentas activas (y con 2FA si su rol lo exige) tienen rol aquí
    SELECT role, orchard_id INTO v_my_role, v_my_orchard FROM public.users
    WHERE id = v_uid AND is_active AND public.mfa_satisfied();
    -- Sin fila activa: rol vacío, nunca NULL (NOT (NULL) no lanzaría la excepción)
    v_my_role := COALESCE(v_my_role, '');

    IF v_my_role = 'admin' THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        -- Alta propia: la invitación que gastó esta cuenta con su enlace, sin usar aún
        IF NEW.id IS DISTINCT FROM v_uid THEN
            RAISE EXCEPTION 'Cannot create other users' USING ERRCODE = '42501';
        END IF;
        SELECT * INTO v_reg FROM public.allowed_registrations ar
        WHERE lower(ar.email) = lower((SELECT email FROM auth.users WHERE id = v_uid))
          AND ar.claimed_by = v_uid
          AND ar.used_at IS NULL
          -- Caducada al gastarla: ya no vale (RRHH / admin la reenvía)
          AND (ar.expires_at IS NULL OR ar.expires_at > ar.claimed_at)
        ORDER BY ar.claimed_at DESC
        LIMIT 1;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'No invitation for this account' USING ERRCODE = '42501';
        END IF;
        IF NEW.role IS DISTINCT FROM COALESCE(v_reg.role, v_reg.assigned_role) THEN
            RAISE EXCEPTION 'Role does not match the invitation' USING ERRCODE = '42501';
        END IF;
        IF v_reg.orchard_id IS NOT NULL AND NEW.orchard_id IS DISTINCT FROM v_reg.orchard_id THEN
            RAISE EXCEPTION 'Orchard does not match the invitation' USING ERRCODE = '42501';
        END IF;
        UPDATE public.allowed_registrations SET used_at = now() WHERE id = v_reg.id;
        -- El email del perfil es el de la cuenta, no el que mande el cliente
        NEW.email := (SELECT email FROM auth.users WHERE id = v_uid);
        RETURN NEW;
    END IF;

    -- UPDATE
    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.email IS DISTINCT FROM OLD.email THEN
        RAISE EXCEPTION 'Cannot change user id or email' USING ERRCODE = '42501';
    END IF;

    IF NEW.role IS DISTINCT FROM OLD.role THEN
        RAISE EXCEPTION 'Only an admin can change roles' USING ERRCODE = '42501';
    END IF;

    IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
        -- Como manage-admin: la cuenta de un admin solo la toca otro admin
        IF OLD.role = 'admin' THEN
            RAISE EXCEPTION 'Only an admin can activate or deactivate an admin' USING ERRCODE = '42501';
        END IF;
        -- RRHH; o un manager reactivando a personal de campo al vincularlo
        IF NOT (
            v_my_role = 'hr_admin'
            OR (v_my_role = 'manager' AND OLD.role = ANY (v_basic) AND NEW.is_active)
        ) THEN
            RAISE EXCEPTION 'Not allowed to change active status' USING ERRCODE = '42501';
        END IF;
    END IF;

    IF NEW.orchard_id IS DISTINCT FROM OLD.orchard_id THEN
        -- Uno mismo si es rol de empresa/oficina; RRHH; o un manager vinculando
        -- personal de campo a su huerto o desvinculándolo
        IF NOT (
            (OLD.id = v_uid AND v_my_role = ANY (v_switchers))
            OR v_my_role = 'hr_admin'
            OR (v_my_role = 'manager' AND OLD.role = ANY (v_basic)
                -- Lo saca de SU huerto o lo trae a él. Manager sin huerto: NULL no es permiso
                AND COALESCE(COALESCE(NEW.orchard_id, OLD.orchard_id) = v_my_orchard, false))
        ) THEN
            IF v_my_role = 'manager' AND NEW.orchard_id IS NULL THEN
                RAISE EXCEPTION 'PERSON_IN_ANOTHER_ORCHARD: this person works in another orchard; unlinking is done there or by HR'
                    USING ERRCODE = '42501';
            END IF;
            RAISE EXCEPTION 'Not allowed to change this user''s orchard' USING ERRCODE = '42501';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_picker_team_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_role text;
    v_orchard uuid;
BEGIN
    -- Funciones del servidor (service role) y sistema: sin usuario, sin regla
    IF auth.uid() IS NULL THEN
        IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
        RETURN NEW;
    END IF;

    SELECT role, orchard_id INTO v_role, v_orchard FROM public.users WHERE id = auth.uid();

    -- ── Team leader ──────────────────────────────────────────────────────
    IF v_role = 'team_leader' THEN
        IF TG_OP = 'DELETE' THEN
            RAISE EXCEPTION 'TEAM_LEADER_CANNOT_REMOVE_PICKERS: removing people is done by HR'
                USING ERRCODE = '42501';
        END IF;
        IF TG_OP = 'UPDATE' AND (
               NEW.role IS DISTINCT FROM OLD.role
            OR NEW.orchard_id IS DISTINCT FROM OLD.orchard_id
            OR (NEW.team_leader_id IS DISTINCT FROM OLD.team_leader_id
                AND NOT (OLD.team_leader_id IS NULL AND NEW.team_leader_id = auth.uid()))
            OR NEW.status IS DISTINCT FROM OLD.status
            OR NEW.archived_at IS DISTINCT FROM OLD.archived_at
            OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at
        ) THEN
            RAISE EXCEPTION 'TEAM_LEADER_CANNOT_MOVE_PICKERS: releasing, moving, archiving or changing role or orchard is done by HR'
                USING ERRCODE = '42501';
        END IF;
        IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
        RETURN NEW;
    END IF;

    IF v_role IS DISTINCT FROM 'manager' THEN
        IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
        RETURN NEW;
    END IF;

    -- ── Manager ──────────────────────────────────────────────────────────
    IF TG_OP = 'INSERT' AND COALESCE(NEW.role, 'picker') = 'picker' THEN
        RAISE EXCEPTION 'MANAGER_CANNOT_MANAGE_PICKERS: adding pickers to a team is done by the team leader or HR'
            USING ERRCODE = '42501';
    END IF;

    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'MANAGER_CANNOT_MANAGE_PICKERS: removing people is done by HR'
            USING ERRCODE = '42501';
    END IF;

    IF TG_OP = 'UPDATE' AND NEW.role IS DISTINCT FROM OLD.role
       AND 'picker' IN (COALESCE(OLD.role, 'picker'), COALESCE(NEW.role, 'picker')) THEN
        RAISE EXCEPTION 'MANAGER_CANNOT_MANAGE_PICKERS: changing a picker''s role is done by HR'
            USING ERRCODE = '42501';
    END IF;

    IF TG_OP = 'UPDATE' AND COALESCE(OLD.role, 'picker') = 'picker' AND (
           NEW.team_leader_id IS DISTINCT FROM OLD.team_leader_id
        OR (NEW.status IN ('inactive', 'archived') AND NEW.status IS DISTINCT FROM OLD.status)
        OR (NEW.archived_at IS NOT NULL AND OLD.archived_at IS NULL)
        OR (NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL)
    ) THEN
        RAISE EXCEPTION 'MANAGER_CANNOT_MANAGE_PICKERS: moving or removing pickers from a team is done by the team leader or HR'
            USING ERRCODE = '42501';
    END IF;

    -- Quien trabaja en otro huerto lo saca o lo archiva el manager de allí (o RRHH).
    -- Si viene de su cuenta (sync_person_from_user) ya lo ha decidido guard_user_changes.
    IF TG_OP = 'UPDATE' AND pg_trigger_depth() = 1
       AND OLD.orchard_id IS NOT NULL AND OLD.orchard_id IS DISTINCT FROM v_orchard AND (
           NEW.orchard_id IS NULL
        OR (NEW.status IN ('inactive', 'archived') AND NEW.status IS DISTINCT FROM OLD.status)
        OR (NEW.archived_at IS NOT NULL AND OLD.archived_at IS NULL)
        OR (NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL)
    ) THEN
        RAISE EXCEPTION 'PERSON_IN_ANOTHER_ORCHARD: this person works in another orchard; unlinking or archiving is done there or by HR'
            USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
END;
$$;
