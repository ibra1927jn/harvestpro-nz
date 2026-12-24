-- =============================================================================
-- db-1 / db-9: quién firma una hoja de horas (20261224010000_attendance_signatures).
--   · Aprobar / rechazar (verified_* / rejected_*) también por UPDATE directo es
--     solo de admin, nómina y el manager del huerto, y firma quien llama.
--   · Un fichaje nuevo nace sin revisar y sin corregir, lo mande quien lo mande.
--   · La aprobación vale para lo que se revisó: si cambia la persona, el día o
--     las horas, vuelve a pendiente (aunque se mande otra firma a la vez).
-- =============================================================================
\set ON_ERROR_STOP 1
BEGIN;
\ir 00_harness.sql

DO $$
DECLARE v_id uuid; v_day date := (now() AT TIME ZONE 'Pacific/Auckland')::date - 3;
BEGIN
    -- Turno cerrado y sin revisar de una persona del equipo de A.team_leader
    INSERT INTO public.daily_attendance (picker_id, orchard_id, date, check_in, check_out, status, hours_worked, recorded_by)
    VALUES (sec_test.id_of('A.picker'), sec_test.id_of('A'), v_day,
            (v_day + time '08:00') AT TIME ZONE 'Pacific/Auckland', (v_day + time '16:00') AT TIME ZONE 'Pacific/Auckland',
            'present', 7.5, sec_test.id_of('A.team_leader'))
    RETURNING id INTO v_id;
    INSERT INTO sec_test.ids VALUES ('A.att_pending', v_id);
    -- El mismo turno otro día, aprobado por nómina
    INSERT INTO public.daily_attendance (picker_id, orchard_id, date, check_in, check_out, status, hours_worked, recorded_by, verified_by, verified_at)
    VALUES (sec_test.id_of('A.picker'), sec_test.id_of('A'), v_day - 1,
            (v_day - 1 + time '08:00') AT TIME ZONE 'Pacific/Auckland', (v_day - 1 + time '16:00') AT TIME ZONE 'Pacific/Auckland',
            'present', 7.5, sec_test.id_of('A.team_leader'), sec_test.id_of('A.payroll_admin'), now())
    RETURNING id INTO v_id;
    INSERT INTO sec_test.ids VALUES ('A.att_approved', v_id);
    -- Y otro rechazado por nómina
    INSERT INTO public.daily_attendance (picker_id, orchard_id, date, check_in, check_out, status, hours_worked, rejected_by, rejected_at, rejection_reason)
    VALUES (sec_test.id_of('A.picker'), sec_test.id_of('A'), v_day - 2,
            (v_day - 2 + time '08:00') AT TIME ZONE 'Pacific/Auckland', (v_day - 2 + time '16:00') AT TIME ZONE 'Pacific/Auckland',
            'present', 7.5, sec_test.id_of('A.payroll_admin'), now(), 'SecTest wrong hours')
    RETURNING id INTO v_id;
    INSERT INTO sec_test.ids VALUES ('A.att_rejected', v_id);
    -- Turno de 16 h corregido y aprobado (se paga entero por la corrección)
    INSERT INTO public.daily_attendance (picker_id, orchard_id, date, check_in, check_out, status, hours_worked, corrected_by, corrected_at, verified_by, verified_at)
    VALUES (sec_test.id_of('A.picker'), sec_test.id_of('A'), v_day - 3,
            (v_day - 3 + time '05:00') AT TIME ZONE 'Pacific/Auckland', (v_day - 3 + time '21:00') AT TIME ZONE 'Pacific/Auckland',
            'present', 15.5, sec_test.id_of('A.manager'), now(), sec_test.id_of('A.payroll_admin'), now())
    RETURNING id INTO v_id;
    INSERT INTO sec_test.ids VALUES ('A.att_long', v_id);
END $$;

-- ── Aprobar / rechazar por UPDATE directo ───────────────────────────────────
SELECT sec_test.deny(w, 'cannot approve a timesheet with a direct UPDATE',
    $$UPDATE daily_attendance SET verified_by = auth.uid(), verified_at = now() WHERE id = {A.att_pending}$$)
FROM unnest(ARRAY['A.team_leader', 'A.hr_admin']) AS w;
SELECT sec_test.deny(w, 'cannot approve in the name of payroll',
    $$UPDATE daily_attendance SET verified_by = {A.payroll_admin}, verified_at = now() WHERE id = {A.att_pending}$$)
FROM unnest(ARRAY['A.team_leader', 'A.hr_admin']) AS w;
SELECT sec_test.deny('A.team_leader', 'cannot approve with only verified_at',
    $$UPDATE daily_attendance SET verified_at = now() WHERE id = {A.att_pending}$$);
SELECT sec_test.deny('A.team_leader', 'cannot remove an approval',
    $$UPDATE daily_attendance SET verified_by = NULL, verified_at = NULL WHERE id = {A.att_approved}$$);
