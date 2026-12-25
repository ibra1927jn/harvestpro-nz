# Permisos de la base y funciones del servidor

12 arreglos. Volver a la [lista general](../2026-12-25-lista-de-arreglos.md) o al [índice por archivo](por-archivo.md).

### BDD-01

- **Fallaba:** El nombre que salía como autor en el registro de auditoría no siempre era de fiar.
- **Ahora:** El autor de cada apunte es siempre la cuenta que lo hizo, y lo que apunta la app no se confunde con lo que apunta la propia base de datos.
- **Archivos:** ninguno de la app
- **Base de datos:** `20261224012000_audit_author.sql`: Función audit_logs_server_time (la llama el trigger de audit_logs): en lo que se escribe con una sesión pone la hora del servidor, el correo de esa cuenta en user_email y la acción CUSTOM.
- **La vigila:** `supabase/tests/security/40_audit_auth.sql` «cannot show another person as the author, nor pose as a database entry», «an entry without email shows who wrote it», «a change recorded by the database trigger keeps its action and author»
- **Al unir:** La migración redefine entera una función que ya existía: si la otra versión también la toca, hay que juntar las dos.
- **Cambios:** `f2ba87ab`

### BDD-02

- **Fallaba:** En el registro de auditoría, las aprobaciones de horas salían sin autor, como «System».
- **Ahora:** Sale el correo de la cuenta que las aprobó.
- **Archivos:** ninguno de la app
- **Base de datos:** `20261224012000_audit_author.sql`: La misma función audit_logs_server_time rellena user_email en lo que escribe el servidor cuando trae la cuenta (user_id) pero no el correo.
- **La vigila:** `supabase/tests/security/40_audit_auth.sql` «server: an entry with user_id but no email gets the email», «server: a system entry still has no author»
- **Al unir:** Misma migración que el autor de fiar.
- **Cambios:** `f2ba87ab`

### BDD-03

