-- =============================================================================
-- check_in_from_other_orchard (migración 20261224031000): cierra el turno del
-- huerto A y abre el de B, o no hace nada. Solo la llama el servidor.
-- =============================================================================
\set ON_ERROR_STOP 1
BEGIN;
\ir 00_harness.sql

DO $$
DECLARE
    v_picker uuid;
    v_open uuid;
    v_today date := (now() AT TIME ZONE 'Pacific/Auckland')::date;
BEGIN
    INSERT INTO public.pickers (picker_id, name, orchard_id, role, status)
    VALUES ('SECTEST-MOVES-' || substr(gen_random_uuid()::text, 1, 6), 'SecTest moves', sec_test.id_of('A'), 'picker', 'active')
    RETURNING id INTO v_picker;
    INSERT INTO sec_test.ids VALUES ('A.moves', v_picker);
    INSERT INTO public.daily_attendance (picker_id, orchard_id, date, check_in, status)
    VALUES (v_picker, sec_test.id_of('A'), v_today, now() - interval '2 hours', 'present')
    RETURNING id INTO v_open;
    INSERT INTO sec_test.ids VALUES ('A.moves_open', v_open);
END $$;

-- Llama a la función y devuelve su error (o 'ok'), sin dejar nada hecho
CREATE FUNCTION sec_test.move(p_actor text, p_at timestamptz, p_close_b boolean) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE v_out text;
BEGIN
    BEGIN
        IF p_close_b THEN
            INSERT INTO public.day_closures (orchard_id, date, status, closed_at)
            VALUES (sec_test.id_of('B'), (p_at AT TIME ZONE 'Pacific/Auckland')::date, 'closed', now())
            ON CONFLICT (orchard_id, date) DO UPDATE SET status = 'closed', deleted_at = NULL;
        END IF;
        PERFORM public.check_in_from_other_orchard(sec_test.id_of(p_actor), sec_test.id_of('A.moves_open'), NULL,
            sec_test.id_of('A.moves'), sec_test.id_of('B'), p_at);
        SELECT string_agg(CASE WHEN a.orchard_id = sec_test.id_of('A') THEN 'A' ELSE 'B' END
                   || CASE WHEN a.check_out IS NULL THEN ' open' WHEN a.check_out_provisional THEN ' to review' ELSE ' closed' END,
                   ', ' ORDER BY a.check_in) INTO v_out
        FROM public.daily_attendance a WHERE a.picker_id = sec_test.id_of('A.moves');
        RAISE EXCEPTION USING ERRCODE = 'ZZ999', MESSAGE = v_out;
    EXCEPTION
        WHEN SQLSTATE 'ZZ999' THEN RETURN SQLERRM;
        WHEN OTHERS THEN RETURN SQLSTATE || ' ' || split_part(SQLERRM, ':', 1);
    END;
END $$;

SELECT sec_test.record(v = 'A to review, B open', 'moving closes A (to be reviewed) and opens B', v)
FROM sec_test.move('B.team_leader', now(), false) AS v;
SELECT sec_test.record(v = 'P0001 DAY_CLOSED', 'B closed for the day: refused', v)
FROM sec_test.move('B.manager', now(), true) AS v;
SELECT sec_test.record((SELECT check_out IS NULL FROM public.daily_attendance WHERE id = sec_test.id_of('A.moves_open')),
    'and the shift at A is still open', NULL);
SELECT sec_test.record(v = 'A to review, B open', 'an admin may check in on a closed day', v)
FROM sec_test.move('B.admin', now(), true) AS v;
-- PT409 y no 40001: PostgREST < 16 repite un 40001 sin parar (migración 20261224036000)
SELECT sec_test.record(v = 'PT409 SHIFT_CHANGED', 'never closes a shift that started later', v)
FROM sec_test.move('B.team_leader', now() - interval '3 hours', false) AS v;

SELECT sec_test.deny(w, 'cannot call check_in_from_other_orchard()',
    $$SELECT check_in_from_other_orchard(auth.uid(), {A.moves_open}, NULL, {A.moves}, {B}, now())$$)
FROM unnest(ARRAY['anon', 'A.manager', 'B.team_leader', 'B.manager', 'A.admin']) AS w;

SELECT sec_test.finish();
ROLLBACK;