SELECT sec_test.deny('A.team_leader', 'cannot clear a rejection by payroll',
    $$UPDATE daily_attendance SET rejected_by = NULL, rejected_at = NULL, rejection_reason = NULL WHERE id = {A.att_rejected}$$);
SELECT sec_test.deny('A.team_leader', 'cannot rewrite the reason of a rejection',
    $$UPDATE daily_attendance SET rejection_reason = 'all good' WHERE id = {A.att_rejected}$$);
SELECT sec_test.deny('A.hr_admin', 'cannot reject a timesheet in the name of payroll',
    $$UPDATE daily_attendance SET rejected_by = {A.payroll_admin}, rejected_at = now(), rejection_reason = 'x' WHERE id = {A.att_pending}$$);

-- El manager del huerto sí puede (cola antigua de aprobaciones), pero firma él
SELECT sec_test.returns('A.manager', 'manager approves directly and is always the signer',
    $$UPDATE daily_attendance SET verified_by = {A.payroll_admin} WHERE id = {A.att_pending}
      RETURNING (verified_by = auth.uid() AND verified_at >= now())::text$$, 'true');
SELECT sec_test.returns('A.manager', 'approving a rejected timesheet clears the rejection',
    $$UPDATE daily_attendance SET verified_by = auth.uid() WHERE id = {A.att_rejected}
      RETURNING (verified_by IS NOT NULL AND rejected_at IS NULL AND rejected_by IS NULL)::text$$, 'true');
SELECT sec_test.returns('A.manager', 'manager rejects directly and is always the signer',
    $$UPDATE daily_attendance SET rejected_by = {A.payroll_admin}, rejected_at = '2030-01-01', rejection_reason = 'SecTest wrong'
      WHERE id = {A.att_approved}
      RETURNING (rejected_by = auth.uid() AND rejected_at <= now() AND verified_by IS NULL AND verified_at IS NULL)::text$$, 'true');
SELECT sec_test.deny('A.manager', 'a direct rejection also needs a reason',
    $$UPDATE daily_attendance SET rejected_by = auth.uid(), rejected_at = now() WHERE id = {A.att_pending}$$, ARRAY['22023']);
SELECT sec_test.deny('A.manager', 'cannot approve an open shift with a direct UPDATE',
    $$UPDATE daily_attendance SET verified_by = auth.uid(), verified_at = now() WHERE id = {A.att}$$, ARRAY['22023']);
-- La vía de la app sigue igual
SELECT sec_test.returns(w, 'review_timesheet still approves',
    $$SELECT (verified_by = auth.uid())::text FROM review_timesheet({A.att_pending}, 'approve')$$, 'true')
FROM unnest(ARRAY['A.manager', 'A.payroll_admin', 'A.admin']) AS w;
SELECT sec_test.returns('A.payroll_admin', 'review_timesheet still rejects an approved timesheet',
    $$SELECT (rejected_by = auth.uid() AND verified_by IS NULL)::text FROM review_timesheet({A.att_approved}, 'reject', 'SecTest wrong')$$, 'true');

-- ── Un fichaje nuevo nace sin revisar ───────────────────────────────────────
SELECT sec_test.returns(w, 'a new timesheet is born without approval, rejection or correction',
    $$INSERT INTO daily_attendance (picker_id, orchard_id, date, check_in, check_out, status, hours_worked, recorded_by,
                                    verified_by, verified_at, corrected_by, corrected_at, correction_reason)
      VALUES ({A.picker}, {A}, (now() AT TIME ZONE 'Pacific/Auckland')::date - 5, now() - interval '5 days 20 hours', now() - interval '5 days',
              'present', 20, {A.manager}, {A.payroll_admin}, now(), {A.manager}, now(), 'ok')
      RETURNING concat_ws('|', verified_by IS NULL AND verified_at IS NULL,
                          corrected_by IS NULL AND corrected_at IS NULL AND correction_reason IS NULL,
                          recorded_by = auth.uid(),
                          shift_needs_review(check_in, check_out, corrected_at))$$, 't|t|t|t')
FROM unnest(ARRAY['A.team_leader', 'A.hr_admin', 'A.manager', 'A.admin']) AS w;
-- El servidor (clave de servicio, semillas) sí puede poner una hoja ya aprobada
SELECT sec_test.record((SELECT verified_by = sec_test.id_of('A.payroll_admin') FROM public.daily_attendance WHERE id = sec_test.id_of('A.att_approved')),
    'server: can still store an approved timesheet', NULL);

-- ── Quién corrige y quién fichó: lo pone el servidor ────────────────────────
SELECT sec_test.returns('A.team_leader', 'a correction is signed by whoever makes it, now',
    $$UPDATE daily_attendance SET corrected_by = {A.manager}, corrected_at = '2030-01-01', correction_reason = 'fix', check_out = check_out + interval '10 minutes'
      WHERE id = {A.att_pending} RETURNING (corrected_by = auth.uid() AND corrected_at = now())::text$$, 'true');