- **Fallaba:** El cierre de un día no estaba bien protegido, y un cambio en él no dejaba apuntado a quien lo hacía.
- **Ahora:** Solo administración reabre, mueve o borra un día cerrado, nunca dentro de una semana de pago cerrada, y todo queda firmado con la hora del servidor en el registro de auditoría.
- **Archivos:** ninguno de la app
- **Base de datos:** `20261224013000_day_closure_guard.sql`: Tabla day_closures: función guard_day_closure() y disparador trg_guard_day_closure; solo una cuenta de administración reabre, borra o cambia de huerto o de día un cierre, al cerrar firma quien llama con la hora del servidor y repetir el cierre no cambia la firma. Disparador audit_day_closures: los cierres quedan en audit_logs. Política «Managers and admins read audit logs» de audit_logs: cada manager lee solo los cierres de su huerto; `20261224111000_reopen_day.sql`: Versión que queda de guard_day_closure(): además, un día dentro de una semana de pago cerrada no se reabre. Función nueva reopen_day(huerto, día, motivo): solo administración, con el motivo en audit_logs.
- **La vigila:** `supabase/tests/security/99_day_closure_guard.sql` «cannot reopen a closed day of own orchard», «cannot delete a closed day», «closing a day is signed by the caller with server time», «the reopening is in the audit log, with its author», «reads the audit of the closures of own orchard only»; `supabase/tests/security/99_reopen_day.sql` «cannot reopen a day whose pay week is closed»
- **Al unir:** Las dos migraciones en ese orden: la segunda sustituye la función de la primera. La pantalla para reabrir un día llegó con `62ab74c4` ([HOR-60](01-fichajes-y-horas.md#hor-60)). La segunda usa hold_pay_week_open(), de 20261224030000_pay_week_closing.sql (es de otro arreglo, `cce9b50b`, [NOM-16](03-nomina-y-precios.md#nom-16), [NOM-17](03-nomina-y-precios.md#nom-17)): esa va antes.
- **Cambios:** `59d97a4e`, `29484e9f`

### BDD-04

- **Fallaba:** El servidor no comprobaba a qué direcciones mandaba los avisos de los móviles.
- **Ahora:** Solo se guardan y se usan direcciones de los servicios de avisos de Google, Mozilla, Apple y Windows.
- **Archivos:** `supabase/functions/_shared/web-push.ts`, `supabase/functions/_shared/push-outbox.ts`, `supabase/functions/send-push/index.ts`
- **Base de datos:** `20261224020000_push_endpoint_hosts.sql`: Tabla push_subscriptions: función guard_push_endpoint y disparador trg_guard_push_endpoint; al insertar una fila o cambiar su dirección (endpoint) con una sesión de usuario solo acepta los servicios de avisos conocidos. Las filas que ya estaban no se tocan y se pueden silenciar o borrar.
- **La vigila:** `supabase/tests/security/98_push_outbox.sql` «cannot register an unknown push server», «cannot repoint an existing subscription», «cannot insert the address»; `supabase/functions/_shared/web-push.test.ts` «refuses %s without contacting it», «the test sink is only reachable when the server is configured for it», «never follows a redirect (it could lead to an internal address)»; `supabase/functions/_shared/push-outbox.test.ts` «an address that is not a push service is neither contacted again nor deleted»; `supabase/functions/tests/send_push_test.ts` «an address that is not a push service is never called, and does not stop the rest»
- **Al unir:** La lista de servicios está en dos sitios y tiene que ser igual: guard_push_endpoint en la base y PUSH_HOSTS en supabase/functions/_shared/web-push.ts. send-push necesita dbFailure de _shared/errors.ts, creado en `fe48949a` ([ENV-07](04-sin-senal-y-envios.md#env-07), [NOM-15](03-nomina-y-precios.md#nom-15)). PUSH_TEST_HOST es solo para las pruebas (scripts/ci/local-stack.sh y scripts/dev-edge-runtime.sh).
- **Cambios:** `ecc18099`, `5d8f75b6`

### BDD-05

- **Fallaba:** La revisión de descansos y salario mínimo del servidor solo leía las primeras mil cubetas del día, y con cuadrillas grandes daba avisos falsos.
- **Ahora:** Lee todas las cubetas y todos los turnos del día.
- **Archivos:** `supabase/functions/check-compliance/index.ts`, `supabase/functions/_shared/fetch-after.ts`
- **Base de datos:** no cambia
- **La vigila:** `supabase/functions/tests/insights_test.ts` «check-compliance: counts every bucket of a large crew (more than 1000)»
- **Al unir:** Las cubetas se leen con fetch-after.ts (`aef66cf9`), que no repite ninguna aunque entren más mientras tanto. Ninguna pantalla usa todavía esta función (decisión 14 del registro de la revisión).
- **Cambios:** `2a0ac53d`, `aef66cf9`

### BDD-06

- **Fallaba:** Una cuenta sin huerto asignado pasaba algunos controles pensados para un huerto.
- **Ahora:** Sin huerto asignado, un manager o alguien de campo no puede ver quién está presente, y un manager no puede colocar a otras personas en un huerto. Administración y RR. HH. sí pueden las dos cosas, y nómina puede ver la presencia, porque trabajan para toda la empresa.
- **Archivos:** ninguno de la app
- **Base de datos:** `20261224035000_attendance_deletes_and_no_orchard.sql`: Funciones presence_today y guard_user_changes: sin huerto asignado se rechaza; `20261224100000_manager_unlinks_own_orchard_only.sql`: Vuelve a definir guard_user_changes con esa misma regla: es la versión que queda.
- **La vigila:** `supabase/tests/security/99_deletes_and_no_orchard.sql` «without orchard: cannot see who is present in one», «without orchard: cannot put someone in an orchard»
- **Cambios:** `d2b524b2`, `436a0ed5`

### BDD-07

- **Fallaba:** Guardar sobre algo que otra persona acababa de cambiar no contestaba nunca y dejaba ocupado el servidor.
- **Ahora:** El servidor contesta en el acto que hubo un cambio, y se vuelve a mirar antes de guardar.
- **Archivos:** `supabase/functions/_shared/attendance-shifts.ts`
- **Base de datos:** `20261224036000_shift_changed_without_retry_loop.sql`: check_in_from_other_orchard() contesta PT409 (un 409) cuando el turno ha cambiado, en vez de 40001; `20261224037000_version_conflicts_without_retry_loop.sql`: bump_version() y check_optimistic_lock() contestan PT409 (un 409) cuando la versión enviada es vieja, en vez de 40001.
- **La vigila:** `supabase/functions/_shared/attendance-shifts.test.ts` «looks again and checks in, instead of sending the phone away»; `supabase/tests/security/99_attendance_rotation.sql` «never closes a shift that started later»; `supabase/tests/security/99_deletes_and_no_orchard.sql` «no function of ours raises 40001», «an outdated version answers 409 once»
- **Al unir:** attendance-shifts.ts espera el PT409 de `20261224036000`: van juntos. Esa migración cambia check_in_from_other_orchard(), que crea `20261224031000` ([HOR-07](01-fichajes-y-horas.md#hor-07), [HOR-08](01-fichajes-y-horas.md#hor-08), [HOR-09](01-fichajes-y-horas.md#hor-09)…) (`5089fe98`, [HOR-07](01-fichajes-y-horas.md#hor-07), [HOR-08](01-fichajes-y-horas.md#hor-08), [HOR-09](01-fichajes-y-horas.md#hor-09)…) y va antes. Ninguna función nueva de la base debe lanzar 40001.
- **Cambios:** `ed42a09a`, `e50164a3`

### BDD-08

- **Fallaba:** Cuando el servidor rechazaba algo, lo decía con un texto técnico.
- **Ahora:** Dice en una frase qué está mal. Los rechazos por permisos siguen llevando el texto de la base a propósito, porque la app los reconoce por esas palabras.
- **Archivos:** `supabase/functions/_shared/errors.ts`, `supabase/functions/_shared/security.ts`, `supabase/functions/record-bucket/index.ts`
- **Base de datos:** no cambia
- **La vigila:** `supabase/functions/tests/unavailable_test.ts` «errorResponse: a refusal says what is wrong without the tables of the database»; `supabase/functions/tests/record_bucket_test.ts` «batch: a badge the database cannot even look up is rejected, not retried for ever; the reason is one sentence»
- **Al unir:** En security.ts va también el tope de 500 letras del motivo de una corrección de horas (correctionReason): antes solo lo tenía la corrección de varios fichajes a la vez.
- **Cambios:** `72686ca7`

### BDD-09

- **Fallaba:** Un apunte con un dato raro hacía que se perdieran también los demás que se enviaban con él al registro de auditoría.
- **Ahora:** Cada apunte se limpia o se recorta por separado, y los demás se guardan igual.
- **Archivos:** `supabase/functions/submit-audit-log/index.ts`, `supabase/functions/_shared/security.ts`
- **Base de datos:** no cambia
- **La vigila:** `supabase/functions/tests/submit_audit_log_test.ts` «submit-audit-log records the caller, not the body»
- **Al unir:** Los casos están dentro de esa única prueba (eft_cut_emoji, eft_no_email, eft_huge, eft_odd_keys, eft_odd_fields).
- **Cambios:** `fc705bb4`, `448b52e7`

### BDD-10

- **Fallaba:** La revisión de cumplimiento daba por bueno un día pagado por debajo de la tarifa del contrato.
- **Ahora:** Compara con el mismo mínimo que la nómina: el legal, el de la empresa o el del contrato, el más alto. A quien lleva un equipo, que no puede leer contratos, le compara solo con los dos primeros.
- **Archivos:** `supabase/functions/_shared/min-wage.ts`, `supabase/functions/_shared/payroll-calc.ts`, `supabase/functions/check-compliance/index.ts`
- **Base de datos:** `20261224091000_keep_past_pay_rates.sql`: Hace falta y es de otro arreglo (`b0bf1ecd`, [NOM-06](03-nomina-y-precios.md#nom-06), [NOM-07](03-nomina-y-precios.md#nom-07), [NOM-10](03-nomina-y-precios.md#nom-10)…): columnas nuevas harvest_settings.min_wage_history y contracts.hourly_rate_history, con el mínimo y la tarifa de cada día anterior, que lee min-wage.ts.
- **La vigila:** `supabase/functions/_shared/min-wage.test.ts` «the highest of the company, or the rate of the contract on the days it covers», «fails when the contracts cannot be read, instead of paying the minimum in silence»; `supabase/functions/tests/insights_test.ts` «check-compliance: the rate of the contract is the minimum, for whoever can read it»
- **Al unir:** min-wage.ts es nuevo y lo usan la nómina, el cierre de semana y esta revisión; lee las tarifas anteriores de la migración `20261224091000`. Ninguna pantalla usa todavía la revisión.
- **Cambios:** `daa49c09`

### BDD-11

- **Fallaba:** Los ajustes de un huerto, con el salario mínimo y los anteriores, no estaban protegidos contra el borrado.
- **Ahora:** Solo administración puede borrarlos.
- **Archivos:** ninguno de la app
- **Base de datos:** `20261224092000_past_rates_repair.sql`: Política restrictiva «Only admins delete settings» en harvest_settings.
- **La vigila:** `supabase/tests/security/99_money_limits_min_wage.sql` «cannot delete the settings row to write the minimum wage again», «an admin can delete it»
- **Cambios:** `967b95a1`

### BDD-12

- **Fallaba:** Si se cambiaba o se borraba una cubeta ya guardada, no quedaba apuntado quién lo había hecho ni por qué.
- **Ahora:** Una cuenta solo puede cambiarla con «Corregir cubetas», que pide un motivo, y cualquier cambio o borrado deja en el «Registro de auditoría» lo que había, lo que queda y quién lo hizo.
- **Archivos:** `src/components/AuditLogViewer.tsx`
- **Base de datos:** `20261224120000_bucket_corrections.sql`: Disparador nuevo audit_bucket_records (función audit_bucket_change) en bucket_records: al cambiar o borrar guarda una línea en audit_logs con antes, después, quién y motivo, y si no puede guardarla el cambio no se hace; las cubetas nuevas no dejan línea. Se quitan las políticas «Managers correct bucket records» y «Managers delete bucket records», y las cuentas de la app pierden el permiso de cambiar, borrar o vaciar bucket_records.
- **La vigila:** `supabase/tests/security/99_bucket_corrections.sql` «cannot move a bucket by hand», «cannot delete a bucket by hand», «one audit row with before, after, who and why», «each correction of the same bucket has its own audit row», «a change and a deletion made straight in the database leave their trace, the scan itself does not»
- **Al unir:** Si la otra versión cambia o borra filas de bucket_records directamente desde la app, eso dará error: tiene que pasar por correct_buckets. Las pruebas 10_pay_data.sql, 99_bucket_uploader.sql y 99_rls_matrix.sql ya esperan ese rechazo: coger las de aquí. En AuditLogViewer.tsx este arreglo solo añade las cubetas al filtro por tabla.
- **Cambios:** `6a9844dd`, `33bdc8de`
