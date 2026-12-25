# Personas, contratos y RR. HH.

56 arreglos. Volver a la [lista general](../2026-12-25-lista-de-arreglos.md) o al [índice por archivo](por-archivo.md).

Sin prueba propia, hay que mirarlos a mano al unir: PER-22, PER-42, PER-53.

### PER-01

- **Fallaba:** Dar de alta sin señal a alguien con un distintivo ya usado le cambiaba el nombre y el equipo a quien lo tenía, y sus cubetas y horas pasaban a la persona nueva.
- **Ahora:** El distintivo repetido se dice al momento y, si llega al servidor, se rechaza con su motivo sin tocar a la otra persona.
- **Archivos:** `src/services/sync-processors/picker.processor.ts`, `src/repositories/picker-crud.repository.ts`, `src/stores/slices/crewSlice.ts`, `src/components/common/syncTypeLabel.ts`, `src/i18n/serverErrorText.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/sync-processors/picker.processor.test.ts` «un distintivo que ya es de otra persona no la toca: se rechaza con el motivo»; `src/integration/queue-order-owner.integration.test.tsx` «never overwrites the person who already has that badge: it fails with the reason», «is told at once when somebody in the crew already uses the badge»
- **Al unir:** El motivo se dice con src/i18n/serverErrorText.ts: el texto del error de picker.processor.ts y el de ahí tienen que coincidir. crewSlice.ts usa además matchCode() de src/services/scanLookup.ts (`9a16f941`, [CUB-05](05-escaner-y-cubetas.md#cub-05), [CUB-06](05-escaner-y-cubetas.md#cub-06), [CUB-07](05-escaner-y-cubetas.md#cub-07)…) y BadgeTakenError de src/utils/badgeTakenError.ts (`6a7000c6`, [PRI-02](16-privacidad.md#pri-02)), y picker.processor.ts usa src/services/rosterCache.ts (`4fdb2355`, [HOR-28](01-fichajes-y-horas.md#hor-28)).
- **Cambios:** `399ad252`, `122b411d`

### PER-02

- **Fallaba:** Dar de baja a alguien en la lista de personal no cerraba su cuenta y podía seguir entrando en la app.
- **Ahora:** La baja cierra la cuenta y sus sesiones, volver a dar de alta la abre, y las cubetas recogidas antes de irse se pueden seguir subiendo.
- **Archivos:** ninguno de la app
- **Base de datos:** `20261224011000_termination_locks_account.sql`: Tabla pickers: función sync_account_from_person y disparador trg_sync_account_from_person, que cierran o abren la cuenta en users; set_picker_archived_at y trg_pickers_archived_at ponen la fecha de la baja; check_in_picker y check_out_picker ya no cambian la situación laboral; pone fecha a las bajas antiguas y cierra la cuenta de quien ya constaba de baja, menos administración; `20261224032000_left_people_shift_updates.sql`: set_picker_archived_at: con una sesión abierta, la fecha de la baja la pone siempre la base y no se mueve mientras dura; `20261224034000_termination_keeps_hr_status.sql`: sync_account_from_person conserva la baja que puso recursos humanos (inactive), para que sigan entrando las cubetas de antes de irse; `20261224035000_attendance_deletes_and_no_orchard.sql`: Versión que queda de sync_account_from_person: suspender a quien ya estaba de baja no vuelve a abrir su cuenta; `20261224062000_upgrade_keeps_hr_termination.sql`: Arregla los datos: devuelve a inactive a quien la actualización había pasado a archived sin que lo hiciera nadie.
- **La vigila:** `supabase/tests/security/99_termination_locks_account.sql` «terminating a runner in the staff list locks the account», «bringing a runner back unlocks the account», «a bucket picked before a runner was terminated can still be uploaded», «server: the upgrade locks the account of someone who had left and keeps what HR recorded»; `supabase/tests/security/99_deletes_and_no_orchard.sql` «suspending someone who had left does not reopen the account», «server: the account of someone suspended after leaving stays closed»
- **Al unir:** Aplicar las cinco migraciones en orden. La primera cierra la cuenta de quien ya constaba de baja: conviene contar antes cuántas son.
- **Cambios:** `22e5d41b`, `98d51fc2`, `d1766425`, `afc93bc4`, `d2b524b2`

### PER-03

- **Fallaba:** Borrar a una persona se llevaba también sus turnos sin pagar, sus permisos y sus documentos.
- **Ahora:** Quien tiene historial no se puede borrar, solo archivar, y todo lo suyo se conserva.
- **Archivos:** ninguno de la app
- **Base de datos:** `20261224016000_keep_history_of_people.sql`: Tablas daily_attendance, leave_requests y hr_documents: su enlace con pickers (daily_attendance_picker_id_fkey, leave_requests_picker_id_fkey y hr_documents_picker_id_fkey) pasa de borrar en cascada a impedir el borrado (ON DELETE RESTRICT).
- **La vigila:** `supabase/tests/security/25_picker_teams.sql` «cannot delete a person with ${k} (archive instead)», «archives a person with history», «deletes a picker without history»
- **Cambios:** `354d7b68`

### PER-04

- **Fallaba:** Desvincular a alguien de un huerto podía acabar borrando a la persona.
- **Ahora:** Nunca se borra, y si el cambio no ha tenido efecto se avisa.
- **Archivos:** `src/repositories/user-service.repository.ts`, `src/services/user.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/__tests__/user.e2e.test.ts` «fails visibly instead of deleting when the change had no effect», «archives the person and finishes»
- **Cambios:** `354d7b68`

### PER-05

- **Fallaba:** Al dar de baja a alguien con cuenta, las cubetas de antes de irse que llegaban tarde se rechazaban.
- **Ahora:** La cuenta se cierra, la ficha se queda como la dejó RR. HH. y esas cubetas se aceptan, también las de quien ya se había ido antes de esta versión.
- **Archivos:** ninguno de la app
- **Base de datos:** `20261224034000_termination_keeps_hr_status.sql`: sync_account_from_person(): al dar de baja a alguien con cuenta, la cuenta se cierra y la ficha conserva el estado que puso RR. HH. en vez de pasar a archivada; `20261224035000_attendance_deletes_and_no_orchard.sql`: Versión que queda de sync_account_from_person(): además, pasar de baja a suspensión no reabre la cuenta. El resto de esta migración es de otro arreglo de fichajes (`d2b524b2`); `20261224062000_upgrade_keeps_hr_termination.sql`: Arregla los datos: en pickers vuelven a inactive las personas que el sistema pasó a archived al actualizar y siguen con la cuenta cerrada.
- **La vigila:** `supabase/tests/security/99_termination_locks_account.sql` «terminating a runner in the staff list locks the account», «a bucket picked before a runner was terminated can still be uploaded», «server: the upgrade locks the account of someone who had left and keeps what HR recorded»
- **Al unir:** El fallo lo trajo `22e5d41b` ([PER-02](02-personas-y-contratos.md#per-02)) (cerrar la cuenta al dar de baja) y nunca estuvo en main: su migración `20261224011000` ([PER-02](02-personas-y-contratos.md#per-02)) y estas tres van juntas y en orden. La prueba de la última necesita la copia de migraciones que hace scripts/test-local-db.py.
- **Cambios:** `98d51fc2`, `aeeed5a6`, `d1766425`, `d2b524b2`

### PER-06

- **Fallaba:** Si no se podía desvincular a alguien desde la ventana de vincular personal, decía que sí se había hecho.
- **Ahora:** Dice que no se ha podido, y la persona sigue en la lista.
- **Archivos:** `src/hooks/useManagerActions.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useManagerActions.unlink.test.ts` «reloads the crew and passes the error on when the unlink fails»
- **Al unir:** La pantalla de equipos lo dice desde `d2b524b2` ([BDD-06](10-permisos-y-servidor.md#bdd-06), [HOR-07](01-fichajes-y-horas.md#hor-07), [HOR-25](01-fichajes-y-horas.md#hor-25)…), que necesita este cambio. `54fff23b` ([PER-39](02-personas-y-contratos.md#per-39)), `6ad56192` ([ENV-30](04-sin-senal-y-envios.md#env-30)) y `92a6d8b7` ([HOR-64](01-fichajes-y-horas.md#hor-64)) cambiaron después la misma función (la última no deja desvincular a quien sigue fichado): usar la versión final de useManagerActions.ts.
- **Cambios:** `f81d10e6`

### PER-07

- **Fallaba:** La pantalla de equipos no decía nada cuando desvincular a alguien fallaba.
- **Ahora:** Sale un aviso y la persona sigue en la lista.
- **Archivos:** `src/components/views/manager/TeamsView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/TeamsView.test.tsx` «si desvincular falla, lo dice (antes solo quedaba en el log)»
- **Cambios:** `d2b524b2`

### PER-08

- **Fallaba:** Un documento con tildes, macrones o signos como # o % en el nombre no se podía subir o se guardaba con el nombre cortado.
- **Ahora:** Se guarda con un nombre neutro, y los guardados antes se siguen abriendo. En la lista sale el título que se escribe al subirlo, no el nombre del archivo.
- **Archivos:** `src/repositories/hr-documents.repository.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/repositories/hr-documents.repository.test.ts` «%s is stored under a neutral name, the same in the row and in the store», «files stored before with a cut name (%s) are removed too»
- **Cambios:** `8ee4f4e8`

### PER-09

- **Fallaba:** Al borrar un documento, como un pasaporte, desaparecía de la lista aunque el archivo no se hubiera borrado.
- **Ahora:** Primero se borra el archivo, y si no se puede el documento sigue en la lista con un aviso para intentarlo otra vez.
- **Archivos:** `src/repositories/hr-documents.repository.ts`, `src/components/views/hhrr/DocumentsTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/repositories/hr-documents.repository.test.ts` «if the file cannot be removed it says so and keeps the row, and a retry works», «a document whose file is already gone can still be deleted»; `src/components/views/hhrr/DocumentsTab.test.tsx` «a document that could not be deleted stays in the list, with a message to try again»
- **Cambios:** `8ee4f4e8`

### PER-10

- **Fallaba:** Un archivo vacío, por un escaneo fallido o una descarga a medias, se aceptaba como copia firmada y quitaba el aviso de que faltaba.
- **Ahora:** Se rechaza diciendo el motivo, y los vacíos aceptados antes ya no quitan el aviso de que falta el documento. Siguen saliendo en la lista de documentos, para poder borrarlos, y en la ficha de la persona.
- **Archivos:** `src/repositories/hr-documents.repository.ts`, `src/components/views/hhrr/ContractsTab.tsx`, `src/components/views/hhrr/DocumentsTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/repositories/hr-documents.repository.test.ts` «an empty file (failed scan, still downloading) is not a document»; `src/components/views/hhrr/DocumentsTab.test.tsx` «an empty file is not uploaded, and it says why»; `src/repositories/moreThan1000.test.ts` «documents of each person: all of them, without the empty files stored before they were refused»
- **Cambios:** `190f623b`, `2204050c`

### PER-11

- **Fallaba:** Sin señal o con el servidor caído, recursos humanos enseñaba 0 personas y ningún visado por caducar como si fuera verdad.
- **Ahora:** Dice que no se ha podido cargar y deja reintentar, sin ceros.
- **Archivos:** `src/hooks/useHHRR.ts`, `src/pages/HHRR.tsx`, `src/services/hhrr.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/pages/HHRR.test.tsx` «if the data could not be read it says so instead of showing zeros, and retries»; `src/hooks/useHHRR.test.ts` «says that the load failed and clears it when a retry works»; `src/services/__tests__/hhrr.service.test.ts` «fails when the staff list cannot be read, instead of answering with an empty company»
- **Cambios:** `4bfb73fa`

### PER-12

- **Fallaba:** Con más de mil personas o documentos, recursos humanos dejaba de ver una parte sin ningún aviso, incluida gente recién contratada.
- **Ahora:** Se leen todos, y la pantalla de documentos enseña 50 cada vez y permite buscar por persona o por título.
- **Archivos:** `src/components/views/hhrr/DocumentsTab.tsx`, `src/repositories/hr-documents.repository.ts`, `src/repositories/user.repository.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/repositories/moreThan1000.test.ts` «HR documents: all of them, each one once, newest first», «staff: nobody disappears behind the people of past seasons», «documents of each person: all of them, without the empty files stored before they were refused»; `src/components/views/hhrr/DocumentsTab.test.tsx` «pinta 50, dice cuántos hay y enseña más al pedirlo», «busca por persona (sin tildes) y por título en TODOS, no solo en los pintados»
- **Cambios:** `a6763639`, `190f623b`

### PER-13

- **Fallaba:** Si no se podía leer la plantilla, los documentos salían sin decir de quién eran y al subir uno no había a quién elegir, sin ningún aviso.
- **Ahora:** Se dice que faltan los nombres y se pueden volver a leer.
- **Archivos:** `src/components/views/hhrr/DocumentsTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/hhrr/DocumentsTab.test.tsx` «people not read: the documents stay, it says the names are missing and Retry gets them»
- **Cambios:** `e6b4236f`

### PER-14

- **Fallaba:** Si el huerto no se había podido cargar, la pantalla de documentos pedía elegir uno.
- **Ahora:** Dice que no se ha podido cargar y deja reintentar.
- **Archivos:** `src/components/views/hhrr/DocumentsTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/hhrr/DocumentsTab.test.tsx` «no orchard because it could not be read: could not load, not "Select an orchard first"»
- **Cambios:** `e6b4236f`

### PER-15

- **Fallaba:** La copia de los datos de una persona y el acuerdo de trabajo que sabe crear la app llevaban por la mañana la fecha del día anterior.
- **Ahora:** Llevan el día de Nueva Zelanda, aunque ninguna pantalla los ofrece todavía.
- **Archivos:** `src/services/data-export.service.ts`, `src/services/employment-agreement.service.ts`, `src/types/index.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/__tests__/data-export.service.test.ts` «names the file with the New Zealand date, also in the morning»; `src/services/__tests__/employment-agreement.service.test.ts` «dates the agreement with the New Zealand day, also in the morning»
- **Al unir:** En src/types/index.ts solo se arregla un carácter roto de un comentario.
- **Cambios:** `85ed430d`

### PER-16

- **Fallaba:** En una empresa con más de 1000 personas, las que pasaban de 1000 no salían en el equipo y no se podían fichar ni escanear, sin ningún aviso.
- **Ahora:** Se lee la plantilla entera, también cuando cambian muchas personas a la vez.
- **Archivos:** `src/stores/storeSync.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/stores/storeSync.paging.test.ts` «the whole crew is loaded», «also with the simple load that is used when the normal one fails», «and more than 1000 people changed at once (an import) reach a phone that was already open»
- **Cambios:** `32bd1139`

### PER-17

- **Fallaba:** Las solicitudes de permiso que no se podían leer desaparecían de la pantalla sin decir nada.
- **Ahora:** Se dice que no se han podido cargar, y las que ya se habían leído se quedan mientras «Asistencia» siga abierta.
- **Archivos:** `src/hooks/useLeave.ts`, `src/components/views/team-leader/MyLeaveRequests.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/team-leader/AttendanceView.loadFailed.test.tsx` «my leave requests not read: says so instead of hiding them», «my leave requests: the ones already read stay, with the calm notice»
- **Cambios:** `3bb3e1d1`, `ed48f982`

### PER-18

- **Fallaba:** Si la ficha de una persona no se podía leer, decía que no existía o que no tenía historial.
- **Ahora:** Dice que no se ha podido cargar y deja reintentar.
- **Archivos:** `src/components/PickerDrawer/PickerDrawer.tsx`, `src/components/PickerDrawer/PickerDrawerHistory.tsx`, `src/components/PickerDrawer/PickerDrawerParts.tsx`, `src/components/PickerDrawer/usePickerDrawerData.ts`, `src/repositories/picker-history.repository.ts`, `src/services/picker-history.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/PickerDrawer/PickerDrawer.test.tsx` «history that could not be read is not "not found"», «a history that could not be read is not «no history» or «not found»», «today without having read the harvest is not "no scans today"»; `src/components/PickerDrawer/usePickerDrawerData.test.ts` «history that could not be read: says so, and can be read again»; `src/services/__tests__/picker-history.prices.test.ts` «a history that could not be read is a failure, not «no history»»
- **Cambios:** `96c9ff68`, `fca17acf`

### PER-19

- **Fallaba:** Al abrir la ficha de otra persona podía quedarse en pantalla el historial de la anterior.
- **Ahora:** Nunca se enseña el historial de otra persona, aunque su respuesta llegue tarde.
- **Archivos:** `src/components/PickerDrawer/usePickerDrawerData.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/PickerDrawer/usePickerDrawerData.test.ts` «never shows the history of the person opened before», «a late history of the previous person does not land on the one open now»
- **Cambios:** `96c9ff68`, `fca17acf`

### PER-20

- **Fallaba:** En la ficha de quien lleva un equipo o trabaja de runner, las horas de hoy seguían subiendo después de fichar la salida.
- **Ahora:** Se paran al fichar la salida y descuentan el descanso.
- **Archivos:** `src/components/PickerDrawer/usePickerDrawerData.ts`, `src/components/common/picker-profile/RunnerPanel.tsx`, `src/components/common/picker-profile/TeamLeaderPanel.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/PickerDrawer/usePickerDrawerData.test.ts` «hours of a team leader or runner stop when they clock out»
- **Cambios:** `fca17acf`

### PER-21

- **Fallaba:** Si los permisos o los documentos no se podían leer, la agenda decía que no había nada ese día y la planificación que ningún visado caducaba en 90 días.
- **Ahora:** Sale un guion hasta que se leen, y la agenda dice que no ha podido cargar y deja reintentar.
- **Archivos:** `src/components/views/hhrr/CalendarTab.tsx`, `src/components/views/hhrr/SeasonalPlanningTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/hhrr/CalendarTab.test.tsx` «says so when the agenda cannot be loaded», «documents not read: a day without entries is not "Nothing scheduled" (a visa may expire)»; `src/components/views/hhrr/SeasonalPlanningTab.test.tsx` «documents not read: does not say that no visa expires»
- **Cambios:** `08739404`, `a12c90f6`

### PER-22

- **Fallaba:** Al pasar rápido de un mes a otro en la agenda de permisos, podía quedarse en pantalla lo de un mes que contestó tarde.
- **Ahora:** Solo cuenta lo último que se pidió.
- **Archivos:** `src/components/views/hhrr/CalendarTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** sin prueba propia. Ninguna prueba hace contestar dos meses en distinto orden; está en la lectura de la agenda.
- **Cambios:** `a12c90f6`

### PER-23

- **Fallaba:** Si alguien venía a trabajar en un día de permiso, recursos humanos no se enteraba.
- **Ahora:** La agenda marca ese día y enseña las horas trabajadas, también con toda la plantilla de permiso a la vez. Solo mira los permisos aprobados de día entero: en medio día de permiso se trabaja el otro medio.
- **Archivos:** `src/components/views/hhrr/CalendarTab.tsx`, `src/services/leave.service.ts`, `src/repositories/attendance.repository.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/hhrr/CalendarTab.test.tsx` «says who worked on a day of leave, with the hours», «the leaves stay on screen when the shifts cannot be read, and it says so»; `src/services/leave.service.test.ts` «finds the shifts on days of approved leave, whole days only, inside what is on screen»; `src/repositories/attendance.repository.test.ts` «getShiftsOfPeople asks for a long list of people in parts: in one address it was too long (414)»
- **Cambios:** `2320cd35`, `58a4baf5`

### PER-24

- **Fallaba:** Si fallaba solo una parte de la lectura, recursos humanos enseñaba 0 alertas, 0 contratos pendientes, a todo el mundo sin contrato o sin copia firmada y la nómina vacía.
- **Ahora:** La cifra que falta sale con un guion y un aviso para reintentar, lo ya leído se queda, y sin los precios no se inventa ningún importe.
- **Archivos:** `src/services/hhrr.service.ts`, `src/services/hhrr/hrLogic.ts`, `src/services/hhrr/hhrr.types.ts`, `src/hooks/useHHRR.ts`, `src/pages/HHRR.tsx`, `src/repositories/contract.repository.ts`, `src/components/views/hhrr/EmployeeDrawer.tsx`, `src/components/views/hhrr/ContractsTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/services/__tests__/hhrr.partial.test.ts` «contracts: nobody is "without contract"; the whole load fails», «documents: what is missing in each file is not known», «alerts (%s): the count is not 0», «pay of the week: without the prices no amount is made up»; `src/pages/HHRR.test.tsx` «only a part could not be read: that figure is «—», the rest stays, and it can be read again»; `src/hooks/useHHRR.test.ts` «a reload that only reads a part keeps the last figure read of the rest»; `src/repositories/contract.repository.test.ts` «%s throws when it cannot read»; `src/components/views/hhrr/EmployeeDrawer.test.tsx` «documents and leave that cannot be read can be asked for again», «company documents not read: does not say "nothing missing", "no signed copy" or "no visa"»; `src/components/views/hhrr/ContractsTab.test.tsx` «company documents not read: does not say the signed copy is missing»
- **Al unir:** Usa el aviso CouldNotLoad de LoadState.tsx, archivo que creó `849038ff` ([CHA-04](11-chat-y-avisos.md#cha-04), [CHA-05](11-chat-y-avisos.md#cha-05), [CHA-16](11-chat-y-avisos.md#cha-16)): tiene que estar antes.
- **Cambios:** `a12c90f6`, `190f623b`

### PER-25

- **Fallaba:** En la segunda temporada, los avisos de recursos humanos se llenaban de contratos y visados de gente que ya no trabaja aquí o de visados ya renovados, y tapaban los de verdad.
- **Ahora:** Solo avisan de quien sigue en la empresa y del documento que vale, y el panel de administración usa el mismo criterio.
- **Archivos:** `src/services/hhrr.service.ts`, `src/services/hhrr/hrLogic.ts`, `src/services/admin.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/__tests__/hhrr.alerts.test.ts` «nothing about someone who left, nor about a visa already renewed», «an agreement of an earlier contract says nothing; the one of the contract in force does», «a visa uploaded later without a date counts; an older one without a date does not», ««Other» documents are different papers: one does not silence another»
- **Al unir:** Los avisos llevan ahora los datos y la frase la escribe la pantalla (alertText.ts, `ce55b372`, [PER-54](02-personas-y-contratos.md#per-54)): coger la última versión de hrLogic.ts.
- **Cambios:** `190f623b`

### PER-26

- **Fallaba:** La ficha de un puesto de runner enseñaba una ruta inventada y unos viajes que siempre eran cero.
- **Ahora:** Solo salen datos de verdad: las horas de hoy, la fila en la que está y su equipo.
- **Archivos:** `src/components/common/picker-profile/RunnerPanel.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/picker-profile/staffPanels.test.tsx` «shows the row, not a made-up block and bin station, nor trips that are never counted»
- **Cambios:** `fca17acf`

### PER-27

- **Fallaba:** La ficha de quien lleva un equipo contaba como activa a gente que no había fichado y calculaba con el precio general quién no llegaba al mínimo.
- **Ahora:** Cuenta a quien está fichado en ese momento, y quién necesita complemento sale de la paga de verdad.
- **Archivos:** `src/components/common/picker-profile/TeamLeaderPanel.tsx`, `src/components/PickerDrawer/PickerDrawer.tsx`, `src/components/PickerDrawer/usePickerDrawerData.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/picker-profile/staffPanels.test.tsx` «counts who is here, and averages over who worked today», «who needed a top-up comes from the pay of today, not from the general price»
- **Cambios:** `fca17acf`

### PER-28

- **Fallaba:** Con dos turnos en un mismo día, la cuenta de días seguidos sin descanso volvía a empezar y el aviso de cansancio no salía.
- **Ahora:** Cada día cuenta una sola vez, tenga los turnos que tenga.
- **Archivos:** `src/services/picker-history.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/__tests__/picker-history.prices.test.ts` «two shifts on the same day do not restart the count of days without rest»
- **Cambios:** `fca17acf`

### PER-29

- **Fallaba:** Dos personas podían tener códigos que solo cambiaban en mayúsculas o espacios, y al escribirlo a mano la cubeta podía ir a la otra.
- **Ahora:** Un código así se rechaza, también sin señal o si las dos altas se hacen a la vez, y las parejas que ya existían se quedan como están y se pueden editar.
- **Archivos:** `src/stores/slices/crewSlice.ts`
- **Base de datos:** `20261224080000_badges_ignore_case.sql`: Tabla pickers: índice idx_pickers_code_nocase, función refuse_badge_twin y disparador trg_refuse_badge_twin, que rechazan un picker_id que solo cambia en mayúsculas o espacios respecto al de otra persona; `20261224124000_badge_twin_race.sql`: Versión que queda de refuse_badge_twin: dos altas a la vez se miran de una en una, y la segunda ve el código de la primera.
- **La vigila:** `supabase/tests/security/99_badges_ignore_case.sql` «cannot add a person whose ID differs from another only in capitals», «cannot add one that differs only in spaces, also against other orchards», «cannot change an ID into the twin of another», «edits a person who already had a twin», «whoever adds a person holds the IDs until it is saved: the twin added meanwhile waits and sees it»; `src/stores/slices/crewSlice.real.test.ts` «addPicker refuses an ID that differs from another only in capitals or spaces, also offline»
- **Al unir:** Usa matchCode de src/services/scanLookup.ts, la misma comparación que el escáner (cambio `9a16f941`, [CUB-05](05-escaner-y-cubetas.md#cub-05), [CUB-06](05-escaner-y-cubetas.md#cub-06), [CUB-07](05-escaner-y-cubetas.md#cub-07)…): tiene que estar antes.
- **Cambios:** `2b1de8d2`, `a4f81658`

### PER-30

- **Fallaba:** Al crear un contrato se proponía y se exigía el último mínimo legal de la lista aunque empezara antes, y apuntar por adelantado el del año siguiente lo habría hecho valer desde ese momento.
- **Ahora:** Se usa el mínimo legal del día en que empieza el contrato, y el del año siguiente se puede apuntar antes sin que cuente hasta el 1 de abril.
- **Archivos:** `src/components/views/hhrr/ContractsTab.tsx`, `src/services/hhrr.service.ts`, `src/services/harvestMetrics/pay.ts`, `supabase/functions/_shared/pay-rules.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/harvestMetrics/pay.min-wage-dates.test.ts` ««today's minimum» changes on 1 April in New Zealand, not when the row is added»; `src/components/views/hhrr/ContractsTab.rate.test.tsx` «new contract: the proposed rate is the legal minimum of its start date; a typed one stays»; `src/services/__tests__/hhrr.service.test.ts` «checks the rate against the legal minimum of the day the contract starts»
- **Al unir:** PAY_RULES.minWageFloor ya no es un número fijo, se calcula con la fecha. El mínimo de cada año se añade a NZ_MIN_WAGE_HISTORY en pay.ts y en pay-rules.ts a la vez.
- **Cambios:** `98d42a66`

### PER-31

- **Fallaba:** Al cambiar un contrato con una tarifa imposible guardada de antes salía un texto técnico, y al corregirla decía que los días ya trabajados conservaban la mala.
- **Ahora:** Se dice que hay que corregir la tarifa y cuál es el máximo, y ya no se dice que la mala se conserve.
- **Archivos:** `src/components/views/hhrr/ContractsTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/hhrr/ContractsTab.rate.test.tsx` «a contract with an impossible rate says to correct it, not the database text», «correcting an impossible rate from before the cap does not say that the days worked keep it»
- **Al unir:** El tope está en la migración `20261224090000` ([NOM-41](03-nomina-y-precios.md#nom-41)), el historial de tarifas en `20261224091000` ([NOM-07](03-nomina-y-precios.md#nom-07), [PER-34](02-personas-y-contratos.md#per-34)), y `20261224092000` ([NOM-07](03-nomina-y-precios.md#nom-07)) hace que una tarifa imposible no quede en el historial: van las tres y en orden, en «Nómina, precios y exportaciones». El aviso al bajar una tarifa sale ahora de lo que quedó guardado (cambio posterior `87926e7f`).
- **Cambios:** `158550ea`, `87926e7f`

### PER-32

- **Fallaba:** Un doble toque en «Finalizar» podía terminar el contrato de una persona.
- **Ahora:** Pregunta con el nombre de la persona y «Cancelar» queda justo donde se tocó.
- **Archivos:** `src/components/views/hhrr/ContractsTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/hhrr/ContractsTab.test.tsx` «ending a contract: Cancel takes the whole place of «Terminate», so a double tap ends nothing»
- **Cambios:** `90de3a39`

### PER-33

- **Fallaba:** Al finalizar un contrato hecho por error parecía que se deshacía, pero los días ya trabajados se siguen pagando a su tarifa.
- **Ahora:** La pregunta lo dice y explica cómo sustituirlo: crear el bueno con la misma fecha de inicio.
- **Archivos:** `src/components/views/hhrr/ContractsTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/hhrr/ContractsTab.test.tsx` «ending a contract: Cancel takes the whole place of «Terminate», so a double tap ends nothing»; `src/services/harvestMetrics/pay.min-wage-dates.test.ts` «a contract made by mistake pays its days until the right one, with the same start, replaces it»
- **Al unir:** El texto está en hr.contracts.terminate_hint, en el hr.ts de cada idioma. La nómina ya pagaba así: solo cambia lo que dice la pantalla.
- **Cambios:** `87926e7f`

### PER-34

- **Fallaba:** Al bajar la tarifa de un contrato, la pantalla decía siempre que los días ya trabajados conservaban la más alta, también cuando no era así, por ejemplo en un contrato hecho ese mismo día.
- **Ahora:** Solo lo dice cuando la nómina lo va a pagar así, según lo que ha quedado guardado.
- **Archivos:** `src/components/views/hhrr/ContractsTab.tsx`, `src/repositories/contract.repository.ts`, `src/services/hhrr.service.ts`
- **Base de datos:** `20261224091000_keep_past_pay_rates.sql`: Hace falta y es de otro arreglo (`b0bf1ecd`, [NOM-06](03-nomina-y-precios.md#nom-06), [NOM-07](03-nomina-y-precios.md#nom-07), [NOM-10](03-nomina-y-precios.md#nom-10)…, en «Nómina, precios y exportaciones»): columna contracts.hourly_rate_history, con las tarifas anteriores y hasta qué día valió cada una. Se lee al guardar un contrato: sin ella, guardar daría error.
- **La vigila:** `src/components/views/hhrr/ContractsTab.rate.test.tsx` «lowering the rate %s keeps nothing, and does not say so», «a lower rate says that the days already worked keep theirs», «and so does a contract whose last day has passed»; `src/repositories/contract.repository.test.ts` «with the copy up to date it is saved, and the new version comes back for the next change»
- **Al unir:** changeContract (hhrr.service.ts) y updateOne y terminate (contract.repository.ts) devuelven ahora el contrato guardado, no solo su versión: quien los use tiene que esperar eso. El mensaje llegó con `b0bf1ecd` ([NOM-06](03-nomina-y-precios.md#nom-06), [NOM-07](03-nomina-y-precios.md#nom-07), [NOM-10](03-nomina-y-precios.md#nom-10)…): en la versión antigua este fallo no existe.
- **Cambios:** `87926e7f`

### PER-35

- **Fallaba:** En los contratos, en los documentos de RR. HH. y al añadir a una persona, el motivo de un rechazo salía en inglés y con palabras del servidor, y un documento demasiado grande se rechazaba en español con la app en inglés.
- **Ahora:** Dice el motivo en el idioma de la app, con la cantidad si la tarifa no llega al mínimo, o una frase sencilla si no se conoce.
- **Archivos:** `src/components/views/hhrr/ContractsTab.tsx`, `src/components/views/hhrr/DocumentsTab.tsx`, `src/repositories/hr-documents.repository.ts`, `src/components/modals/AddPickerModal.tsx`, `src/stores/slices/crewSlice.ts`, `src/utils/badgeTakenError.ts`, `src/i18n/serverErrorText.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/hhrr/ContractsTab.rate.test.tsx` «a rate below the legal minimum: says so in the language of the app, with the amount»; `src/components/views/hhrr/DocumentsTab.test.tsx` «too big, in %s», «refused by the server: why, without its codes»; `src/components/modals/AddPickerModal.toast.test.tsx` «shows why the picker is not saved, not the text of the database», «an ID taken in another orchard: another person has it»
- **Al unir:** serverErrorText.ts (de `122b411d`, [HOR-57](01-fichajes-y-horas.md#hor-57), [PER-01](02-personas-y-contratos.md#per-01), [TXT-07](14-textos-e-idiomas.md#txt-07)…) reconoce las frases del servidor: si cambia una, cambia también aquí. El mínimo no está ahí: lo reconoce ContractsTab.tsx por «minimum wage ($», que escribe hhrr.service.ts. El tope de 10 MB es HR_DOCUMENT_MAX_BYTES, de hr-documents.repository.ts, y la pantalla lo mira antes de subir el archivo. badgeTakenError.ts es de `6a7000c6`, [PRI-02](16-privacidad.md#pri-02).
- **Cambios:** `df3573c3`

### PER-36

- **Fallaba:** Recursos humanos no tenía dónde cambiar a alguien de equipo, aunque la app mandaba a pedirlo allí.
- **Ahora:** La ficha de la persona tiene un selector con los equipos de su huerto, y si el cambio no se guarda lo dice.
- **Archivos:** `src/components/views/hhrr/EmployeeDrawer.tsx`, `src/components/views/hhrr/EmployeesTab.tsx`, `src/services/hhrr.service.ts`, `src/repositories/user.repository.ts`, `src/pages/HHRR.tsx`
- **Base de datos:** `20261224101000_team_change_leaves_old_row.sql`: Función leave_old_team_row y disparador trg_leave_old_team_row en pickers: al cambiar de equipo, la persona sale de la fila activa del equipo anterior (row_assignments.assigned_pickers) y se queda sin fila hasta que el nuevo le dé una.
- **La vigila:** `src/components/views/hhrr/EmployeeDrawer.test.tsx` «offers the active leaders of the orchard of the person and «no team», and saves the choice», «says inside the file that it was not saved, and goes back to the team they are in»; `supabase/tests/security/99_people_move_and_unlink.sql` «HR moves a picker to another team», «the person leaves the active row of the old team; the rest stay», «finished rows keep who worked there»
- **Al unir:** La ficha se reescribió después (`46aa4b25` y `3a4855be`, [PER-37](02-personas-y-contratos.md#per-37), [PER-38](02-personas-y-contratos.md#per-38)) para corregir también el nombre y el código de la pegatina: coger la última versión de EmployeeDrawer.tsx.
- **Cambios:** `2204050c`, `190f623b`, `436a0ed5`, `46aa4b25`

### PER-37

- **Fallaba:** Un nombre o un código de pegatina mal escrito al dar de alta a alguien no se podía corregir en la app, y así salía en el archivo de nómina.
- **Ahora:** Recursos humanos y administración los corrigen en la ficha de la persona, también si ya se fue, y el cambio llega a su cuenta y al móvil de runner.
- **Archivos:** `src/components/views/hhrr/EmployeeDrawer.tsx`, `src/components/views/hhrr/EmployeesTab.tsx`, `src/pages/HHRR.tsx`, `src/services/hhrr.service.ts`, `src/repositories/user.repository.ts`, `src/repositories/store-sync.repository.ts`, `src/stores/storeSync.ts`
- **Base de datos:** `20261224123000_released_badges.sql`: Función sync_account_name_from_person y disparador trg_sync_account_name_from_person en pickers: el nombre que corrige recursos humanos o administración pasa también a la cuenta (users), para que el malo no vuelva.
- **La vigila:** `src/components/views/hhrr/EmployeeDrawer.test.tsx` «corrects the name and the ID, and says it was saved; nothing to save, no button to press», «somebody else corrects the name with the file open: saving the ID does not bring the old one back»; `src/pages/HHRR.test.tsx` «a corrected name or ID is saved and the list read again; an ID somebody just took is said»; `src/stores/storeSync.presence.test.ts` «so does a name or an ID that HR corrected»; `supabase/tests/security/99_released_badges.sql` «a name corrected by HR reaches the account», «and the wrong name does not come back with the next change of the account»
- **Al unir:** Un código que ya tiene otra persona lo rechaza la base, también si solo cambia en mayúsculas o espacios (`20261224080000`, [PER-29](02-personas-y-contratos.md#per-29) y `20261224124000`, [PER-29](02-personas-y-contratos.md#per-29)).
- **Cambios:** `46aa4b25`, `3a4855be`

### PER-38

- **Fallaba:** El ID de la pegatina de quien se había ido seguía siendo suyo para siempre, y no se podía dar a otra persona.
- **Ahora:** Ese ID se cambia en su ficha de RR. HH., que explica cómo, y queda libre para otra persona.
- **Archivos:** `src/components/views/hhrr/EmployeeDrawer.tsx`, `src/components/views/hhrr/EmployeesTab.tsx`, `src/pages/HHRR.tsx`, `src/services/hhrr.service.ts`, `src/repositories/user.repository.ts`
- **Base de datos:** `20261224123000_released_badges.sql`: Tabla nueva picker_released_codes, función keep_released_code y disparador trg_keep_released_code en pickers: al cambiar un ID queda apuntado de quién era y hasta cuándo. Lo lee record-bucket para que las cubetas atrasadas de quien se fue sigan siendo suyas.
- **La vigila:** `src/components/views/hhrr/EmployeeDrawer.test.tsx` «the file of somebody who left says how to give their ID to somebody else»; `src/pages/HHRR.test.tsx` «a corrected name or ID is saved and the list read again; an ID somebody just took is said»; `supabase/tests/security/99_released_badges.sql` «whoever records buckets can read who had an ID and until when»; `supabase/functions/tests/record_bucket_test.ts` «an ID given to somebody else: each bucket goes to who had it when it was scanned»
- **Al unir:** Son los mismos campos de la ficha que corrigen un nombre o un ID mal escrito, que tienen su propia fila: van juntos, con la versión de `3a4855be`. Tiene que ir también la función record-bucket (fila de los códigos que cambian de persona, `46aa4b25`): sin ella, las cubetas atrasadas de quien se fue se apuntarían a quien recibe el ID. Coger su última versión, no la de `46aa4b25`: `b3a80ea9` ([CUB-13](05-escaner-y-cubetas.md#cub-13), [CUB-21](05-escaner-y-cubetas.md#cub-21), [CUB-22](05-escaner-y-cubetas.md#cub-22)…) cambió el mismo archivo por otro lado, para el móvil compartido. La ficha usa matchCode, de src/services/scanLookup.ts (`9a16f941`, [CUB-05](05-escaner-y-cubetas.md#cub-05), [CUB-06](05-escaner-y-cubetas.md#cub-06), [CUB-07](05-escaner-y-cubetas.md#cub-07)…).
- **Cambios:** `46aa4b25`, `3a4855be`

### PER-39

- **Fallaba:** Con una lista antigua abierta, una cuenta de manager podía dejar sin huerto y archivada a una persona que ya trabajaba en otro huerto.
- **Ahora:** No cambia nada, la pantalla dice que esa persona trabaja ahora en otro huerto, y el botón ya no sale para la gente de otros huertos.
- **Archivos:** `src/services/user.service.ts`, `src/repositories/user-service.repository.ts`, `src/services/harvestMetrics/roster.ts`, `src/components/views/manager/TeamsView.tsx`, `src/components/views/manager/teams/RunnersSection.tsx`, `src/hooks/useManagerActions.ts`, `src/services/sync-processors/unlink.processor.ts`, `src/services/sync.schemas.ts`
- **Base de datos:** `20261224100000_manager_unlinks_own_orchard_only.sql`: Funciones guard_user_changes (users) y guard_picker_team_changes (pickers): una cuenta de manager solo saca de un huerto, archiva o marca como borrada a gente de su propio huerto.
- **La vigila:** `src/services/__tests__/user.unlink.test.ts` «leaves alone a person who now works in another orchard, and says so», «does not touch them if they move between the check and the change», «an unlink queued without signal does nothing to someone who moved meanwhile, and is not retried»; `src/components/views/manager/TeamsView.test.tsx` «offers no unlink for a leader who works in another orchard», «says it when the person now works in another orchard»; `src/components/views/manager/teams/RunnersSection.test.tsx` «offers no unlink for a runner who works in another orchard»; `supabase/tests/security/99_people_move_and_unlink.sql` «cannot unlink a ${r} who works in another orchard», «cannot archive someone of another orchard», «cannot take the file of someone of another orchard out of it», «cannot unlink a ' || r || ' who works in another orchard», «cannot mark someone of another orchard as deleted», «archives a runner of own orchard», «can still link field staff to own orchard»
- **Al unir:** El huerto viaja ahora en el envío guardado en el móvil (UNLINK con orchardId): pantalla, cola y migración van juntas. personElsewhereError.ts es un archivo nuevo. La migración trae la versión que queda de guard_user_changes: si la otra versión también la cambia, hay que juntar todas las reglas en una migración nueva.
- **Cambios:** `54fff23b`, `436a0ed5`

### PER-40

- **Fallaba:** La ventana de vincular personal se cerraba sin enseñar si alguien no se había podido vincular.
- **Ahora:** El resultado se ve siempre: si alguien falla, la ventana sigue abierta con esas personas marcadas, y si ya se había cerrado lo dice la pantalla de equipos con sus nombres.
- **Archivos:** `src/components/modals/TeamLeaderSelectionModal.tsx`, `src/components/views/manager/TeamsView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/modals/TeamLeaderSelectionModal.integration.test.tsx` «someone could not be linked: stays open, says it and keeps them selected», «closing after linking only some refreshes the teams», «closed while still linking: the teams screen says who could not be linked»; `src/components/views/manager/TeamsView.test.tsx` «tells how the linking went after the window closes (its message was lost with it)», «somebody could not be linked: it is a warning, not a green «done»»
- **Al unir:** La ventana le dice a la pantalla de equipos cómo ha ido (onAdd recibe el mensaje y si es un aviso): los dos archivos van juntos.
- **Cambios:** `54fff23b`, `4db84a22`, `a0c35e21`

### PER-41

- **Fallaba:** Un doble toque en desvincular sacaba a alguien del huerto sin preguntar.
- **Ahora:** Siempre se abre una ventana con el nombre de la persona antes de hacerlo.
- **Archivos:** `src/components/modals/TeamLeaderSelectionModal.tsx`, `src/components/modals/staff-selection/StaffRow.tsx`, `src/components/views/manager/TeamLeaderCard.tsx`, `src/components/views/manager/teams/RunnersSection.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/TeamLeaderCard.test.tsx` «a double tap on unlink never does it on its own: it asks, with the name»; `src/components/views/manager/teams/RunnersSection.test.tsx` «a double tap on unlink never does it on its own: it asks, with the name»; `src/components/modals/TeamLeaderSelectionModal.integration.test.tsx` «a double tap on unlink never does it on its own: it asks, with the name»
- **Cambios:** `44ce4d6e`

### PER-42

- **Fallaba:** En móviles pequeños, la ventana de vincular personal dejaba el botón «Borrar», que quita la selección, fuera de la pantalla y casi no se veía la lista.
- **Ahora:** Los botones pasan a otra línea y la lista conserva una altura mínima.
- **Archivos:** `src/components/modals/TeamLeaderSelectionModal.tsx`
- **Base de datos:** no cambia
- **La vigila:** sin prueba propia. Es colocación en pantallas pequeñas: se midió en un navegador con cuatro tamaños y no quedó prueba automática.
- **Al unir:** Al resolver el archivo, conservar flex-wrap en la fila de filtros y min-h-48 en la lista.
- **Cambios:** `2ac99e80`

### PER-43

- **Fallaba:** En recursos humanos no se podía distinguir a dos personas con el mismo nombre.
- **Ahora:** Junto al nombre sale el código de la pegatina, o el correo si es una cuenta de oficina, y se puede buscar por el código. En la agenda, la vista de mes enseña solo el nombre: el código sale en la de semana.
- **Archivos:** `src/components/views/hhrr/PersonRef.tsx`, `src/services/hhrr/hrLogic.ts`, `src/components/views/hhrr/ContractsTab.tsx`, `src/components/views/hhrr/EmployeesTab.tsx`, `src/components/views/hhrr/EmployeeDrawer.tsx`, `src/components/views/hhrr/CalendarTab.tsx`, `src/components/views/hhrr/agenda/NewLeaveModal.tsx`, `src/components/views/hhrr/PayrollTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/hhrr/sameName.test.tsx` «new leave: the list, the search and the chosen person show the code», «contracts: cards, search and messages», «employees: rows, search and the file, with the orchard», «payroll of the week and seasonal planning»; `src/services/__tests__/hhrr.alerts.test.ts` «two people with the same name: the alert carries the sticker code»
- **Al unir:** PersonRef.tsx es un archivo nuevo; lo que enseña lo decide personRef en hrLogic.ts.
- **Cambios:** `2204050c`, `190f623b`

### PER-44

- **Fallaba:** Si dos personas de recursos humanos trabajaban a la vez, renovar un contrato o decidir un permiso desde una lista abierta hacía rato deshacía sin aviso lo que la otra acababa de hacer.
- **Ahora:** Solo se guarda si nadie lo cambió desde que se abrió, y si lo cambiaron se avisa y se enseña lo nuevo; repetir el mismo cambio porque se perdió la respuesta no cuenta como choque.
- **Archivos:** `src/repositories/contract.repository.ts`, `src/repositories/leave.repository.ts`, `src/services/hhrr.service.ts`, `src/services/leave.service.ts`, `src/utils/changedMeanwhileError.ts`, `src/components/views/hhrr/ContractsTab.tsx`, `src/components/views/hhrr/CalendarTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/repositories/contract.repository.test.ts` «is not renewed from the old copy», «nor terminated from it (%s)», «the same change sent again after a lost answer is already saved, not a clash»; `src/repositories/leave.repository.test.ts` «setStatus does not write over a decision taken meanwhile»; `src/components/views/hhrr/ContractsTab.test.tsx` «a contract changed by somebody else meanwhile: says so and reads the list again», «two changes in a row here are not taken for a change of somebody else»; `src/components/views/hhrr/CalendarTab.test.tsx` «somebody else decided it meanwhile: says so and reads the agenda again»
- **Al unir:** changedMeanwhileError.ts es un archivo nuevo que también usa la parte de flota. Cambiar o finalizar un contrato devuelve ahora su versión, su estado, sus fechas y su tarifa con el historial, y no solo la versión (cambio posterior `87926e7f`, [NOM-07](03-nomina-y-precios.md#nom-07), [PER-31](02-personas-y-contratos.md#per-31), [PER-34](02-personas-y-contratos.md#per-34)…).
- **Cambios:** `190f623b`, `2204050c`, `86497b85`

### PER-45

- **Fallaba:** Desde que la app avisa cuando dos personas cambian lo mismo, si se perdía la respuesta al guardar un contrato o decidir una ausencia, al repetir decía que otra persona lo había cambiado y que no se había guardado.
- **Ahora:** Reconoce que ya está guardado al cambiar un contrato y al decidir una ausencia. Al crear un contrato no: al repetir sale un error, aunque el primero se guardó, y hay que volver a cargar la lista para verlo.
- **Archivos:** `src/repositories/contract.repository.ts`, `src/repositories/leave.repository.ts`
- **Base de datos:** `20261224091000_keep_past_pay_rates.sql`: La necesita aunque la creó `b0bf1ecd` ([NOM-06](03-nomina-y-precios.md#nom-06), [NOM-07](03-nomina-y-precios.md#nom-07), [NOM-10](03-nomina-y-precios.md#nom-10)…): columna contracts.hourly_rate_history, que contract.repository.ts lee al guardar un contrato desde `87926e7f` ([NOM-07](03-nomina-y-precios.md#nom-07), [PER-34](02-personas-y-contratos.md#per-34)); sin ella, guardar un contrato daría error.
- **La vigila:** `src/repositories/contract.repository.test.ts` «the same change sent again after a lost answer is already saved, not a clash»; `src/repositories/leave.repository.test.ts` «setStatus: the same decision sent again after a lost answer is already saved, not a clash»
- **Al unir:** Va después de `190f623b` ([PER-24](02-personas-y-contratos.md#per-24), [PER-44](02-personas-y-contratos.md#per-44), [PER-46](02-personas-y-contratos.md#per-46)), que creó src/utils/changedMeanwhileError.ts y compara con lo que había en pantalla. En la versión antigua este fallo no existe.
- **Cambios:** `86497b85`

### PER-46

- **Fallaba:** Si se perdía la respuesta al guardar un permiso y se volvía a guardar, quedaba apuntado dos veces.
- **Ahora:** El segundo envío es el mismo permiso y, en RR. HH., si la persona ya tiene otro esos días se avisa antes de guardar. La ventana con la que lo pide el team leader no da ese aviso.
- **Archivos:** `src/repositories/leave.repository.ts`, `src/services/leave.service.ts`, `src/components/views/hhrr/agenda/NewLeaveModal.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/repositories/leave.repository.test.ts` «insert: the same request sent twice is one row, and the second answers with it»; `src/components/views/hhrr/CalendarTab.test.tsx` «the answer was lost: saving the same form again sends the same id; a corrected one, another», «warns, without blocking, when the person already has leave on those days»
- **Cambios:** `190f623b`, `2204050c`

### PER-47

- **Fallaba:** Quien volvía otra temporada con el contrato ya acabado salía como si tuviera uno en vigor.
- **Ahora:** Sale como pendiente, con el contrato por hacer y la opción de renovarlo.
- **Archivos:** `src/services/hhrr/hrLogic.ts`, `src/components/views/hhrr/ContractsTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/services/__tests__/hhrr.alerts.test.ts` «a returning person whose contract ended is pending, with the contract missing»; `src/components/views/hhrr/ContractsTab.test.tsx` «a contract that already ended still offers to renew it»
- **Cambios:** `190f623b`, `2204050c`

### PER-48

- **Fallaba:** Los días que quedaban de un contrato o un visado se contaban con otra hora: uno que acababa hoy desaparecía por la tarde, y uno caducado ayer decía que faltaban 0 días hasta la una.
- **Ahora:** Se cuentan en días de Nueva Zelanda y el último día cuenta entero.
- **Archivos:** `src/services/hhrr/hrLogic.ts`, `src/services/hhrr.service.ts`, `src/utils/nzst.ts`, `src/components/views/hhrr/DocumentsTab.tsx`, `src/components/views/hhrr/SeasonalPlanningTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/services/__tests__/hhrr.alerts.test.ts` «at %s, ending on %s: %s»; `src/components/views/hhrr/DocumentsTab.test.tsx` «a document that expired yesterday is expired since the morning (it said «Expires in 0d» until 13:00)»; `src/components/views/hhrr/SeasonalPlanningTab.test.tsx` «a contract or visa ending today is still in the 30-day list in the afternoon, with 0 days»
- **Al unir:** Los avisos llevan ahora los datos y la frase la escribe la pantalla (alertText.ts, `ce55b372`, [PER-54](02-personas-y-contratos.md#per-54)): coger la última versión de hrLogic.ts.
- **Cambios:** `190f623b`, `2204050c`

### PER-49

- **Fallaba:** Con poca señal, al abrir un documento el navegador bloqueaba la pestaña y no pasaba nada.
- **Ahora:** La pestaña se abre al tocar y se llena cuando llega el documento, y si el navegador la bloquea se dice.
- **Archivos:** `src/utils/openWhenReady.ts`, `src/components/views/hhrr/DocumentsTab.tsx`, `src/components/views/hhrr/ContractsTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/hhrr/DocumentsTab.test.tsx` «the tab opens on the touch and gets the address when the link arrives», «blocked by the browser: it says so»; `src/components/views/hhrr/ContractsTab.test.tsx` «"View PDF": says it when the browser blocks the tab, and closes it when there is no link»
- **Al unir:** openWhenReady.ts es un archivo nuevo que también usa el chat para abrir los PDF.
- **Cambios:** `2204050c`, `190f623b`

### PER-50

- **Fallaba:** En recursos humanos, con la lista bajada, el aviso de que un cambio no se había guardado salía fuera de la pantalla.
- **Ahora:** El aviso se ve siempre, por mucho que se haya bajado.
- **Archivos:** `src/pages/HHRR.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/pages/HHRR.test.tsx` «the tab does not keep the transform of its animation: a fixed notice stays on the screen»
- **Cambios:** `5fd18bdd`

### PER-51

- **Fallaba:** Al importar personas desde un archivo que no valía, no salía ningún mensaje.
- **Ahora:** Dice que tiene que ser un archivo CSV o que no se puede leer.
- **Archivos:** `src/components/modals/ImportCSVModal.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/modals/ImportCSVModal.integration.test.tsx` «says on the screen that the file is not a CSV»
- **Cambios:** `4db84a22`

### PER-52

- **Fallaba:** La ventana «Importar recolectores» estaba en inglés, explicaba los fallos con el texto de la base de datos y numeraba las líneas de otra forma que el archivo.
- **Ahora:** Sale en el idioma de la app, con el número de línea del archivo, el motivo en palabras y, si un ID está dos veces, quién lo tiene ya.
- **Archivos:** `src/components/modals/ImportCSVModal.tsx`, `src/components/modals/import-csv/ImportSteps.tsx`, `src/components/modals/import-csv/importCsvLogic.ts`, `src/services/picker.service.ts`, `src/utils/csvParser.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/modals/import-csv/import.language.test.tsx` «%s: nothing stays in English in any step», «each line is the one of the file, where the first is the header», «an ID twice in the file: says who has it, not the number of another line», «says why each person did not get in, without the words of the database»
- **Al unir:** Hoy ningún botón abre esta ventana: «Importar CSV», en Equipos, no sale (canImportPickers de TeamsToolbar.tsx), igual que en main. csvParser.ts da la clave de cada motivo y la ventana escribe la frase. Su prueba y la del alta de la empresa usan src/test/visibleTexts.ts, que es nuevo.
- **Cambios:** `1ff2bd8c`

### PER-53

- **Fallaba:** Dos de los botones de desvincular solo se veían al pasar el ratón, así que en un móvil no aparecían.
- **Ahora:** Ya no hace falta pasar el ratón. El de los runners sale solo en la gente de ese huerto, a propósito. El de dentro de la tarjeta de un equipo es solo para quien no es picker, y como esa lista solo trae pickers, hoy no llega a salir.
- **Archivos:** `src/components/views/manager/TeamLeaderCard.tsx`, `src/components/views/manager/teams/RunnersSection.tsx`
- **Base de datos:** no cambia
- **La vigila:** sin prueba propia. Es cómo se pinta el botón en una pantalla táctil; ninguna prueba automática lo mira.
- **Cambios:** `44ce4d6e`

### PER-54

- **Fallaba:** Las «Alertas de cumplimiento» de RR. HH. sobre contratos, visados y otros documentos salían siempre en inglés.
- **Ahora:** Dicen qué termina y cuándo, en el idioma de quien las lee.
- **Archivos:** `src/components/views/hhrr/EmployeesTab.tsx`, `src/components/views/hhrr/alertText.ts`, `src/services/hhrr.service.ts`, `src/services/hhrr/hhrr.types.ts`, `src/services/hhrr/hrLogic.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/hhrr/alertText.test.tsx` «HR alerts say what ends and when, in the language of who reads them»
- **Al unir:** Los avisos llevan «about» en vez de «message»: el servicio da los datos y la pantalla escribe la frase (alertText.ts, nuevo). hrLogic.ts lo cambian también otras filas: quedarse con la última versión.
- **Cambios:** `ce55b372`

### PER-55

- **Fallaba:** Al añadir a una persona, los protocolos de seguridad llevaban en todos los huertos el nombre del huerto de la demo.
- **Ahora:** Llevan el nombre del huerto en el que se la añade.
- **Archivos:** `src/components/modals/AddPickerModal.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/modals/AddPickerModal.test.tsx` «the safety protocols are those of this orchard»
- **Cambios:** `e45565e5`

### PER-56

- **Fallaba:** En los documentos de RR. HH., el contrato firmado tenía siempre el título en inglés.
- **Ahora:** Sale como «Contrato de trabajo» con el nombre de la persona, en el idioma de la app, y se encuentra buscando así.
- **Archivos:** `src/components/views/hhrr/docTypeLabel.ts`, `src/components/views/hhrr/DocumentsTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/hhrr/DocumentsTab.test.tsx` «the signed contract has its title in the language of the app, and is found by it»
- **Al unir:** El título se sigue guardando en inglés («Employment agreement») y lo traduce docTitle (docTypeLabel.ts) al enseñarlo.
- **Cambios:** `f3402f07`
