-- =============================================================================
-- Borrar a una persona no borra sus fichajes, permisos ni documentos
--
-- Con ON DELETE CASCADE, un DELETE en pickers se llevaba sin avisar los turnos
-- aprobados y sin pagar de la semana abierta (quien tenía cubetas ya estaba
-- protegido). Ahora la BD lo rechaza: con historia, la persona se archiva. Quien
-- no tiene nada (alta por error) se sigue pudiendo borrar.
-- Las tres claves ya están validadas con CASCADE: solo cambia qué pasa al borrar.
-- =============================================================================

ALTER TABLE public.daily_attendance
    DROP CONSTRAINT daily_attendance_picker_id_fkey,
    ADD CONSTRAINT daily_attendance_picker_id_fkey
        FOREIGN KEY (picker_id) REFERENCES public.pickers(id) ON DELETE RESTRICT;

ALTER TABLE public.leave_requests
    DROP CONSTRAINT leave_requests_picker_id_fkey,
    ADD CONSTRAINT leave_requests_picker_id_fkey
        FOREIGN KEY (picker_id) REFERENCES public.pickers(id) ON DELETE RESTRICT;

ALTER TABLE public.hr_documents
    DROP CONSTRAINT hr_documents_picker_id_fkey,
    ADD CONSTRAINT hr_documents_picker_id_fkey
        FOREIGN KEY (picker_id) REFERENCES public.pickers(id) ON DELETE RESTRICT;