SELECT sec_test.returns('A.team_leader', 'the signature of a correction cannot be erased',
    $$UPDATE daily_attendance SET corrected_by = NULL, corrected_at = NULL WHERE id = {A.att_long}
      RETURNING (corrected_by = {A.manager} AND corrected_at IS NOT NULL)::text$$, 'true');
SELECT sec_test.returns('A.team_leader', 'who recorded the shift does not change',
    $$UPDATE daily_attendance SET recorded_by = {A.manager} WHERE id = {A.att_pending} RETURNING (recorded_by = {A.team_leader})::text$$, 'true');
SELECT sec_test.returns('A.team_leader', 'cannot rewrite the reason of a correction signed by someone else',
    $$UPDATE daily_attendance SET correction_reason = 'the manager told me to' WHERE id = {A.att_long}
      RETURNING (correction_reason IS NULL AND corrected_by = {A.manager})::text$$, 'true');
SELECT sec_test.returns('A.team_leader', 'a new correction carries its own reason and signature',
    $$UPDATE daily_attendance SET corrected_by = auth.uid(), corrected_at = now() + interval '1 second', correction_reason = 'fix' WHERE id = {A.att_long}
      RETURNING (correction_reason = 'fix' AND corrected_by = auth.uid())::text$$, 'true');

-- ── Un manager sin huerto no revisa los de los demás ────────────────────────
-- (huerto NULL: la comparación daba NULL y NOT (NULL) no lanzaba la excepción)
DO $$ BEGIN UPDATE public.users SET orchard_id = NULL WHERE id = sec_test.id_of('B.manager'); END $$;
SELECT sec_test.deny('B.manager', 'a manager without orchard cannot ' || d || ' a timesheet through review_timesheet',
    'SELECT * FROM review_timesheet({A.att_pending}, ''' || d || ''', ''SecTest wrong'')')
FROM unnest(ARRAY['approve', 'reject']) AS d;
SELECT sec_test.deny('B.manager', 'a manager without orchard cannot approve with a direct UPDATE',
    $$UPDATE daily_attendance SET verified_by = auth.uid() WHERE id = {A.att_pending}$$);

-- ── La aprobación no viaja con el fichaje ───────────────────────────────────
SELECT sec_test.returns('A.team_leader', 'moving an approved shift to another day clears the approval',
    $$UPDATE daily_attendance SET date = date + 1 WHERE id = {A.att_approved}
      RETURNING (verified_by IS NULL AND verified_at IS NULL)::text$$, 'true');
SELECT sec_test.returns('A.manager', 'giving an approved shift to another person clears the approval',
    $$UPDATE daily_attendance SET picker_id = {A.runner2} WHERE id = {A.att_approved}
      RETURNING (verified_by IS NULL AND verified_at IS NULL)::text$$, 'true');
SELECT sec_test.returns('A.admin', 'moving an approved shift to another orchard clears the approval',
    $$UPDATE daily_attendance SET orchard_id = {B} WHERE id = {A.att_approved}
      RETURNING (verified_by IS NULL AND verified_at IS NULL)::text$$, 'true');
SELECT sec_test.returns('A.manager', 'changing the status of an approved shift clears the approval',
    $$UPDATE daily_attendance SET status = 'absent' WHERE id = {A.att_approved} RETURNING (verified_by IS NULL)::text$$, 'true');
SELECT sec_test.returns('A.manager', 'deleting an approved shift clears the approval (a restored one is reviewed again)',
    $$UPDATE daily_attendance SET deleted_at = now() WHERE id = {A.att_approved} RETURNING (verified_by IS NULL)::text$$, 'true');
SELECT sec_test.returns('A.manager', 'hours changed and re-signed in the same UPDATE: pending',
    $$UPDATE daily_attendance SET check_out = check_out + interval '3 hours', verified_by = {A.payroll_admin}, verified_at = now()
      WHERE id = {A.att_approved} RETURNING (verified_by IS NULL AND verified_at IS NULL)::text$$, 'true');
SELECT sec_test.returns('A.team_leader', 'a note keeps the approval',
    $$UPDATE daily_attendance SET notes = 'seen' WHERE id = {A.att_approved} RETURNING (verified_by = {A.payroll_admin})::text$$, 'true');
SELECT sec_test.returns('A.team_leader', 'sending the same values keeps the approval',
    $$UPDATE daily_attendance SET verified_by = verified_by, date = date, picker_id = picker_id, check_out = check_out WHERE id = {A.att_approved}
      RETURNING (verified_by = {A.payroll_admin})::text$$, 'true');

SELECT sec_test.finish();
ROLLBACK;
