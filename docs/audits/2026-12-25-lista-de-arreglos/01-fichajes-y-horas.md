# Fichajes y horas

66 arreglos. Volver a la [lista general](../2026-12-25-lista-de-arreglos.md) o al [índice por archivo](por-archivo.md).

### HOR-01

- **Fallaba:** Las entradas y salidas que apuntaban otras personas mientras el móvil estaba bloqueado no se veían al desbloquearlo.
- **Ahora:** Al desbloquearlo se leen también los fichajes cambiados en ese rato.
- **Archivos:** `src/repositories/store-sync.repository.ts`, `src/stores/storeSync.ts`, `src/stores/storeSyncLogic.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/integration/field-no-signal.integration.test.tsx` «shows people who were clocked in meanwhile»
- **Cambios:** `399ad252`

### HOR-02

- **Fallaba:** Con mala cobertura, una conexión que no contestaba paraba todos los envíos y el fichaje no quedaba guardado.
- **Ahora:** Si el servidor no contesta en 10 segundos, el fichaje queda guardado en el móvil y se envía después, y las demás peticiones de datos se cortan a los 30 segundos y se reintentan.
- **Archivos:** `src/services/fetchTimeout.ts`, `src/services/supabase.ts`, `src/services/gateway.service.ts`, `src/repositories/edge-functions.repository.ts`, `src/services/rollCall.service.ts`, `src/services/attendance.service.ts`, `src/services/sync-processors/attendance.processor.ts`, `src/services/sync-queue/categorizeError.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/fetchTimeout.test.ts` «cuts a data request that never answers, as a network error (retried later)»; `src/integration/queue-order-owner.integration.test.tsx` «connection fails with the phone "online": the clock-in stays saved on the phone», «leaves the clock-in saved on the phone within seconds, with the same shift id»; `src/services/rollCall.offline.test.ts` «online but the server is down or does not answer (%s): kept in the queue»
- **Al unir:** src/services/supabase.ts usa el fetch de src/services/fetchTimeout.ts: van juntos. Las llamadas largas llevan su propio plazo de 45 o 60 segundos (timeoutMs en payroll.repository.ts, payroll.service.ts, compliance.service.ts, fraud-detection.service.ts y la corrección en bloque de attendance.service.ts): sin él se cortarían a los 15, porque desde este arreglo el plazo se cumple de verdad. `f064b355` ([ENV-34](04-sin-senal-y-envios.md#env-34)) amplía después el plazo a las subidas de archivos en fetchTimeout.ts: quedarse con la última versión.
- **Cambios:** `399ad252`

### HOR-03

- **Fallaba:** La aprobación de una hoja de horas no estaba bien protegida: podía hacerla alguien que no revisa horas, y la firma podía no ser la suya.
- **Ahora:** Solo aprueban o rechazan las cuentas de nómina, de administración y de manager de ese huerto, nadie revisa sus propias horas salvo administración, y la firma y la hora las pone siempre el servidor.
- **Archivos:** ninguno de la app
- **Base de datos:** `20261224010000_attendance_signatures.sql`: Tabla daily_attendance: función guard_attendance_review y disparador trg_attendance_review_guard, que deciden quién aprueba, rechaza o quita una revisión y ponen la firma y la hora desde el servidor; recorded_by ya no cambia y la firma de una corrección no se borra; `20261224033000_attendance_review_guard_fixes.sql`: Versión que queda de guard_attendance_review: una cuenta de manager sin huerto no revisa horas, y el motivo de una corrección solo cambia si se firma de nuevo.
- **La vigila:** `supabase/tests/security/99_attendance_signatures.sql` «cannot approve a timesheet with a direct UPDATE», «cannot remove an approval», «cannot rewrite the reason of a correction signed by someone else», «a manager without orchard cannot approve with a direct UPDATE»
- **Al unir:** Las dos migraciones van juntas y en ese orden: la segunda sustituye la función de la primera.
- **Cambios:** `d5e64642`, `0fdfc550`

### HOR-04

- **Fallaba:** Una hoja aprobada seguía aprobada aunque después se cambiara la persona, el día o el huerto.
- **Ahora:** La aprobación solo vale para lo que se revisó: si cambian la persona, el día, el huerto, el estado o las horas, la hoja vuelve a pendiente.
- **Archivos:** ninguno de la app
- **Base de datos:** `20261224010000_attendance_signatures.sql`: Función clear_timesheet_approval_on_correction sobre daily_attendance: quita verified_by y verified_at si cambian picker_id, date, orchard_id, status, la entrada, la salida, el descanso, las horas o deleted_at.
- **La vigila:** `supabase/tests/security/99_attendance_signatures.sql` «moving an approved shift to another day clears the approval», «giving an approved shift to another person clears the approval», «hours changed and re-signed in the same UPDATE: pending»
- **Cambios:** `d5e64642`

### HOR-05

- **Fallaba:** Al vincular a alguien a un huerto, su fichaje de ese día nacía ya aprobado sin que nadie lo hubiera revisado.
- **Ahora:** Todo fichaje nuevo nace pendiente de revisar, venga de donde venga, y vincular a alguien ya no abre ningún turno.
- **Archivos:** `src/services/user.service.ts`, `src/repositories/user-service.repository.ts`
- **Base de datos:** `20261224010000_attendance_signatures.sql`: Función guard_attendance_review: un fichaje nuevo en daily_attendance entra siempre sin aprobación, rechazo ni corrección, y recorded_by es quien lo crea; `20261224033000_attendance_review_guard_fixes.sql`: Vuelve a definir guard_attendance_review con esa misma regla: es la versión que queda.
- **La vigila:** `supabase/tests/security/99_attendance_signatures.sql` «a new timesheet is born without approval, rejection or correction»; `src/services/__tests__/user.unlink.test.ts` «linking someone to an orchard does not clock them in»
- **Al unir:** El código que fichaba al vincular se quitó después (`92a6d8b7`): no hay que recuperarlo de la otra versión.
- **Cambios:** `d5e64642`, `0fdfc550`, `92a6d8b7`

### HOR-06

- **Fallaba:** Al vincular a alguien al huerto se le abría solo un turno que quizá no trabajó, y al día siguiente impedía cerrar la semana de pago.
- **Ahora:** Vincular no ficha a nadie: la entrada se pone en el pase de lista del huerto.
- **Archivos:** `src/services/user.service.ts`, `src/repositories/user-service.repository.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/__tests__/user.unlink.test.ts` «linking someone to an orchard does not clock them in»
- **Al unir:** Va junto con la pantalla del pase de lista de todo el huerto (`50496187`, [HOR-31](01-fichajes-y-horas.md#hor-31), [HOR-33](01-fichajes-y-horas.md#hor-33), [HOR-35](01-fichajes-y-horas.md#hor-35)…): sin ella no habría dónde fichar a quien lleva un equipo o trabaja de runner.
- **Cambios:** `92a6d8b7`

### HOR-07

- **Fallaba:** Se podía fichar, aprobar y pagar a alguien que ya estaba de baja.
- **Ahora:** No se puede fichar a quien ya se fue ni pasarle un turno de otra fecha, pero lo que trabajó antes de irse y llega tarde sí entra.
- **Archivos:** `supabase/functions/_shared/attendance-shifts.ts`, `supabase/functions/manage-attendance/index.ts`, `supabase/functions/_shared/attendance-access.ts`
- **Base de datos:** `20261224019000_no_checkin_after_leaving.sql`: Tabla daily_attendance: política restrictiva "No check-in after the person left", que solo deja dar de alta turnos empezados antes de la baja; `20261224031000_attendance_rotation.sql`: Hace falta: la función manage-attendance, en su última versión, lee la columna daily_attendance.check_out_provisional, y sin ella no se puede fichar; `20261224032000_left_people_shift_updates.sql`: Función guard_shift_after_leaving y disparador trg_guard_shift_after_leaving en daily_attendance: la misma regla al cambiar la persona, el día o la entrada de un turno; set_picker_archived_at pone la fecha de la baja desde la base.
- **La vigila:** `supabase/tests/security/99_archived_people_attendance.sql` «cannot check in a person who left», «checks in a person who came back», «cannot move an old shift to today after the person left», «an offline check-in from before the person left still goes in»; `supabase/functions/_shared/attendance-shifts.test.ts` «somebody who does not exist or had already left is not clocked in»; `supabase/functions/tests/attendance_rotation_test.ts` «people archived or deleted by HR: 409, except what they worked before»
- **Cambios:** `2b7d0280`, `5089fe98`, `afc93bc4`, `d2b524b2`

### HOR-08

- **Fallaba:** Si alguien olvidaba fichar la salida, corregir solo el descanso daba por buenas todas las horas hasta el día siguiente.
- **Ahora:** Un turno de más de 14 horas solo cuenta entero cuando alguien corrige o confirma la salida, y mientras tanto se pagan 14.
- **Archivos:** `supabase/functions/_shared/attendance-shifts.ts`, `supabase/functions/manage-attendance/index.ts`, `src/components/views/manager/timesheet-utils.ts`, `src/components/views/manager/TimesheetEditor.tsx`
- **Base de datos:** `20261224031000_attendance_rotation.sql`: Columna daily_attendance.corrected_at: solo cambia su comentario, que dice que anotar el descanso de un turno largo o abierto no la mueve. Para los turnos abiertos ya no es exacto: desde `67eb38f9` ([HOR-15](01-fichajes-y-horas.md#hor-15), [HOR-18](01-fichajes-y-horas.md#hor-18), [HOR-19](01-fichajes-y-horas.md#hor-19)…), corregir el descanso de un turno en marcha de 14 horas o menos sí la mueve. Manda reviewsHours, en attendance-shifts.ts.
- **La vigila:** `supabase/functions/_shared/attendance-shifts.test.ts` «reviewsHours: what counts as having checked the hours of a shift»; `supabase/functions/tests/attendance_rotation_test.ts` «a bulk edit of the lunch break does not confirm a forgotten check-out»; `src/components/views/manager/TimesheetEditor.test.tsx` «a check-out marked the next morning must be fixed before saving anything else»; `src/components/views/manager/timesheet-utils.test.ts` «a forgotten check-out marked the next morning cannot be confirmed by correcting something else»
- **Cambios:** `5089fe98`, `7d1a4261`, `5ae6ba05`, `30d366d5`

### HOR-09

- **Fallaba:** Pasar a alguien a un huerto que ya tenía el día cerrado cerraba su turno en el primero y no abría el segundo.
- **Ahora:** El cambio se hace entero o no se hace, y si se rechaza el turno del primer huerto sigue abierto.
- **Archivos:** `supabase/functions/_shared/attendance-shifts.ts`, `supabase/functions/manage-attendance/index.ts`, `src/types/database.types.ts`
- **Base de datos:** `20261224031000_attendance_rotation.sql`: Función check_in_from_other_orchard, solo para el servidor: cierra el turno de un huerto y abre el del otro a la vez, y si el día está cerrado no cambia nada; `20261224036000_shift_changed_without_retry_loop.sql`: Versión que queda de check_in_from_other_orchard: si el turno cambió mientras tanto contesta con un conflicto a la primera, en vez de reintentar sin fin.
- **La vigila:** `supabase/tests/security/99_attendance_rotation.sql` «moving closes A (to be reviewed) and opens B», «B closed for the day: refused», «and the shift at A is still open»; `supabase/functions/tests/attendance_rotation_test.ts` «check-in refused at B (day closed): the shift at A stays open»; `supabase/functions/_shared/attendance-shifts.test.ts` «with an open shift in another orchard, both change together», «looks again and checks in, instead of sending the phone away»
- **Al unir:** La función del servidor necesita antes las migraciones `20261224031000` y `20261224036000`; attendance-shifts.ts es un archivo nuevo que comparten varios de estos arreglos.
- **Cambios:** `5089fe98`, `ed42a09a`

### HOR-10

- **Fallaba:** Si la salida de verdad llegaba tarde desde el móvil, se perdía y quedaba la que había puesto la app al cambiar de huerto.
- **Ahora:** La salida de verdad sustituye a la automática, y una hora corregida a mano no se mueve.
- **Archivos:** `supabase/functions/_shared/attendance-shifts.ts`, `supabase/functions/manage-attendance/index.ts`, `src/types/database.types.ts`
- **Base de datos:** `20261224031000_attendance_rotation.sql`: Columna nueva daily_attendance.check_out_provisional (false por defecto): dice que la salida la puso la app y que la de verdad puede sustituirla.
- **La vigila:** `supabase/functions/tests/attendance_rotation_test.ts` «the real check-out of A arrives late: it replaces the automatic one», «a corrected check-out is final: the late one does not move it»; `supabase/functions/_shared/attendance-shifts.test.ts` «the real check-out removes the automatic note, never one written by a person»
- **Cambios:** `5089fe98`

### HOR-11

- **Fallaba:** Un fichaje hecho sin señal que llegaba después de otro del mismo día cortaba el turno abierto o se perdía.
- **Ahora:** Se guardan los dos, y el que llega tarde acaba donde empieza el siguiente hasta que llega su salida.
- **Archivos:** `supabase/functions/_shared/attendance-shifts.ts`, `supabase/functions/manage-attendance/index.ts`
- **Base de datos:** `20261224031000_attendance_rotation.sql`: Columna nueva daily_attendance.check_out_provisional: dice que la salida la puso la app y que la de verdad puede sustituirla.
- **La vigila:** `supabase/functions/tests/attendance_rotation_test.ts` «offline shift at B before the open one at A: both are kept», «same orchard, two phones: the earlier start is not lost and the check-out closes the open shift», «late check-in before a shift that is already closed: it does not stay open»; `supabase/functions/_shared/attendance-shifts.test.ts` «a check-in that arrives late ends where the next shift starts, until its real check-out comes», «if nothing goes on, a shift that came in late is still open for its phone; any other stays ended»
- **Cambios:** `5089fe98`, `64f2851d`

### HOR-12

- **Fallaba:** Dos toques seguidos, o dos móviles a la vez, al fichar una entrada daban un error técnico.
- **Ahora:** Cuentan como un solo turno y no sale ningún error.
- **Archivos:** `supabase/functions/_shared/attendance-shifts.ts`, `supabase/functions/manage-attendance/index.ts`
- **Base de datos:** `20261224031000_attendance_rotation.sql`: Hace falta: la función manage-attendance, en su última versión, lee la columna daily_attendance.check_out_provisional, y sin ella no se puede fichar. La crea este mismo cambio de git.
- **La vigila:** `supabase/functions/tests/attendance_rotation_test.ts` «double tap: every answer is the same shift, no raw database error»; `supabase/functions/_shared/attendance-shifts.test.ts` «a check-in less than a minute before the open one is the same (double tap, two phones)»
- **Cambios:** `5089fe98`

### HOR-13

- **Fallaba:** Con el servidor caído, una salida o un descanso guardado en el móvil se daba por no encontrado y se perdía.
- **Ahora:** Se vuelve a intentar solo, hasta 50 veces (unas cuatro horas con la app abierta). Si el servidor sigue fallando no se pierde: pasa a la lista de cambios rechazados, desde donde se puede volver a enviar.
- **Archivos:** `supabase/functions/_shared/attendance-shifts.ts`, `supabase/functions/manage-attendance/index.ts`
- **Base de datos:** `20261224031000_attendance_rotation.sql`: Hace falta: la función manage-attendance, en su última versión, lee la columna daily_attendance.check_out_provisional, y sin ella no se puede fichar. La crea este mismo cambio de git.
- **La vigila:** `supabase/functions/_shared/attendance-shifts.test.ts` «database down: retry later (503), never "not found"»
- **Cambios:** `5089fe98`

### HOR-14

- **Fallaba:** Apuntar una salida o un descanso en un turno que alguien había borrado contestaba que todo iba bien, y no se guardaba nada.
- **Ahora:** Se rechaza, y quien fichó lo ve en la lista de cambios rechazados.
- **Archivos:** `supabase/functions/_shared/attendance-shifts.ts`, `supabase/functions/manage-attendance/index.ts`
- **Base de datos:** no cambia
- **La vigila:** `supabase/functions/tests/attendance_offline_test.ts` «a deleted shift takes nothing more: refused, not a silent 200»; `supabase/functions/_shared/attendance-shifts.test.ts` «an id that belongs to somebody else is refused, and a deleted shift is not brought back»
- **Cambios:** `64f2851d`

### HOR-15

- **Fallaba:** Al corregir el descanso de un turno en marcha, la hoja de horas no decía quién lo había corregido.
- **Ahora:** Lo dice, y una salida posterior que pase de 14 horas sigue pidiendo revisión.
- **Archivos:** `supabase/functions/_shared/attendance-shifts.ts`, `supabase/functions/manage-attendance/index.ts`
- **Base de datos:** no cambia
- **La vigila:** `supabase/functions/_shared/attendance-shifts.test.ts` «only the break of a shift going on: the sheet says who, and no check-out gets past 14 h by it»
- **Cambios:** `67eb38f9`

### HOR-16

- **Fallaba:** Si alguien fichaba la salida sin terminar el descanso, se le quitaban hasta dos horas de paga sin que nadie lo supiera.
- **Ahora:** Se descuentan los 30 minutos normales y la hoja queda señalada hasta que alguien confirme cuánto duró, también las antiguas y los descansos cerrados horas después.
- **Archivos:** `supabase/functions/manage-attendance/index.ts`, `supabase/functions/_shared/meal-break.ts`, `src/services/payroll/timesheetLogic.ts`, `src/services/payroll/payroll.types.ts`, `src/repositories/payroll.repository.ts`, `src/components/views/manager/timesheet-utils.ts`, `src/components/views/manager/TimesheetRow.tsx`, `src/components/views/payroll/TimesheetCard.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/test/edge/manage-attendance.breaks.test.ts` «al salir descuenta los 30 min normales (antes 120) y queda sin fin anotado, para revisar», «el fin que llega tarde de la cola sin red sigue poniendo la duración real», «un fin posterior a la salida no cambia nada (no vuelve a sumar hasta 120 min)»; `src/services/payroll/timesheetLogic.test.ts` «break without a recorded end (30 min deducted): marked for review, can still be approved», «old rows whose break the server closed at check-out (up to 120 min deducted) are marked too», «a break ended hours late (recorded as the 120 min maximum) is marked until someone corrects its length»; `src/components/views/payroll/TimesheetsTab.test.tsx` «a break without a recorded end is pointed out, and can still be approved»
- **Al unir:** meal-break.ts es un archivo nuevo de las funciones del servidor. En nómina, el aviso del descanso sin terminar está ahora en TimesheetCard.tsx, que salió de TimesheetsTab.tsx con `e38a1ddc`.
- **Cambios:** `8d5070b3`, `5e62b68d`, `5ae6ba05`, `276519dc`, `e38a1ddc`

### HOR-17

- **Fallaba:** Corregir cuánto había durado un descanso no servía de nada: la duración que se escribía se ignoraba.
- **Ahora:** Se puede poner de 0 a 120 minutos, en una hoja o en varias a la vez, y cambia las horas que se pagan.
- **Archivos:** `supabase/functions/manage-attendance/index.ts`, `supabase/functions/_shared/meal-break.ts`, `supabase/functions/_shared/security.ts`, `src/services/attendance.service.ts`, `src/components/views/manager/TimesheetEditor.tsx`, `src/components/views/manager/TimesheetRow.tsx`, `src/components/views/manager/TimesheetBatchPanel.tsx`, `src/components/views/manager/timesheet-utils.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/test/edge/manage-attendance.breaks.test.ts` «break_minutes cambia la duración, el fin y las horas, y queda en la auditoría (antes se ignoraba: 6 h)», «duración sin ningún descanso anotado: error claro, no se guarda nada», «en lote: cada fichaje con su resultado»; `src/components/views/manager/TimesheetEditor.test.tsx` «corrects the break length and points out a break without a recorded end», «sends the break length for the whole batch»; `supabase/functions/_shared/security_schema_test.ts` «AttendanceInputSchema keeps break_minutes in single and batch corrections (0-120, whole minutes)»
- **Al unir:** La prueba ejecuta la función del servidor: vitest.config.ts necesita el alias de zod que añade este cambio.
- **Cambios:** `8d5070b3`, `5e62b68d`

### HOR-18

- **Fallaba:** Un día que nadie fichó no se podía añadir después desde ninguna pantalla, y si esa persona tenía cubetas la semana de pago no se podía cerrar.
- **Ahora:** Se añade el turno con un motivo desde la hoja de horas, nunca encima de otro turno, y queda pendiente de aprobar; en un día cerrado solo puede administración.
- **Archivos:** `supabase/functions/manage-attendance/index.ts`, `supabase/functions/_shared/attendance-shifts.ts`, `supabase/functions/_shared/attendance-access.ts`, `supabase/functions/_shared/security.ts`, `src/components/views/manager/AddShiftModal.tsx`, `src/components/views/manager/TimesheetEditor.tsx`, `src/services/attendance.service.ts`, `src/repositories/picker-crud.repository.ts`
- **Base de datos:** `20261224110000_team_at_the_time.sql`: Va en el mismo cambio, pero añadir un turno no la usa: ahí el servidor mira el equipo que la persona tiene hoy. La función picker_team_leader_at() es para los fichajes hechos sin señal que llegan después de un cambio de equipo.
- **La vigila:** `src/test/edge/manage-attendance.shifts.test.ts` «el manager lo añade días después: horas pagables, sin aprobar y con motivo en la auditoría», «repetir el envío (se perdió la respuesta) no crea otro», «se cruza con un turno %s: no se añade», «quien ya no trabajaba ese día, no; lo que trabajó antes de la baja, sí», «quién: el líder a su equipo o a quien no tiene; nunca a otro equipo, en otro huerto ni a uno mismo»; `src/components/views/manager/TimesheetEditor.missingShift.test.tsx` «offers everybody of the orchard: without a team, team leaders, runners and who left since», «saves the times of that day with the reason, says so and reads the list again»; `src/repositories/picker-crud.shiftPeople.test.ts` «the staff of the orchard and whoever left since that day, with no more than their name, code, role and team»; `src/services/__tests__/attendance.shifts.test.ts` «sends the person, the times and the reason with the id of the form»
- **Al unir:** La pantalla y la función del servidor van juntas. Que el turno nazca sin aprobar y que no entre después de la baja lo pone también la base (`20261224033000`, [HOR-03](01-fichajes-y-horas.md#hor-03), [HOR-05](01-fichajes-y-horas.md#hor-05), [HOR-23](01-fichajes-y-horas.md#hor-23)… y `20261224019000`, [HOR-07](01-fichajes-y-horas.md#hor-07), en otras filas): van antes. Hace falta además src/schemas/api.schemas.ts, que comprueba la respuesta.
- **Cambios:** `67eb38f9`, `90dc9fb3`

### HOR-19

- **Fallaba:** Un turno fichado por error a quien no había venido no lo podía quitar nadie desde la app: se pagaba o no dejaba cerrar la semana.
- **Ahora:** Administración lo quita con un motivo que queda guardado, y la app avisa antes si sus cubetas de ese día se quedarían sin turno.
- **Archivos:** `supabase/functions/manage-attendance/index.ts`, `supabase/functions/_shared/attendance-shifts.ts`, `supabase/functions/_shared/security.ts`, `src/services/attendance.service.ts`, `src/pages/admin/RemoveShiftModal.tsx`, `src/pages/admin/AdminTimesheetsTab.tsx`, `src/pages/Admin.tsx`, `src/components/views/manager/TimesheetRow.tsx`
- **Base de datos:** `20261224035000_attendance_deletes_and_no_orchard.sql`: Función guard_attendance_soft_delete en daily_attendance: solo administración puede ocultar una hoja de horas (deleted_at). La función del servidor la oculta con la sesión de quien llama, así que esta regla también vale para el botón.
- **La vigila:** `src/test/edge/manage-attendance.shifts.test.ts` «solo un admin», «el admin lo quita con motivo: queda oculto, no borrado, y en la auditoría», «con cubetas ese día y ningún otro turno avisa antes: sin turno, la semana no se cierra», «si alguien lo cambió después de abrirlo, no se quita sin mirarlo otra vez»; `src/pages/admin/AdminTimesheetsTab.test.tsx` «is removed with a reason, and the list is read again», «with buckets that day it asks again before removing it», «a team leader or a manager does not get the button to remove a shift»; `src/services/__tests__/attendance.shifts.test.ts` «that person has buckets that day: nothing removed, and says how many»
- **Al unir:** El turno queda oculto (deleted_at), nunca borrado: cualquier lectura de daily_attendance que traiga la otra versión tiene que dejar fuera los que tienen deleted_at. El botón entra en la hoja por TimesheetEditor.tsx (rowAction), y la respuesta se comprueba en src/schemas/api.schemas.ts.
- **Cambios:** `67eb38f9`, `62ab74c4`, `90dc9fb3`

### HOR-20

- **Fallaba:** Un turno que acababa pasada la medianoche no se podía corregir, ni siquiera su descanso.
- **Ahora:** La salida y el descanso de después de medianoche se guardan en el día siguiente, también la noche del cambio de hora, y la pantalla lo señala.
- **Archivos:** `src/components/views/manager/timesheet-utils.ts`, `src/components/views/manager/TimesheetEditor.tsx`, `src/components/views/manager/TimesheetRow.tsx`, `src/components/views/manager/TimesheetBatchPanel.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/TimesheetEditor.test.tsx` «a shift that ends after midnight shows +1 day and can be corrected», «says how many check-outs will be saved on the next day»; `src/components/views/manager/timesheet-utils.test.ts` «a check-out earlier than the check-in is on the next day», «still open: a break after midnight is on the next day; one before a morning check-in is not», «the day the clock changes: before and after the change (a night shift ends there)»
- **Cambios:** `902c8b5f`, `67fbf351`

### HOR-21

- **Fallaba:** Un motivo de menos de 5 letras al corregir horas acababa en un error que no explicaba nada.
- **Ahora:** Se dice antes de enviar que hacen falta al menos 5 letras, en una hoja o en varias a la vez.
- **Archivos:** `src/components/views/manager/timesheet-utils.ts`, `src/components/views/manager/TimesheetEditor.tsx`, `src/components/views/manager/AddShiftModal.tsx`, `src/i18n/serverErrorText.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/TimesheetEditor.missingShift.test.tsx` «is explained before sending one correction», «is explained before sending a batch»
- **Cambios:** `90dc9fb3`

### HOR-22

- **Fallaba:** Un turno podía acabar a nombre de alguien que ya se había ido.
- **Ahora:** Un turno no puede quedar después de la baja de su persona, y la fecha de la baja la pone el servidor.
- **Archivos:** ninguno de la app
- **Base de datos:** `20261224032000_left_people_shift_updates.sql`: Tabla daily_attendance: función guard_shift_after_leaving() y disparador trg_guard_shift_after_leaving; con sesión, cambiar la persona, el día o la entrada no puede dejar el turno después de la baja. set_picker_archived_at(): con sesión, pickers.archived_at lo pone la base y no se mueve mientras dure la baja.
- **La vigila:** `supabase/tests/security/99_archived_people_attendance.sql` «cannot move an old shift to today after the person left», «cannot move only the day of an old shift past the leave date», «the leave date cannot be moved with a session», «the leave date cannot be sent in the future when terminating»
- **Al unir:** Tres migraciones en este orden: `20261224011000` ([PER-02](02-personas-y-contratos.md#per-02)) (`22e5d41b`, [PER-02](02-personas-y-contratos.md#per-02)), que pone la fecha de la baja; `20261224019000` ([HOR-07](01-fichajes-y-horas.md#hor-07)) (`2b7d0280`, [HOR-07](01-fichajes-y-horas.md#hor-07)), con la política «No check-in after the person left» para los fichajes nuevos; y esta.
- **Cambios:** `afc93bc4`, `aeeed5a6`

### HOR-23

- **Fallaba:** En la revisión de horas faltaba una comprobación para las cuentas de manager sin huerto asignado.
- **Ahora:** Sin huerto asignado no se pueden aprobar ni rechazar horas.
- **Archivos:** ninguno de la app
- **Base de datos:** `20261224033000_attendance_review_guard_fixes.sql`: Tabla daily_attendance: función guard_attendance_review() (disparador trg_attendance_review_guard, creado en `20261224010000`, [HOR-03](01-fichajes-y-horas.md#hor-03), [HOR-05](01-fichajes-y-horas.md#hor-05)); una cuenta de manager sin huerto asignado no revisa hojas de horas.
- **La vigila:** `supabase/tests/security/99_attendance_signatures.sql` «a manager without orchard cannot approve with a direct UPDATE», «a manager without orchard cannot ' || d || ' a timesheet through review_timesheet»
- **Al unir:** Es la versión que queda de guard_attendance_review(): la primera está en `20261224010000` ([HOR-03](01-fichajes-y-horas.md#hor-03), [HOR-05](01-fichajes-y-horas.md#hor-05)) (`d5e64642`, [HOR-03](01-fichajes-y-horas.md#hor-03), [HOR-05](01-fichajes-y-horas.md#hor-05)).
- **Cambios:** `0fdfc550`, `aeeed5a6`

### HOR-24

- **Fallaba:** El motivo de una corrección de horas no quedaba unido a la firma de quien la hizo.
- **Ahora:** El motivo y la firma van siempre juntos.
- **Archivos:** ninguno de la app
- **Base de datos:** `20261224033000_attendance_review_guard_fixes.sql`: Función guard_attendance_review(): sin una firma nueva, corrected_by, corrected_at y correction_reason de daily_attendance se quedan como estaban.
- **La vigila:** `supabase/tests/security/99_attendance_signatures.sql` «cannot rewrite the reason of a correction signed by someone else», «a new correction carries its own reason and signature»
- **Cambios:** `0fdfc550`, `aeeed5a6`

### HOR-25

- **Fallaba:** Un turno ya aprobado se podía borrar sin ser de administración, y esas horas dejaban de pagarse.
- **Ahora:** Solo administración puede borrar u ocultar un turno.
- **Archivos:** ninguno de la app
- **Base de datos:** `20261224035000_attendance_deletes_and_no_orchard.sql`: Tabla daily_attendance: política restrictiva "Only admins delete timesheets" para borrar, y función guard_attendance_soft_delete con el disparador trg_guard_attendance_soft_delete para marcar como borrado o recuperar.
- **La vigila:** `supabase/tests/security/99_deletes_and_no_orchard.sql` «cannot delete a shift», «cannot hide a shift with deleted_at»
- **Cambios:** `d2b524b2`

### HOR-26

- **Fallaba:** Sin señal, el pase de lista no sabía quién estaba de permiso.
- **Ahora:** Usa la última lista leída en ese móvil, que solo guarda quién y qué días.
- **Archivos:** `src/hooks/useLeave.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useLeave.test.ts` «without signal shows the last list read on this phone», «the saved list is not shown to another person or orchard, and never holds the type»
- **Cambios:** `53c03dfb`

### HOR-27

- **Fallaba:** En una versión intermedia de esta rama, con mala señal el pase de lista podía tardar medio minuto en enseñar quién estaba de permiso.
- **Ahora:** La última lista leída sale al momento y se cambia por la del servidor cuando llega.
- **Archivos:** `src/hooks/useLeave.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useLeave.test.ts` «while a slow connection answers, the last list read is already on screen»
- **Al unir:** En main no pasa: hace falta si se llevan `d2acfb81` ([PRI-04](16-privacidad.md#pri-04)) (las ausencias dejan de guardarse en la copia del navegador) y `53c03dfb` ([HOR-26](01-fichajes-y-horas.md#hor-26), [PRI-05](16-privacidad.md#pri-05)) (guarda en el móvil la última lista, pero solo la usaba cuando fallaba la lectura). Usa ON_LEAVE_KEY de src/services/deviceOwner.ts (`3cdca6d9`, [ARR-03](15-arranque-y-android.md#arr-03)).
- **Cambios:** `b85e5822`

### HOR-28

- **Fallaba:** A quien se acababa de dar de alta en el equipo no se le podía fichar la entrada hasta refrescar a mano, y sin señal ni siquiera salía.
- **Ahora:** Sale en el pase de lista al momento, también sin señal, y deja de salir si el servidor rechaza el alta.
- **Archivos:** `src/hooks/useAttendance.ts`, `src/services/rollCall.service.ts`, `src/services/rosterCache.ts`, `src/services/sync-processors/picker.processor.ts`, `src/stores/slices/crewSlice.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useAttendance.offline.test.tsx` «without signal: can be clocked in at once, behind their own registration», «stays in the list once registered, even if the list cannot be read again yet», «is not in the list when the server refused the registration», «with signal: is in the list without refreshing it by hand»
- **Al unir:** rosterCache.ts es un archivo nuevo.
- **Cambios:** `4fdb2355`

### HOR-29

- **Fallaba:** Con la app abierta desde el día anterior, quien no había fichado la salida seguía como presente y no se le podía fichar la entrada.
- **Ahora:** Al cambiar de día la lista se vuelve a leer y los fichajes de ayer ya no cuentan, salvo un turno de noche que sigue abierto y lleva menos de 14 horas: esa persona sigue como presente para poder ficharle la salida.
- **Archivos:** `src/hooks/useAttendance.ts`, `src/stores/storeSync.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useAttendance.offline.test.tsx` «without signal in the morning, somebody who never clocked out yesterday can be clocked in»; `src/stores/newDay.test.ts` «the roll call is read again too, it kept who was clocked in yesterday (%s)»
- **Cambios:** `31a8b8c0`

### HOR-30

- **Fallaba:** Si la señal se perdía antes de abrir el pase de lista, decía que no había equipo y no se podía fichar a nadie.
- **Ahora:** Usa el equipo y los fichajes de hoy que ya están en el móvil, nunca los de otro día.
- **Archivos:** `src/hooks/useAttendance.ts`, `src/services/phoneRoster.ts`, `src/repositories/store-sync.repository.ts`, `src/stores/storeSyncLogic.ts`, `src/types/app.types.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useAttendance.offline.test.tsx` «shows the team the phone already has, with who is in today, and they can be clocked in», «clock-ins from another day are not shown as today»
- **Al unir:** phoneRoster.ts es un archivo nuevo.
- **Cambios:** `fa91ad9d`

### HOR-31

- **Fallaba:** Si el pase de lista no se podía leer, decía que no había equipo o que nadie había fichado, y se volvía a fichar a quien ya estaba dentro.
- **Ahora:** Dice que no se ha podido leer y deja reintentar, sin enseñar ceros.
- **Archivos:** `src/hooks/useAttendance.ts`, `src/components/views/team-leader/AttendanceView.tsx`, `src/components/common/rollcall/RollCallCard.tsx`, `src/components/common/rollcall/RollCallSummary.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/team-leader/AttendanceView.loadFailed.test.tsx` «no crew read: could not load, with retry and no zeros», «crew read but not who is in: does not say "Not checked in", and can still check in»; `src/hooks/useAttendance.loadFailed.test.tsx` «nothing read and nothing on the phone: failed», «opened without signal and nothing on the phone: also failed, not empty», «team read but not who is checked in: that part is not known»
- **Al unir:** El pase de lista se repartió después en src/components/common/rollcall (`50496187`), que comparten la pantalla de quien lleva un equipo y la del huerto entero; AttendanceView.tsx solo une las piezas.
- **Cambios:** `3bb3e1d1`, `50496187`

### HOR-32

- **Fallaba:** Al cerrar y abrir la app sin señal, el pase de lista olvidaba quién había fichado ese día.
- **Ahora:** Se conserva lo leído hoy, y lo de otro día no se da por bueno.
- **Archivos:** `src/hooks/useAttendance.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useAttendance.loadFailed.test.tsx` «app closed and opened again without signal, crew saved %s: who is in is known only if it is from today»
- **Al unir:** Usa src/services/savedCopy.ts (`9813c687`, [ENV-27](04-sin-senal-y-envios.md#env-27)) y src/services/phoneRoster.ts (`fa91ad9d`, [HOR-30](01-fichajes-y-horas.md#hor-30)).
- **Cambios:** `4214897b`

### HOR-33

- **Fallaba:** En el pase de lista salían personas que ya no trabajan aquí y contaban como ausentes.
- **Ahora:** Solo salen si tienen un turno de hoy o uno que sigue abierto desde anoche, y no se les puede fichar otra entrada: solo el descanso y la salida.
- **Archivos:** `src/hooks/useAttendance.ts`, `src/services/harvestMetrics/roster.ts`, `src/services/picker.service.ts`, `src/components/common/rollcall/RollCallCard.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useAttendance.roster.test.tsx` «are not in the roll call, unless they have a shift today», «the same with what is on the phone»; `src/components/views/team-leader/AttendanceView.doubleTap.test.tsx` «somebody who no longer works here can only be checked out»
- **Al unir:** El pase de lista se repartió después en src/components/common/rollcall (`50496187`), que comparten la pantalla de quien lleva un equipo y la del huerto entero; AttendanceView.tsx solo une las piezas.
- **Cambios:** `0b6a360a`, `50496187`

### HOR-34

- **Fallaba:** Con la red colgada, el pase de lista se quedaba cargando sin fin.
- **Ahora:** A los cinco segundos enseña el equipo guardado en el móvil, o dice que no se ha podido cargar y deja reintentar.
- **Archivos:** `src/hooks/useAttendance.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useAttendance.roster.test.tsx` «after a few seconds it shows the people on the phone as a saved copy, not a spinner», «with nobody on the phone it says it could not be loaded, with a retry»
- **Cambios:** `0b6a360a`

### HOR-35

- **Fallaba:** Con mala señal, el botón de fichar volvía a salir antes de que llegara la respuesta, como si no se hubiera tocado.
- **Ahora:** El botón de cada persona no vuelve hasta que llega su propia respuesta, también fichando a varias seguidas o sin señal.
- **Archivos:** `src/hooks/useAttendance.ts`, `src/components/common/rollcall/useRollCallActions.ts`, `src/services/rollCall.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useAttendance.orchard.test.tsx` «the card changes at once, before the list is read again (whole orchard: %s)»; `src/components/views/manager/PeopleHoursView.test.tsx` «several taps in a row with slow answers: no button comes back before its own answer», «kept on the phone without signal: the button does not come back while the phone reads its queue»
- **Cambios:** `50496187`, `e7e1b5d3`

### HOR-36

- **Fallaba:** Pasada la medianoche, quien seguía en un turno de noche desaparecía del pase de lista y no se le podía fichar la salida.
- **Ahora:** El turno de la víspera que sigue abierto se ve y se puede cerrar.
- **Archivos:** `src/repositories/attendance.repository.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/repositories/attendance.repository.test.ts` «getDailyWithPickers also brings the shift of the night before that is still open (it can be clocked out after midnight)»
- **Cambios:** `a855f00c`

### HOR-37

- **Fallaba:** Un turno quitado por administración seguía saliendo en la hoja de horas, en el historial de la persona y en los datos para otros programas.
- **Ahora:** Ya no sale en ninguno de esos sitios.
- **Archivos:** `src/repositories/attendance.repository.ts`, `src/repositories/picker-history.repository.ts`, `supabase/functions/api-v1/index.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/repositories/attendance.repository.test.ts` «%s leaves out the shifts an admin removed»; `src/repositories/picker-history.repository.test.ts` «getAttendanceSince leaves out the shifts an admin removed (they are not paid)»; `src/test/edge/api-v1.payroll.test.ts` «leaves out the shifts an admin removed»
- **Cambios:** `67eb38f9`

### HOR-38

- **Fallaba:** Al aprobar muchas hojas de horas de una vez podía quedar aprobada una que otra persona acababa de corregir, con unas horas que nadie de nómina había visto.
- **Ahora:** Solo se aprueba o se rechaza la hoja tal como se vio, y si cambió mientras tanto queda sin tocar y se avisa.
- **Archivos:** `supabase/functions/approve-timesheet/index.ts`, `supabase/functions/_shared/security.ts`
- **Base de datos:** `20261224070000_review_what_was_seen.sql`: review_timesheet recibe además la versión que se vio (p_expected_updated_at), bloquea la fila mientras la comprueba y contesta TIMESHEET_CHANGED si ya no es la misma. Se borra la versión anterior de tres parámetros.
- **La vigila:** `supabase/functions/tests/attendance_test.ts` «approve-timesheet: the same batch sent twice (lost answer) is done, a changed timesheet is a conflict»; `supabase/tests/security/99_two_people_at_once.sql` «a timesheet changed since it was loaded is refused, nothing written», «someone else approved it meanwhile»
- **Al unir:** Primero la migración y después la función approve-timesheet. Solo puede quedar una review_timesheet, la de cuatro parámetros. El aviso en pantalla es de `e28ce70d` ([HOR-41](01-fichajes-y-horas.md#hor-41)).
- **Cambios:** `9c5ebf87`

### HOR-39

- **Fallaba:** Si se perdía la respuesta al aprobar una hoja de horas y se repetía, decía que otra persona la había cambiado.
- **Ahora:** Repetir la misma decisión contesta que ya está hecha.
- **Archivos:** `supabase/functions/approve-timesheet/index.ts`
- **Base de datos:** `20261224070000_review_what_was_seen.sql`: review_timesheet devuelve la hoja como hecha si lo último que le pasó fue esa misma decisión de esa misma persona.
- **La vigila:** `supabase/functions/tests/attendance_test.ts` «approve-timesheet: the same batch sent twice (lost answer) is done, a changed timesheet is a conflict»; `supabase/tests/security/99_two_people_at_once.sql` «the same approval sent twice is done, not a conflict»
- **Al unir:** Misma migración y misma función que aprobar solo la hoja que se vio.
- **Cambios:** `9c5ebf87`

### HOR-40

- **Fallaba:** Se podían guardar horas imposibles, como una salida a una hora que aún no había llegado o un descanso fuera del turno.
- **Ahora:** Se rechazan al momento diciendo el motivo, en una hoja o en varias a la vez.
- **Archivos:** `supabase/functions/_shared/correction-times.ts`, `supabase/functions/manage-attendance/index.ts`, `src/components/views/manager/timesheet-utils.ts`, `src/components/views/manager/TimesheetEditor.tsx`
- **Base de datos:** no cambia
- **La vigila:** `supabase/functions/_shared/correction-times.test.ts` «%s: not after now, with the margin of a phone clock», «the check-in is on the day of the sheet or the one next to it (night shifts)», «no shift is longer than 24 hours, and exactly 24 is one», «the break starts inside the shift: at the check-in yes, at the check-out no»; `src/components/views/manager/TimesheetEditor.test.tsx` «a time that has not arrived yet, or a break outside the shift, is explained and not sent»; `supabase/functions/tests/attendance_test.ts` «correct: times that cannot be true are refused with their reason (422), nothing written»
- **Al unir:** correction-times.ts es un archivo nuevo de las funciones del servidor. `90dc9fb3` ([HOR-18](01-fichajes-y-horas.md#hor-18), [HOR-19](01-fichajes-y-horas.md#hor-19), [HOR-21](01-fichajes-y-horas.md#hor-21)…) junta después las comprobaciones de la pantalla en correctionProblem (timesheet-utils.ts): coger la última versión.
- **Cambios:** `9897bd21`

### HOR-41

- **Fallaba:** Si dos personas corregían la misma hoja, la segunda deshacía sin saberlo lo que había corregido la primera.
- **Ahora:** Solo se guarda lo que cambió cada persona, y si la hoja cambió mientras tanto se avisa y se enseña la versión nueva.
- **Archivos:** `supabase/functions/_shared/correction-times.ts`, `supabase/functions/manage-attendance/index.ts`, `supabase/functions/_shared/security.ts`, `src/services/attendance.service.ts`, `src/components/views/manager/TimesheetEditor.tsx`, `src/components/views/manager/timesheet-utils.ts`
- **Base de datos:** no cambia
- **La vigila:** `supabase/functions/tests/attendance_test.ts` «two people correct the same timesheet: the second is told, the first is not undone»; `src/components/views/manager/TimesheetEditor.test.tsx` «someone else corrected it meanwhile: says so and shows their version», «the list refreshes live while editing: the version sent is the one the form was filled from», «a batch that hits a timesheet someone else changed says why that one was not corrected»; `src/components/views/manager/timesheet-utils.test.ts` «sends only what changed since the form was opened; saving as it is confirms the times»; `supabase/functions/_shared/correction-times.test.ts` «on an old copy, changing %s is a conflict», «the same correction sent again is not a conflict»
- **Al unir:** La pantalla y la función del servidor viajan juntas: la pantalla manda la versión que leyó (current_updated_at).
- **Cambios:** `d3cba015`, `e28ce70d`, `30d366d5`

### HOR-42

- **Fallaba:** Si las horas cambiaban con la lista de nómina abierta, aprobar fallaba una y otra vez sin explicar por qué.
- **Ahora:** Se avisa de que la hoja cambió y la lista se vuelve a leer, tanto al aprobar una como al aprobar varias.
- **Archivos:** `src/components/views/payroll/TimesheetsTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/payroll/TimesheetsTab.test.tsx` «hours changed since the list was loaded: says so and shows the new ones, one by one and in batch»
- **Al unir:** Quien rechaza una versión antigua es la base: review_timesheet en `20261224070000` ([HOR-38](01-fichajes-y-horas.md#hor-38), [HOR-39](01-fichajes-y-horas.md#hor-39)). La pestaña se reescribió después (`e38a1ddc`, [HOR-43](01-fichajes-y-horas.md#hor-43), [HOR-45](01-fichajes-y-horas.md#hor-45), [NOM-55](03-nomina-y-precios.md#nom-55)) para enseñar toda la semana de pago: coger la última versión.
- **Cambios:** `e28ce70d`

### HOR-43

- **Fallaba:** Si no se podían leer las hojas de horas, la pantalla decía que todas estaban aprobadas.
- **Ahora:** Dice que no se han podido leer y deja reintentar.
- **Archivos:** `src/components/views/payroll/TimesheetsTab.tsx`, `src/services/payroll.service.ts`, `src/repositories/payroll.repository.ts`, `src/repositories/attendance.repository.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/payroll/TimesheetsTab.test.tsx` «timesheets that cannot be read are not "All timesheets approved"; Retry reads them», «without knowing the orchard yet it does not say everything is approved»; `src/services/__tests__/payroll.behaviour.test.ts` «repository error: fails, it is not a day without timesheets»
- **Al unir:** Desde `e38a1ddc` la pestaña lee la semana entera (fetchWeekTimesheets) y no solo el día: coger la última versión de TimesheetsTab.tsx.
- **Cambios:** `88e777bd`, `e38a1ddc`

### HOR-44

- **Fallaba:** En una versión intermedia de esta rama, una empresa que aún no tiene huertos veía en las hojas de horas que no se habían podido leer.
- **Ahora:** Ya no sale como un fallo, porque todavía no hay nada que leer.
- **Archivos:** `src/components/views/payroll/TimesheetsTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/payroll/TimesheetsTab.test.tsx` «a company with no orchard yet has nothing to read: it is not a failure»
- **Al unir:** En main no pasa: lo trajo `88e777bd` ([HOR-43](01-fichajes-y-horas.md#hor-43)), que distingue «no se ha podido leer» de «no hay nada». `e38a1ddc` ([HOR-43](01-fichajes-y-horas.md#hor-43), [HOR-45](01-fichajes-y-horas.md#hor-45), [NOM-55](03-nomina-y-precios.md#nom-55)) reescribió después la pantalla y conserva la regla: quedarse con la última versión.
- **Cambios:** `4214897b`

### HOR-45

- **Fallaba:** En nómina, una hoja de horas rechazada por error ya no se podía aprobar, aunque las horas estuvieran bien.
- **Ahora:** Se queda en la lista de la semana con su motivo, y se puede aprobar ahí mismo.
- **Archivos:** `src/components/views/payroll/TimesheetsTab.tsx`, `src/components/views/payroll/TimesheetCard.tsx`, `src/components/views/payroll/payrollTabsLogic.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/payroll/TimesheetsTab.test.tsx` «a rejected shift whose hours were right after all can be approved here»
- **Al unir:** Viene con la lista de la semana entera, que tiene su fila en «Nómina, precios y exportaciones». TimesheetCard.tsx es un archivo nuevo que sale de TimesheetsTab.tsx: van los dos juntos, con canApprove (payrollTabsLogic.ts), que dice qué turno se puede aprobar.
- **Cambios:** `e38a1ddc`

### HOR-46

- **Fallaba:** Si las horas no se podían leer, la pantalla decía que no había fichajes.
- **Ahora:** Dice que no se han podido cargar y deja reintentar.
- **Archivos:** `src/components/views/manager/TimesheetEditor.tsx`, `src/pages/TeamLeader.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/TimesheetEditor.loadFailed.test.tsx` «says it could not load and tries again, never "no records"», «if only the refresh fails, the hours stay with a calm notice»; `src/pages/TeamLeader.timesheet.test.tsx` «team not read: says so, not an empty list of hours»
- **Cambios:** `1045716f`

### HOR-47

- **Fallaba:** Al cambiar de día, la pantalla de horas podía enseñar las de un día bajo la fecha de otro.
- **Ahora:** Solo se enseñan las horas del día elegido, aunque la respuesta de otro día llegue tarde.
- **Archivos:** `src/components/views/manager/TimesheetEditor.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/TimesheetEditor.loadFailed.test.tsx` «never shows the hours of one day under another date», «a slow answer for the day before does not replace the day chosen», «the daily sheet of one day is not kept under another date»
- **Cambios:** `1045716f`

### HOR-48

- **Fallaba:** Los avisos del editor de horas no salían en pantalla: si una corrección no se guardaba, no se decía nada.
- **Ahora:** El aviso se ve siempre y dice por qué no se guardó.
- **Archivos:** `src/components/views/manager/TimesheetEditor.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/TimesheetEditor.loadFailed.test.tsx` «a correction that was not saved is said on screen»
- **Cambios:** `1045716f`

### HOR-49

- **Fallaba:** En un móvil pequeño la tabla de horas cortaba el botón para corregir, y con mucha gente no se podía buscar.
- **Ahora:** En pantallas pequeñas sale una tarjeta por persona, y con una lista larga se puede buscar por nombre o por código.
- **Archivos:** `src/components/views/manager/TimesheetEditor.tsx`, `src/components/views/manager/TimesheetRow.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/TimesheetEditor.missingShift.test.tsx` «with many people there is a search by name or code, and it does not lose what was selected»
- **Al unir:** La prueba vigila la búsqueda; ninguna mira las tarjetas en una pantalla pequeña.
- **Cambios:** `90dc9fb3`

### HOR-50

- **Fallaba:** En mis horas, una semana que no se podía leer salía con cero horas.
- **Ahora:** Sale una raya con el aviso de que no se han podido leer, y deja volver a intentarlo.
- **Archivos:** `src/components/views/runner/MyTimesheetView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/runner/runner-views.loadFailed.test.tsx` «not read: no zero hours», «another week that cannot be read does not show the hours of this one»
- **Cambios:** `9ccf1e07`

### HOR-51

- **Fallaba:** En mis horas, al cambiar de semana con la red lenta, la respuesta tardía de una se enseñaba como si fuera de la que se estaba mirando.
- **Ahora:** Solo cuenta la respuesta de la semana que se mira.
- **Archivos:** `src/components/views/runner/MyTimesheetView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/runner/runner-views.loadFailed.test.tsx` «a late answer of another week is not shown as this one»
- **Cambios:** `9ccf1e07`

### HOR-52

- **Fallaba:** Cuando no se podía leer quién tenía la entrada puesta, la app marcaba a la gente como sin fichar o decía que no había runners en el huerto.
- **Ahora:** Dice que no se ha podido leer quién ha fichado y no marca a nadie.
- **Archivos:** `src/stores/loadState.ts`, `src/stores/storeSync.ts`, `src/components/views/runner/RunnersView.tsx`, `src/components/views/qc/InspectTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/stores/storeSync.loadState.test.ts` «people read but not who is checked in (runner, QC): that part is not known»; `src/components/views/runner/runner-views.loadFailed.test.tsx` «people read but not who is checked in: not "No runners"», «nor is a runner who is scanning marked "not clocked in"; says what is missing»; `src/pages/QualityControl.loadFailed.test.tsx` «inspect, %s: nobody is "Not checked in" and the buckets are not made up»
- **Cambios:** `3e89235e`, `4214897b`

### HOR-53

- **Fallaba:** Un segundo toque fichaba la salida un segundo después de la entrada sin que nadie lo notara.
- **Ahora:** Los botones de esa persona descansan dos segundos después de cada cambio, menos en la primera entrada de alguien de otro huerto que el manager busca por su nombre. Una salida antes de diez minutos pide siempre confirmación.
- **Archivos:** `src/hooks/useRestAfterChange.ts`, `src/components/common/rollcall/useRollCallActions.ts`, `src/components/common/rollcall/RollCallCard.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/team-leader/AttendanceView.doubleTap.test.tsx` «server %i ms, tap %i ms later: only the check-in», «after End break, the button that takes its place does nothing for a moment», «checking out minutes after checking in asks first; hours later it does not»
- **Al unir:** useRestAfterChange.ts es un archivo nuevo. El pase de lista se repartió después en src/components/common/rollcall (`50496187`), que comparten la pantalla de quien lleva un equipo y la del huerto entero; AttendanceView.tsx solo une las piezas.
- **Cambios:** `0b6a360a`, `50496187`

### HOR-54

- **Fallaba:** Si no se podían comprobar los turnos sin salida, no salía nada, igual que cuando no hay ninguno.
- **Ahora:** Dice que no se han podido comprobar y deja reintentar.
- **Archivos:** `src/components/common/UnclosedShiftsAlert.tsx`, `src/components/common/LoadState.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/UnclosedShiftsAlert.test.tsx` «says so when they could not be read, and Retry reads them again», «a failed read for another orchard does not leave the previous orchard on screen»
- **Al unir:** LoadState.tsx lo creó `849038ff` ([CHA-04](11-chat-y-avisos.md#cha-04)): va antes.
- **Cambios:** `6a45cac4`

### HOR-55

- **Fallaba:** El aviso de turnos sin salida no llevaba a ningún sitio donde arreglarlos.
- **Ahora:** En el panel del manager, al tocar un nombre se abre la hoja de horas de ese día. En el inicio del team leader y en nómina, el aviso dice en qué pestaña se corrige.
- **Archivos:** `src/components/common/UnclosedShiftsAlert.tsx`, `src/components/views/manager/DashboardView.tsx`, `src/components/views/manager/PeopleHoursView.tsx`, `src/components/views/manager/TimesheetEditor.tsx`, `src/pages/Manager.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/UnclosedShiftsAlert.test.tsx` «whoever can correct them opens the timesheets of that day from the list»; `src/components/views/manager/PeopleHoursView.test.tsx` «an alert can open them on the day that has to be fixed»; `src/pages/Manager.test.tsx` «has the hours of the whole orchard, from More and from the alert about shifts without a check-out»
- **Cambios:** `50496187`

### HOR-56

- **Fallaba:** Si recursos humanos pasaba a alguien a otro equipo, quien lleva ese equipo no veía a la persona en el pase de lista mientras tuviera la app abierta.
- **Ahora:** El cambio llega solo al móvil y la lista se vuelve a leer.
- **Archivos:** `src/stores/storeSync.ts`, `src/stores/storeSyncLogic.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/stores/storeSync.liveGap.test.ts` «the roll call list of the team leader is read again, once»
- **Cambios:** `346f6b8c`

### HOR-57

- **Fallaba:** Si alguien cambiaba de equipo con un fichaje suyo aún sin enviar, el aviso rojo daba el motivo en inglés y no decía a quién acudir.
- **Ahora:** Dice en el idioma de cada persona que lo añada quien lleva ese equipo o el manager.
- **Archivos:** `src/components/common/syncTypeLabel.ts`, `src/i18n/serverErrorText.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/syncTypeLabel.test.ts` «a shift of somebody who is now in another team says whom to ask, in every language»
- **Al unir:** Los motivos viven ahora en src/i18n/serverErrorText.ts (`122b411d`), y la frase que reconoce es la de supabase/functions/_shared/attendance-access.ts: si cambia una, cambia la otra.
- **Cambios:** `f7db64de`, `122b411d`

### HOR-58

- **Fallaba:** En nómina, dos toques seguidos en «Aprobar» mandaban la decisión dos veces, y la segunda podía acabar en un error.
- **Ahora:** Se manda una sola vez, también al rechazar, y no se manda otra hasta que llega la respuesta.
- **Archivos:** `src/components/views/payroll/TimesheetCard.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/payroll/TimesheetsTab.test.tsx` «two quick taps on Approve send one decision»
- **Al unir:** La espera está en TimesheetCard.tsx (once), que es un archivo nuevo. La prueba solo mira «Aprobar»: al rechazar no la vigila ninguna. El servidor, además, ya da por hecha una decisión repetida (`9c5ebf87`, [HOR-38](01-fichajes-y-horas.md#hor-38), [HOR-39](01-fichajes-y-horas.md#hor-39)).
- **Cambios:** `e38a1ddc`

### HOR-59

- **Fallaba:** Si el pase de lista se hacía sin señal y la persona cambiaba de equipo antes de que el móvil lo enviara, el fichaje se rechazaba y esas horas no quedaban apuntadas.
- **Ahora:** Vale el equipo que la persona tenía a la hora del fichaje, y queda anotado quién lo hizo.
- **Archivos:** `supabase/functions/_shared/attendance-access.ts`, `supabase/functions/manage-attendance/index.ts`
- **Base de datos:** `20261224110000_team_at_the_time.sql`: Tabla nueva picker_team_changes con cada cambio de equipo; solo la escribe el disparador trg_keep_picker_team_change (función keep_picker_team_change) de pickers. Función picker_team_leader_at(persona, hora), que solo usa el servidor. Empieza vacía: vale para los cambios de equipo hechos desde que se aplica.
- **La vigila:** `src/test/edge/manage-attendance.shifts.test.ts` «la entrada de las 07:00 se guarda a su nombre y queda anotado (antes 403 y a la lista roja)», «la salida y el descanso de un turno que empezó siendo suya, también si salió después del cambio», «lo que fichó después de que se la quitaran, no», «nunca a quien no fue suya: ni otro líder, ni el turno de cuando no tenía equipo», «con el día cerrado, tampoco; y corregir la hoja sigue siendo del equipo de ahora»; `supabase/tests/security/99_team_at_the_time.sql` «every change of team is kept, and nothing else», «cannot make up a past team», «by the API, still cannot write attendance of somebody now in another team»
- **Al unir:** La migración va antes que la función manage-attendance: sin ella, un fichaje atrasado de alguien que cambió de equipo da error y se queda esperando.
- **Cambios:** `67eb38f9`

### HOR-60

- **Fallaba:** La app decía que administración podía reabrir un día cerrado por error, pero ninguna pantalla lo hacía.
- **Ahora:** Administración lo reabre desde la hoja de horas con un motivo que queda guardado, nunca dentro de una semana de pago cerrada, y la app recuerda volver a cerrarlo.
- **Archivos:** `src/pages/admin/AdminTimesheetsTab.tsx`, `src/pages/admin/ClosedDayNotice.tsx`, `src/pages/Admin.tsx`, `src/config/navigation/admin.nav.ts`, `src/repositories/day-closure.repository.ts`, `src/components/views/manager/DayClosureButton.tsx`, `src/components/views/manager/TimesheetEditor.tsx`, `src/types/database.types.ts`
- **Base de datos:** `20261224111000_reopen_day.sql`: Función nueva reopen_day(huerto, día, motivo): solo administración con su código de dos pasos, motivo de 5 a 500 letras, deja el motivo en audit_logs y se niega dentro de una semana de pago cerrada. Trae también la versión que queda de guard_day_closure (day_closures): dentro de una semana de pago cerrada el día tampoco se reabre escribiendo la fila.
- **La vigila:** `supabase/tests/security/99_reopen_day.sql` «reopens a closed day, giving a reason», «cannot reopen a day», «cannot reopen without saying why», «the reason and the author are in the audit log», «cannot reopen a day whose pay week is closed», «nor by writing the row»; `src/pages/admin/AdminTimesheetsTab.test.tsx` «is reopened with a reason, and it reminds to close that same day again», «inside a closed pay week it is not, and it says so»; `src/pages/Admin.test.tsx` «has the hours of every orchard: an admin only opens this page»; `src/repositories/day-closure.repository.test.ts` «reopens through reopen_day with the reason; a refusal is thrown, not hidden»
- **Al unir:** Usa hold_pay_week_open de `20261224030000` ([CUB-24](05-escaner-y-cubetas.md#cub-24), [NOM-17](03-nomina-y-precios.md#nom-17)) y sustituye guard_day_closure de `20261224013000` ([BDD-03](10-permisos-y-servidor.md#bdd-03)): las tres migraciones en orden. La protección del cierre en la base tiene su propia fila (`59d97a4e`, [BDD-03](10-permisos-y-servidor.md#bdd-03)).
- **Cambios:** `29484e9f`, `62ab74c4`

### HOR-61

- **Fallaba:** Una cuenta de administración no tenía ninguna pantalla donde corregir o añadir un turno, aunque la app mandaba pedírselo cuando el día ya estaba cerrado.
- **Ahora:** Tiene «Hojas de horas» de cualquier huerto y día, y ahí corrige un turno o añade el que falta, también en un día cerrado, mientras la semana de pago siga abierta.
- **Archivos:** `src/pages/admin/AdminTimesheetsTab.tsx`, `src/pages/Admin.tsx`, `src/config/navigation/admin.nav.ts`, `src/components/views/manager/TimesheetEditor.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/pages/Admin.test.tsx` «has the hours of every orchard: an admin only opens this page»; `src/pages/admin/AdminTimesheetsTab.test.tsx` «is removed with a reason, and the list is read again»; `supabase/tests/security/96_closed_day_attendance.sql` «admin corrects a timesheet of a closed day»
- **Al unir:** Es la misma hoja de horas que la de manager y team leader (TimesheetEditor.tsx). AdminTimesheetsTab.tsx trae también reabrir un día cerrado (ClosedDayNotice.tsx) y quitar un turno que no existió (RemoveShiftModal.tsx), que tienen cada uno su fila. Que administración escriba en un día cerrado ya lo permitía la base de datos (`20261023014000`); su prueba mira corregir un turno, no añadirlo.
- **Cambios:** `62ab74c4`

### HOR-62

- **Fallaba:** A quien venía a trabajar en un día de permiso no se le podía fichar, y esas horas no quedaban apuntadas.
- **Ahora:** Con medio día de permiso se ficha como siempre, con el día entero la app pregunta antes, y quien vino ya no cuenta como de permiso.
- **Archivos:** `src/components/common/rollcall/RollCallCard.tsx`, `src/components/common/rollcall/useRollCallActions.ts`, `src/components/common/rollcall/RollCallSummary.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/team-leader/AttendanceView.leave.test.tsx` «half a day of leave: the usual check-in, and it says it is half a day», «somebody on leave who came to work can be checked in, after a question», «once they have a shift today they are treated like anybody else, and still marked»
- **Cambios:** `50496187`

### HOR-63

- **Fallaba:** Una cuenta de manager no tenía dónde fichar, ni dónde corregir las horas de un día pasado, a quien lleva un equipo o trabaja de runner, a la gente sin equipo o prestada de otro huerto, ni al equipo de alguien que no había venido.
- **Ahora:** Tiene una pantalla con el pase de lista de todo el huerto y las horas de cualquier día.
- **Archivos:** `src/components/views/manager/PeopleHoursView.tsx`, `src/components/views/manager/OrchardRollCall.tsx`, `src/components/views/manager/MoreMenuView.tsx`, `src/hooks/useAttendance.ts`, `src/services/rollCallGroups.ts`, `src/services/phoneRoster.ts`, `src/config/navigation/manager.nav.ts`, `src/pages/Manager.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/PeopleHoursView.test.tsx` «leaders, runners and people without a team can be checked in, at this orchard», «the team of an absent leader is one tap away, with how many are in», «somebody lent from another orchard: only by their exact code or full name, and it says where they are»; `src/hooks/useAttendance.orchard.test.tsx` «has everybody of the orchard, with or without a team, leaders and runners too», «what the team leaders clock in meanwhile shows up, without reading the people again»; `src/services/rollCallGroups.test.ts` «leaders and runners, people without a team, lent people and then each team, everybody once»; `src/components/views/manager/MoreMenuView.test.tsx` «has the hours of the people: without it nobody could correct the shift of a runner or a leader»; `src/pages/Manager.test.tsx` «has the hours of the whole orchard, from More and from the alert about shifts without a check-out»
- **Al unir:** Trae la carpeta nueva src/components/common/rollcall, que también usa la pantalla de quien lleva un equipo: van juntas.
- **Cambios:** `50496187`

### HOR-64

- **Fallaba:** Al desvincular a alguien que seguía fichado, su turno se quedaba abierto, ya no salía en el pase de lista y desde el día siguiente impedía cerrar la semana de pago.
- **Ahora:** La app pide fichar antes la salida, con señal o sin ella. Falta un caso: con señal y pasada la medianoche no ve el turno que empezó la víspera, y deja desvincular.
- **Archivos:** `src/hooks/useManagerActions.ts`, `src/services/rollCall.service.ts`, `src/repositories/attendance.repository.ts`, `src/utils/unlinkError.ts`, `src/components/modals/TeamLeaderSelectionModal.tsx`, `src/components/views/manager/TeamsView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useManagerActions.unlink.test.ts` «asks for the check-out first when the person is still checked in (signal: %s)»; `src/components/modals/TeamLeaderSelectionModal.integration.test.tsx` «somebody still checked in is not unlinked, and it says where to check them out»; `src/services/rollCall.offline.test.ts` «with signal the server says so, whatever the phone thinks», «without signal, or without an answer, it is what the phone knows, in this orchard», «a check-out that is waiting to be sent counts»
- **Cambios:** `92a6d8b7`

### HOR-65

- **Fallaba:** En administración, «Corregir cubetas» y las hojas de horas elegían el huerto cada una por su lado. Quien iba a reabrir el día de un huerto para corregir sus cubetas acababa reabriendo el de otro, y el aviso no decía en qué pestaña ni con qué botón se hace.
- **Ahora:** El huerto elegido es uno para toda la página, y el aviso de día cerrado nombra la pestaña y el botón.
- **Archivos:** `src/pages/Admin.tsx`, `src/pages/admin/AdminTimesheetsTab.tsx`, `src/components/views/bucket-fix/BucketFixView.tsx`, `src/i18n/locales/en/bucketFix.ts`, `src/i18n/locales/es/bucketFix.ts`, `src/i18n/locales/fr/bucketFix.ts`, `src/i18n/locales/en/admin.ts`, `src/i18n/locales/es/admin.ts`, `src/i18n/locales/fr/admin.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/pages/Admin.test.tsx` «goes from the buckets to the hours, and back, without changing orchard»; `src/components/views/bucket-fix/BucketFixView.test.tsx` «on a closed day it says who reopens it, and changes nothing»
- **Al unir:** Es de una pantalla que solo existe en esta rama: va con «Corregir cubetas».
- **Cambios:** `6cddea6c`, `54dfc2c4`

### HOR-66

- **Fallaba:** Tras corregir horas o cubetas, las cifras de la semana seguían con lo de antes hasta un minuto en ese mismo móvil u ordenador.
- **Ahora:** Se vuelven a leer en cuanto se guarda la corrección.
- **Archivos:** `src/services/attendance.service.ts`, `src/components/views/bucket-fix/BucketFixView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/services/__tests__/attendance.shifts.test.ts` «%s: they are read again», «refused by the server: nothing changed, they stay»; `src/components/views/bucket-fix/BucketFixView.test.tsx` «moves the chosen ones to who picked them, with a reason»
- **Al unir:** Va con src/services/payInputs.ts, que guarda esas cifras en memoria hasta 4 horas y durante 60 segundos no vuelve a preguntar al servidor.
- **Cambios:** `54dfc2c4`
