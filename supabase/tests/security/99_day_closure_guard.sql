-- =============================================================================
-- db-5: un día cerrado solo lo reabre o lo borra un admin, y cada cierre y
-- reapertura queda en la auditoría (20261224013000_day_closure_guard).
-- =============================================================================
\set ON_ERROR_STOP 1
BEGIN;
\ir 00_harness.sql

DO $$
DECLARE v_id uuid; o text;
BEGIN
    -- Un día reabierto por un admin (fila 'open') en cada huerto
    FOREACH o IN ARRAY ARRAY['A', 'B'] LOOP
        INSERT INTO public.day_closures (orchard_id, date, status)
        VALUES (sec_test.id_of(o), CURRENT_DATE - 401, 'open') RETURNING id INTO v_id;
        INSERT INTO sec_test.ids VALUES (o || '.closure_open', v_id);
    END LOOP;
END $$;

-- ── Reabrir, mover o borrar un día cerrado ──────────────────────────────────
SELECT sec_test.deny('A.manager', 'cannot reopen a closed day of own orchard',
    $$UPDATE day_closures SET status = 'open' WHERE id = {A.closure}$$);
SELECT sec_test.deny('A.manager', 'cannot delete a closed day', $$DELETE FROM day_closures WHERE id = {A.closure}$$);
SELECT sec_test.deny('A.manager', 'cannot soft-delete a closed day', $$UPDATE day_closures SET deleted_at = now() WHERE id = {A.closure}$$);
SELECT sec_test.deny('A.manager', 'cannot move a closed day to another date',
    $$UPDATE day_closures SET date = date - 100 WHERE id = {A.closure}$$);
SELECT sec_test.allow(w, 'reopens a closed day', $$UPDATE day_closures SET status = 'open' WHERE id = {A.closure}$$)
FROM unnest(ARRAY['A.admin', 'B.admin']) AS w;
SELECT sec_test.allow('A.admin', 'deletes a closed day', $$DELETE FROM day_closures WHERE id = {A.closure}$$);

-- ── Cerrar: el manager sigue pudiendo, y firma el servidor ──────────────────
SELECT sec_test.returns('A.manager', 'closing a day is signed by the caller with server time',
    $$INSERT INTO day_closures (orchard_id, date, status, closed_by, closed_at)
      VALUES ({A}, current_date + 400, 'closed', {A.admin}, now() + interval '10 days')
      RETURNING (closed_by = auth.uid() AND closed_at = now())::text$$, 'true');
SELECT sec_test.returns('A.manager', 'closes again a day an admin reopened',
    $$UPDATE day_closures SET status = 'closed', closed_by = auth.uid(), closed_at = '2030-01-01' WHERE id = {A.closure_open}
      RETURNING (closed_by = auth.uid() AND closed_at = now())::text$$, 'true');
-- El cierre de la app es un upsert: repetirlo no falla, y no mueve la hora del
-- cierre (de ella depende qué cubetas entran en un día cerrado)
SELECT sec_test.returns('A.manager', 'closing twice keeps the first signature and updates the totals',
    $$INSERT INTO day_closures (orchard_id, date, status, closed_by, closed_at, total_buckets)
      SELECT orchard_id, date, 'closed', auth.uid(), now(), 77 FROM day_closures WHERE id = {A.closure}
      ON CONFLICT (orchard_id, date) DO UPDATE SET status = EXCLUDED.status, closed_by = EXCLUDED.closed_by,
          closed_at = EXCLUDED.closed_at, total_buckets = EXCLUDED.total_buckets
      RETURNING (closed_at < now() - interval '399 days' AND total_buckets = 77)::text$$, 'true');
SELECT sec_test.deny('A.team_leader', 'cannot close a day', $$UPDATE day_closures SET status = 'closed' WHERE id = {A.closure_open}$$);

-- ── Rastro ──────────────────────────────────────────────────────────────────
DO $$ BEGIN
    PERFORM sec_test.become('A.admin');
    UPDATE public.day_closures SET status = 'open' WHERE id IN (sec_test.id_of('A.closure'), sec_test.id_of('B.closure'));
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
END $$;
SELECT sec_test.sees('A.admin', 'the reopening is in the audit log, with its author',
    $$SELECT 1 FROM audit_logs WHERE table_name = 'day_closures' AND record_id IN ({A.closure}, {B.closure}) AND action = 'UPDATE'
        AND old_values ->> 'status' = 'closed' AND new_values ->> 'status' = 'open' AND user_id = auth.uid()$$, 2);
-- Lleva el coste del día: el manager solo lee lo de su huerto
SELECT sec_test.sees('A.manager', 'reads the audit of the closures of own orchard only',
    $$SELECT 1 FROM audit_logs WHERE table_name = 'day_closures' AND record_id IN ({A.closure}, {B.closure}) AND old_values ->> 'status' = 'closed'$$, 1);

SELECT sec_test.finish();
ROLLBACK;
