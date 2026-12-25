# Lista de arreglos de la revisión, para unir las dos versiones

**Rama:** `claude/revision-continua`, que sale de `main` `1a0d611f`. No está unida a `main` ni publicada.

La versión del PC lleva los arreglos de noviembre y una limpieza, y las dos cambian 415 archivos iguales. Aquí está lo que arregla
esta rama, por zona: qué fallaba, qué archivos toca, qué cambia en la base de datos y qué prueba lo vigila.

Los puestos van con el nombre que tienen en el código: «manager» es quien la app en español llama «Encargado», y «runner», «Corredor».
Las pantallas y los botones, con su nombre en español.

Son 546 arreglos en 568 archivos, con 45 migraciones nuevas. Respecto a `main`, y sin contar esta lista ni el
registro de la revisión, la rama cambia 881 archivos, añade 373 y retira 103.

- [Cómo usarla al unir](#cómo-usarla-al-unir)
- [Arreglos por zona](#arreglos-por-zona), [índice por archivo](2026-12-25-lista-de-arreglos/por-archivo.md) e [índice de
  pruebas](2026-12-25-lista-de-arreglos/por-prueba.md)
- [Base de datos](#base-de-datos)
- [Lo que no se une a mano](#lo-que-no-se-une-a-mano)
- [Archivos con más arreglos dentro](#archivos-con-más-arreglos-dentro)
- [Archivos que esta rama retira](#archivos-que-esta-rama-retira)
- [Arreglos sin prueba propia](#arreglos-sin-prueba-propia)
- [Encontrado y sin arreglar](#encontrado-y-sin-arreglar)
- [Los 16 flujos entre puestos](#los-16-flujos-entre-puestos)
- [Comprobar la unión](#comprobar-la-unión)

## Cómo usarla al unir

1. **Empezar por la base de datos.** Es lo único que se puede perder sin que git avise: ver [la tabla de lo que se
   pisa](#lo-que-ya-existía-y-esta-rama-define-otra-vez).
2. **En cada archivo que cambien las dos**, buscarlo en el [índice por archivo](2026-12-25-lista-de-arreglos/por-archivo.md) o, si es una
   prueba, en el [índice de pruebas](2026-12-25-lista-de-arreglos/por-prueba.md). Dicen qué arreglos lleva dentro; esos son los que hay que
   conservar. Entre los dos están todos los archivos que cambia la rama, menos esta lista y el registro de la revisión.
3. **Pasar todas las pruebas.** Cada arreglo nombra la prueba que lo vigila: si se pierde al unir, esa prueba falla.
4. **Mirar a mano los 21 que no tienen prueba propia.** Están en [su lista](#arreglos-sin-prueba-propia).
5. **Repetir los 16 flujos** entre puestos.

## Arreglos por zona

| Zona | Arreglos | Con cambios en la base | Sin prueba propia |
|---|---|---|---|
| [Fichajes y horas](2026-12-25-lista-de-arreglos/01-fichajes-y-horas.md) | 66 | 20 | 0 |
| [Personas, contratos y RR. HH.](2026-12-25-lista-de-arreglos/02-personas-y-contratos.md) | 56 | 10 | 3 |
| [Nómina, precios y exportaciones](2026-12-25-lista-de-arreglos/03-nomina-y-precios.md) | 57 | 17 | 1 |
| [Trabajo sin señal y envíos](2026-12-25-lista-de-arreglos/04-sin-senal-y-envios.md) | 38 | 2 | 0 |
| [Escáner, cubetas y pantalla del runner](2026-12-25-lista-de-arreglos/05-escaner-y-cubetas.md) | 33 | 6 | 0 |
| [Bins, transporte y flota](2026-12-25-lista-de-arreglos/06-bins-y-transporte.md) | 23 | 4 | 0 |
| [Calidad](2026-12-25-lista-de-arreglos/07-calidad.md) | 14 | 1 | 0 |
| [Entrada, sesión y código de dos pasos](2026-12-25-lista-de-arreglos/08-entrada-y-sesion.md) | 25 | 2 | 0 |
| [Cuentas, invitaciones y alta de la empresa](2026-12-25-lista-de-arreglos/09-cuentas-e-invitaciones.md) | 19 | 10 | 1 |
| [Permisos de la base y funciones del servidor](2026-12-25-lista-de-arreglos/10-permisos-y-servidor.md) | 12 | 9 | 0 |
| [Chat, avisos y notificaciones](2026-12-25-lista-de-arreglos/11-chat-y-avisos.md) | 31 | 3 | 2 |
| [Panel del manager, mapa e informes](2026-12-25-lista-de-arreglos/12-panel-mapa-e-informes.md) | 62 | 1 | 2 |
| [Huertos, temporadas, bloques y filas](2026-12-25-lista-de-arreglos/13-huertos-y-temporadas.md) | 19 | 4 | 1 |
| [Textos, idiomas y accesibilidad](2026-12-25-lista-de-arreglos/14-textos-e-idiomas.md) | 47 | 2 | 5 |
| [Arranque, peso, versión nueva y Android](2026-12-25-lista-de-arreglos/15-arranque-y-android.md) | 14 | 0 | 2 |
| [Privacidad y protección de la página](2026-12-25-lista-de-arreglos/16-privacidad.md) | 14 | 0 | 0 |
| [Copias, puesta en marcha y herramientas](2026-12-25-lista-de-arreglos/17-puesta-en-marcha.md) | 16 | 1 | 4 |

## Base de datos

### Lo que ya existía y esta rama define otra vez

Las migraciones se aplican por orden de número, y vale la última que define cada cosa. Las de esta rama llevan número de diciembre: van
detrás de las de noviembre. Si la versión del PC también cambió algo de esta tabla, **el arreglo de noviembre desaparece al
aplicarlas, sin conflicto y sin error**. La tabla sale de comparar la base de `main` antes y después de las 45 migraciones.

Si algo está en las dos, hay que escribir una migración nueva, con número posterior a todas, que junte los dos cambios. Las que ya
existen no se editan.

| Lo que ya existía | Qué le pasa | Última definición en `main` | La que vale ahora |
|---|---|---|---|
| Función `audit_logs_server_time` | Cambia | `20261013102000` | `20261224012000` |
| Función `block_closed_pay_week_attendance` | Cambia | `20261012040000` | `20261224030000` |
| Función `block_closed_pay_week_buckets` | Cambia | `20261012040000` | `20261224030000` |
| Función `bump_version` | Cambia | `20260101000000` | `20261224037000` |
| Función `check_in_picker` | Cambia | `20260415000000` | `20261224011000` |
| Función `check_optimistic_lock` | Cambia | `2026021703` | `20261224037000` |
| Función `check_out_picker` | Cambia | `20260415000001` | `20261224011000` |
| Función `clear_timesheet_approval_on_correction` | Cambia | `20261023012000` | `20261224010000` |
| Función `guard_picker_team_changes` | Cambia | `20261016000000` | `20261224100000` |
| Función `guard_user_changes` | Cambia | `20261023040000` | `20261224100000` |
| Función `harvest_seasons_after_status` | Cambia | `20261024010000` | `20261224083000` |
| Función `presence_today` | Cambia | `20261027070000` | `20261224035000` |
| Función `push_on_transport_request` | Cambia | `20261023060000` | `20261224060000` |
| Función `register_push_subscription` | Cambia | `20261023060000` | `20261224015000` |
| Función `review_timesheet` | Cambia y pide un dato más: la versión de la hoja que se vio. La llama `approve-timesheet` | `20261023012000` | `20261224070000` |
| Función `set_bucket_variety` | Cambia | `20261024011000` | `20261224082000` |
| Función `set_conversation_muted` | Cambia | `20261023050000` | `20261224015000` |
| Función `update_conversation` | Cambia | `20261023050000` | `20261224015000` |
| Función `check_registration` | Se retira. La sustituye `check_invitation(text)`, que pide el enlace | `20261023040000` | `20261224045000` |
| Permiso `Admin and HR manage invitations` en `allowed_registrations` | Cambia | `20261023040000` | `20261224022000` |
| Permiso `Managers and admins read audit logs` en `audit_logs` | Cambia | `20261027070000` | `20261224013000` |
| Permiso `Managers correct bucket records` en `bucket_records` | Se retira | `20261013101000` | `20261224120000` |
| Permiso `Managers delete bucket records` en `bucket_records` | Se retira | `20261013101000` | `20261224120000` |
| Permiso `Public check registration` en `allowed_registrations` | Se retira | `20261013060000` | `20261224045000` |
| Regla `daily_attendance_picker_id_fkey` en `daily_attendance` | Ya no se borran los turnos al borrar a la persona: no deja borrarla | — | `20261224016000` |
| Regla `hr_documents_picker_id_fkey` en `hr_documents` | Lo mismo con sus documentos | — | `20261224016000` |
| Regla `leave_requests_picker_id_fkey` en `leave_requests` | Lo mismo con sus permisos | — | `20261224016000` |
| Derechos de `allowed_registrations` | Se lee y se escribe columna a columna: el enlace de una invitación no lo puede leer nadie | — | `20261224045000` |
| Derechos de `bucket_records` | Cambiar o borrar cubetas directamente queda cerrado: se hace con `correct_buckets()` | — | `20261224120000` |

Lo demás que crea esta rama tiene nombre nuevo. Si la versión del PC creó algo con el mismo nombre, depende de qué sea:

- **Funciones, disparadores, permisos, reglas y las tablas `pay_week_locks` y `picker_team_changes`:** vale lo de esta rama, o la
  migración se para con un error. La excepción es una función con el mismo nombre que pide otros datos: quedan las dos, no sale
  ningún error y la app puede no saber a cuál llamar.
- **Columnas, índices y las tablas `pay_week_snapshots` y `picker_released_codes`:** se queda lo del PC, aunque sea distinto, y no sale
  ningún error.

Por eso lo primero, cuando estén las dos subidas, es buscar los nombres que definen ambas.

Los choques de versión contestan ahora `PT409`, no `40001`: quien busque `40001` deja de encontrarlo.

### Las 45 migraciones

| Migración | Qué cambia | Dónde |
|---|---|---|
| `20261224010000` | Quién firma una hoja de horas lo decide el servidor: solo nómina, administración o el manager del huerto aprueban o rechazan, con su propia firma. | `daily_attendance` |
| `20261224011000` | Dar de baja a una persona en RR. HH. cierra también su cuenta. **Al aplicarla cierra las cuentas de quien ya constaba de baja: contarlas antes.** | `pickers`, `users` |
| `20261224012000` | El autor de cada apunte de auditoría lo pone el servidor, no el móvil. | `audit_logs` |
| `20261224013000` | Un día cerrado solo lo reabre administración, y queda en la auditoría. | `day_closures` |
| `20261224014000` | RR. HH. no puede dar de baja a un admin, y siempre queda al menos un admin activo. | `users` |
| `20261224015000` | Tres funciones que se saltaban el código de dos pasos ahora lo piden (avisos del móvil y grupos del chat). | funciones |
| `20261224016000` | Borrar a una persona ya no borra sus fichajes, permisos ni documentos: la base lo rechaza y hay que archivarla. | `daily_attendance`, `leave_requests`, `hr_documents` |
| `20261224017000` | En el chat, la hora, el «leído» y quién crea un grupo los pone el servidor. | `chat_messages`, `conversations` |
| `20261224018000` | Archivar o restaurar un huerto es solo de administración. | `orchards` |
| `20261224019000` | No se ficha a quien ya está de baja; lo trabajado antes de la baja sí entra. | `daily_attendance` |
| `20261224020000` | Los avisos del móvil solo se mandan a servidores de avisos conocidos. | `push_subscriptions` |
| `20261224021000` | Una cubeta guarda quién la subió y no puede llevar una hora futura. | `bucket_records` (columna `uploaded_by`) |
| `20261224022000` | Las invitaciones de administración solo las ve y las toca administración. | `allowed_registrations` |
| `20261224030000` | Cerrar la semana de pago bloquea primero y calcula después: nada entra entre medias. | tabla nueva `pay_week_locks`, `piece_rates` |
| `20261224031000` | Pasar a alguien de un huerto a otro cierra un turno y abre el otro a la vez. | `daily_attendance` (columna `check_out_provisional`) |
| `20261224032000` | Tampoco se puede pasar un turno a quien ya está de baja. | `daily_attendance`, `pickers` |
| `20261224033000` | Corrige la 010000: un manager sin huerto no revisa horas, y el motivo de una corrección no se reescribe con la firma de otra persona. | `daily_attendance` |
| `20261224034000` | Corrige la 011000: quien RR. HH. da de baja se queda como lo dejó RR. HH., y sus cubetas atrasadas entran. | `pickers` |
| `20261224035000` | Borrar un turno es solo de administración, y una cuenta sin huerto asignado ya no se cuela en las comprobaciones. | `daily_attendance`, `users` |
| `20261224036000` | «El turno ha cambiado» contesta a la primera en vez de dejar la petición dando vueltas. | funciones |
| `20261224037000` | Lo mismo para «otra persona lo cambió antes». | funciones |
| `20261224040000` | Administración puede quitar el código de dos pasos a quien perdió el móvil. | función nueva |
| `20261224045000` | Las invitaciones van con un enlace de un solo uso. **Las que estén pendientes necesitan un enlace nuevo.** | `allowed_registrations`, `auth.users` |
| `20261224046000` | Terminar el alta con el enlace en una cuenta que ya existía exige haber entrado con su contraseña. | función |
| `20261224060000` | Una petición de transporte avisa al manager cuando el huerto no tiene a nadie en logística. | función de avisos |
| `20261224061000` | Un bin guarda cuándo cambió de estado y cuándo empezó a llenarse. | `bins` (columnas `status_at`, `fill_started_at`) |
| `20261224062000` | Arregla los datos de quien ya estaba de baja al aplicar la 011000. | `pickers` (solo datos) |
| `20261224070000` | Se aprueba la hoja que se vio: si cambió mientras tanto, no se aprueba. La función pide un dato más. | `review_timesheet` |
| `20261224071000` | El alta de una instalación nueva crea una sola empresa, aunque lleguen dos a la vez. | función nueva |
| `20261224080000` | Dos personas no pueden tener el mismo código cambiando solo mayúsculas o espacios. | `pickers` |
| `20261224081000` | Una inspección de calidad guarda cuándo se hizo, no solo cuándo llegó. | `qc_inspections` (columna `inspected_at`) |
| `20261224082000` | La variedad de una cubeta sale de la temporada en que se escaneó. | `bucket_records`, `harvest_seasons` (columna `activated_at`) |
| `20261224083000` | Al abrir una temporada, las filas asignadas del año anterior dejan de valer. | `harvest_seasons`, `row_assignments` |
| `20261224090000` | Tope a los precios y tarifas imposibles, y el mínimo por hora solo lo cambian RR. HH., nómina o administración. | `piece_rates`, `harvest_settings`, `contracts` |
| `20261224091000` | El mínimo y la tarifa de cada contrato recuerdan hasta qué día valió cada uno. | `harvest_settings` (columna `min_wage_history`), `contracts` (columna `hourly_rate_history`) |
| `20261224092000` | Corrige la 091000: las tarifas imposibles no se recuerdan, y los ajustes solo los borra administración. | `harvest_settings`, `contracts` |
| `20261224100000` | Un manager solo saca o archiva a gente de su propio huerto. | `users`, `pickers` |
| `20261224101000` | Quien cambia de equipo sale de la fila del equipo anterior. | `pickers`, `row_assignments` |
| `20261224110000` | Guarda de qué equipo era cada persona en cada momento, para aceptar fichajes hechos sin señal antes del cambio. | tabla nueva `picker_team_changes` |
| `20261224111000` | Administración puede reabrir un día cerrado, con motivo, y nunca dentro de una semana de pago cerrada. | `day_closures`, función nueva |
| `20261224120000` | Mover, quitar o devolver cubetas apuntadas a quien no era, con motivo y auditoría. Es la única vía: el cambio directo queda cerrado. | `bucket_records`, funciones nuevas |
| `20261224121000` | Cuenta las cubetas ya recogidas a las que afecta un cambio de precio o de variedad. | funciones nuevas |
| `20261224122000` | Volver a cerrar una semana guarda el cierre anterior y dice la diferencia por persona. | tabla nueva `pay_week_snapshots` |
| `20261224123000` | Guarda quién tuvo cada código de pegatina y hasta cuándo, para las cubetas que esperan en un móvil. | tabla nueva `picker_released_codes` |
| `20261224124000` | Dos altas a la vez con el mismo código: la segunda se rechaza. | `pickers` |

### Orden al aplicarla

Primero las migraciones, después las funciones del servidor y al final la app. Estas funciones leen o llaman a algo que crean las
migraciones nuevas, y sin ellas no hacen su trabajo:

| Función del servidor | Migraciones que necesita | Sin ellas |
|---|---|---|
| `record-bucket` | `20261224123000` | Los móviles guardan las cubetas y no pueden enviarlas |
| `manage-attendance` | `20261224031000`, `20261224036000`, `20261224110000` | No se puede fichar |
| `approve-timesheet` | `20261224070000` | No se pueden aprobar las hojas de horas |
| `calculate-payroll` y `check-compliance` | `20261224091000` | La nómina da error |
| `close-pay-week` | `20261224030000`, `20261224091000`, `20261224122000` | No se puede cerrar la semana de pago |
| `provision-orchard` | `20261224071000` | El alta de la primera empresa no termina |
| `manage-admin` | `20261224040000` | No se puede quitar el código de dos pasos a quien perdió el móvil |

## Lo que no se une a mano

Se generan o tienen que ser iguales en dos sitios. Unirlos línea a línea da resultados que parecen buenos y no lo son.

| Archivo | Qué hacer |
|---|---|
| `src/services/harvestMetrics/pay.ts` y `supabase/functions/_shared/pay-rules.ts` | Son las reglas de la paga, iguales en los dos. Unir uno y copiar el cambio al otro; `pay-parity.test.ts` lo comprueba |
| `src/types/database.types.ts` | Volver a generarlo desde la base con todas las migraciones aplicadas |
| `package-lock.json` | Unir `package.json` y ejecutar `npm install` |
| Textos (`src/i18n/locales/{en,es,fr}`) | Cada texto va en los tres idiomas; `npm run i18n:check` dice cuál falta. En cada página de oficina, `src/i18n/office.ts` se importa el primero |
| Iconos (`src/assets/fonts`) | Si la unión usa un icono nuevo, `npm run icons:build`; `npm run icons:check` avisa |
| `perf-budget.json` | Son topes de peso. Quedarse con el más alto de los dos, medir con `npm run perf:budget` y ajustar |
| `scripts/i18n/hardcoded-baseline.json` | Textos sueltos que se toleran. Quedarse con el número más bajo de cada archivo |

## Archivos con más arreglos dentro

Son los que hay que unir con más cuidado.

| Archivo | Arreglos dentro |
|---|---|
| `src/stores/storeSync.ts` | 28 |
| `src/components/views/hhrr/ContractsTab.tsx` | 16 |
| `src/components/views/manager/TimesheetEditor.tsx` | 16 |
| `src/context/AuthContext.tsx` | 16 |
| `supabase/functions/manage-attendance/index.ts` | 16 |
| `src/hooks/useRunnerData.ts` | 15 |
| `src/services/hhrr.service.ts` | 15 |
| `src/context/auth/useAuthLifecycle.ts` | 13 |
| `src/components/views/hhrr/DocumentsTab.tsx` | 12 |
| `src/context/MessagingContext.tsx` | 12 |
| `src/services/harvestMetrics/pay.ts` | 12 |
| `supabase/functions/_shared/attendance-shifts.ts` | 12 |
| `supabase/functions/_shared/pay-rules.ts` | 12 |
| `supabase/functions/_shared/security.ts` | 12 |
| `src/components/common/UnifiedMessagingView.tsx` | 11 |
| `src/components/views/runner/LogisticsView.tsx` | 11 |
| `src/context/auth/authActions.ts` | 11 |
| `src/pages/Payroll.tsx` | 11 |
| `src/utils/weeklyReportExport.ts` | 11 |
| `src/components/AuditLogViewer.tsx` | 10 |
| `src/components/views/manager/DashboardView.tsx` | 10 |
| `src/hooks/useAttendance.ts` | 10 |
| `src/pages/Admin.tsx` | 10 |
| `src/components/views/hhrr/EmployeesTab.tsx` | 9 |
| `src/components/views/logistics/RequestsTab.tsx` | 9 |
| `src/components/views/qc/InspectTab.tsx` | 9 |
| `src/i18n/serverErrorText.ts` | 9 |
| `src/repositories/auth-context.repository.ts` | 9 |
| `src/repositories/payroll.repository.ts` | 9 |
| `src/services/sync-queue/runQueuePass.ts` | 9 |

## Archivos que esta rama retira

Si la versión del PC cambió alguno, git preguntará. Todos se retiraron a propósito.

| Qué | Por qué |
|---|---|
| 34 archivos de las pruebas de navegador de escritorio (31 de pruebas y 3 de apoyo, en `e2e/`, menos `mobile` y `fresh-company`) y `playwright.production.config.ts` | Nadie las ejecutaba, y contra una página vacía 20 de sus 253 pruebas salían en verde. Las sustituye `e2e/mobile`. GitHub pasa solo una parte (`npm run test:e2e:smoke`); lo demás, también los 16 flujos, se pasa a mano |
| 17 pruebas de `src` (`stores/slices`, `context-types`, `useAttendance`, `useManagerActions`, `scanner-flow`…) | No probaban la app: 13 probaban una copia del código escrita dentro de la propia prueba, y 4 (`context-types`, `db`, `sync-processors/types` y `storeTypes`) solo miraban los tipos |
| `harvestMetrics/hours.ts` y `weekly.ts`, con sus pruebas | Ninguna pantalla los usaba |
| `SimulationBanner` | Un modo de prácticas que no practicaba |
| `DeadLetterQueueView` y `deadLetterQueue.types` | Una pantalla que no se abría desde ningún sitio |
| `sync-queue/retryScheduler.ts` | Su trabajo lo hacen ahora los carriles de envío (`sendLane.ts`) |
| `DayClosureButton.module.css` | La confirmación del cierre es ahora una ventana normal |
| 19 guiones y volcados de `scripts/`, 14 de `supabase/archive/` y 5 de `supabase/seeds/` | Borraban datos o eran anteriores al esquema actual |

## Arreglos sin prueba propia

| | Fallaba | Tiene que verse ahora |
|---|---|---|
| [PER-22](2026-12-25-lista-de-arreglos/02-personas-y-contratos.md#per-22) | Al pasar rápido de un mes a otro en la agenda de permisos, podía quedarse en pantalla lo de un mes que contestó tarde. | Solo cuenta lo último que se pidió. |
| [PER-42](2026-12-25-lista-de-arreglos/02-personas-y-contratos.md#per-42) | En móviles pequeños, la ventana de vincular personal dejaba el botón «Borrar», que quita la selección, fuera de la pantalla y casi no se veía la lista. | Los botones pasan a otra línea y la lista conserva una altura mínima. |
| [PER-53](2026-12-25-lista-de-arreglos/02-personas-y-contratos.md#per-53) | Dos de los botones de desvincular solo se veían al pasar el ratón, así que en un móvil no aparecían. | Ya no hace falta pasar el ratón. El de los runners sale solo en la gente de ese huerto, a propósito. El de dentro de la tarjeta de un equipo es solo para quien no es picker, y como esa lista solo trae pickers, hoy no llega a salir. |
| [NOM-15](2026-12-25-lista-de-arreglos/03-nomina-y-precios.md#nom-15) | Si no se podía leer una semana ya cerrada, la nómina enseñaba un cálculo nuevo como si fuera lo que se pagó. | La nómina no sale y se puede volver a intentar. |
| [CTA-16](2026-12-25-lista-de-arreglos/09-cuentas-e-invitaciones.md#cta-16) | En un móvil, la pestaña Usuarios de administración decía dos veces el puesto de cada persona. | Sale una sola vez. |
| [CHA-06](2026-12-25-lista-de-arreglos/11-chat-y-avisos.md#cha-06) | En un móvil pequeño, el botón de enviar del chat quedaba fuera de la pantalla. | La conversación cabe entera y el botón se ve siempre. |
| [CHA-08](2026-12-25-lista-de-arreglos/11-chat-y-avisos.md#cha-08) | Si se abría otra conversación mientras un mensaje propio aún estaba saliendo, ese mensaje se veía dentro de la otra, aunque se enviaba a la correcta. | Solo se ve en la conversación en la que se escribió. |
| [PAN-27](2026-12-25-lista-de-arreglos/12-panel-mapa-e-informes.md#pan-27) | La meta por hora de la gráfica de ritmo era la mitad de la fijada en los ajustes y bajaba cuando alguien se iba a casa. | Es la de los ajustes por cada persona que ha venido hoy. |
| [PAN-54](2026-12-25-lista-de-arreglos/12-panel-mapa-e-informes.md#pan-54) | En el código quedaba un modo de prácticas que solo ponía el cartel «datos de prueba»: ningún botón lo encendía y los datos seguían siendo los de verdad. | Se ha quitado; para practicar se usa una base de demostración aparte. |
| [HUE-06](2026-12-25-lista-de-arreglos/13-huertos-y-temporadas.md#hue-06) | En un móvil, la lista para cambiar de huerto salía cortada por la izquierda. | Se ve entera. |
| [TXT-01](2026-12-25-lista-de-arreglos/14-textos-e-idiomas.md#txt-01) | En un móvil no cabía el texto de las casillas de cada bloque en el mapa. | Cabe entero en todos los idiomas. |
| [TXT-04](2026-12-25-lista-de-arreglos/14-textos-e-idiomas.md#txt-04) | Desde que RR. HH. avisa cuando algo no se ha podido cargar, el aviso decía que salía como un guion, pero algunas cifras eran las de la última lectura. | Dice que sale un guion o el último valor leído, en los tres idiomas. |
| [TXT-18](2026-12-25-lista-de-arreglos/14-textos-e-idiomas.md#txt-18) | A pleno sol no se leían los textos grises del pase de lista, de calidad y del menú de abajo. | Llevan un gris más oscuro el pase de lista, la lista de personas de calidad y el menú de abajo. En la pantalla de inspeccionar siguen en gris claro las ayudas y los textos pequeños de los pasos. |
| [TXT-20](2026-12-25-lista-de-arreglos/14-textos-e-idiomas.md#txt-20) | En un móvil pequeño no se veía el nombre de cada persona en la lista de usuarios de administración. | El nombre tiene su propia línea. |
| [TXT-46](2026-12-25-lista-de-arreglos/14-textos-e-idiomas.md#txt-46) | El manual mandaba dar de alta a quien nadie encontraba por su ID. Si ya estaba en la app con el ID mal escrito, quedaba dos veces. | Dice que RR. HH. le corrige el ID en su ficha, y que solo se da de alta a quien es nuevo. |
| [ARR-03](2026-12-25-lista-de-arreglos/15-arranque-y-android.md#arr-03) | Al crecer la app con estos arreglos, lo que el móvil descarga para trabajar sin señal pasaba del límite de peso. | El registro de auditoría, las invitaciones, el alta de la empresa, nómina, administración y corregir cubetas, que solo funcionan con conexión, se guardan la primera vez que se abren. |
| [ARR-04](2026-12-25-lista-de-arreglos/15-arranque-y-android.md#arr-04) | La pantalla del runner descargaba al abrirse código de los envíos que aún no hacía falta. | Ese código no va en la primera carga: se pide unos cinco segundos después de abrir la app, o antes si hay algo que enviar. Así la pantalla pesa menos al abrirse, y si no se puede cargar, lo pendiente se queda en el móvil y se vuelve a intentar. |
| [HER-01](2026-12-25-lista-de-arreglos/17-puesta-en-marcha.md#her-01) | Varias piezas de terceros con las que está hecha la app tenían fallos de seguridad conocidos, alguno crítico. | Las que tenían fallos críticos están en la versión corregida, y las que aún tienen avisos están apuntadas en el registro de la revisión. |
| [HER-02](2026-12-25-lista-de-arreglos/17-puesta-en-marcha.md#her-02) | Todas las pruebas se pasaban con la hora de Nueva Zelanda, así que ninguna podía notar un fallo de un ordenador o un móvil con otra zona horaria. | Una orden aparte pasa las pruebas de la app, las de la carpeta src, como si el dispositivo estuviera en Honolulu. Las de scripts, tests y funciones del servidor solo se pasan con la hora de Nueva Zelanda. |
| [HER-04](2026-12-25-lista-de-arreglos/17-puesta-en-marcha.md#her-04) | Entre las doce de la noche y la una y media, hora de Nueva Zelanda, no se podían cargar los datos de ejemplo del día. | Se cargan a cualquier hora. |
| [HER-05](2026-12-25-lista-de-arreglos/17-puesta-en-marcha.md#her-05) | El guion que prepara la invitación de la primera persona que lleva el huerto, en una instalación nueva, fallaba siempre. | Crea la invitación y devuelve su enlace de un solo uso, y repetirlo hace un enlace nuevo. |

## Encontrado y sin arreglar

El código se paró el 25 de diciembre. Estos 147 puntos están comprobados en el código de esta rama y no se han tocado. Los
de permisos se cuentan sin detalle, porque el repositorio es público.

### Lo primero

| | Qué pasa | Dónde | Arreglo |
|---|---|---|---|
| P01 | En la app de Android, exportar la nómina, el informe semanal o el registro de auditoría dice «descargado» y no guarda nada. Estaba arreglado y un cambio posterior de esta misma rama lo deshizo. | `src/utils/saveFile.ts`, `src/utils/openWhenReady.ts` | Que los dos pregunten solo si es la app instalada (`Capacitor.isNativePlatform()`), no si además tiene lector de códigos |
| P02 | Con un cambio rechazado en el móvil deja de verse el aviso de que esperan cubetas de otra persona. Lo trajo la última tanda de esta rama. | `src/components/common/SyncStatusMonitor.tsx` | Enseñar los dos avisos, también en la pantalla de entrada |
| P03 | Una cubeta de otra persona que el servidor rechaza por el huerto le sale al manager como rechazada, aunque luego se guarda y se paga. Si nómina la paga a mano, se paga dos veces. | `supabase/functions/record-bucket/index.ts` | No avisar de ese rechazo cuando quien envía no es quien la escaneó |
| P04 | Nadie puede cambiar en la app el salario mínimo de la empresa: el campo está en los ajustes del manager, y los puestos que tienen permiso (administración, RR. HH. y nómina) no entran ahí. | `src/hooks/useSettings.ts`, `src/components/views/manager/SettingsView.tsx` | Poner ese campo en la pantalla de nómina o en la de administración |

### Lo que no llega solo a la otra persona

| | Qué pasa | Dónde | Arreglo |
|---|---|---|---|
| P05 | Flujo 8. Cuando alguien te escribe por primera vez, sube el número de mensajes sin leer, pero la conversación tarda hasta un minuto en salir en tu lista, o hasta que cambias de pestaña. Quien la empieza lee mientras «Aún no hay conversaciones», y el aviso que sale con la app en segundo plano no dice quién escribe. | `src/context/useMessagingRealtime.ts`, `src/components/common/UnifiedMessagingView.tsx` | Volver a leer las conversaciones si llega un mensaje de una que no está en la lista, y añadirla a la de quien la empieza |
| P06 | Flujo 9. Una ausencia apuntada por RR. HH. no sale en el pase de lista ni en Equipos con la pantalla abierta: hay que recargar, o volver a entrar pasados 5 minutos. | `src/hooks/useLeave.ts` | Volver a leer los permisos al volver a la ventana y cada pocos minutos |
| P07 | Flujo 13. Si administración cierra una cuenta con la lista de RR. HH. abierta, ahí sigue como activa hasta recargar o guardar algo. | `src/hooks/useHHRR.ts` | Volver a leer la lista al volver a la ventana |
| P08 | Flujo 15. Con Equipos abierto, el manager sigue viendo el nombre antiguo de una persona. Se corrige al volver a la ventana o al recargar. | `src/stores/storeSync.ts` | Que el repaso de cada minuto que ya hace el runner sirva también para el manager |
| P09 | Si el manager ficha a alguien, el pase de lista abierto del team leader le sigue diciendo «Sin fichar», aunque el número de presentes de su inicio sí cambia. | `src/hooks/useAttendance.ts` | Activar también para el team leader el refresco en directo que ya tiene el manager |
| P10 | Si RR. HH. pasa a alguien a otro equipo, el nuevo team leader no lo ve en su inicio ni en su equipo hasta que bloquea y desbloquea el móvil. Visto en el código, sin probar. | `src/stores/storeSync.ts` (`refreshChangedPeople`), `src/repositories/store-sync.repository.ts` (`getPeopleChangedSince`) | Que el repaso de cada minuto sirva también para el team leader y traiga además el equipo de cada persona: hoy solo pide nombre, ID y fila |
| P11 | Si cambia el mapa de filas o la variedad de una fila, un móvil que estaba bloqueado sigue con lo anterior al desbloquearlo. La paga no cambia. | `src/stores/storeSync.ts` | Volver a leer los bloques también al desbloquear |
| P12 | Una semana ya terminada, abierta en Nómina, no cambia sola si alguien corrige horas o cubetas en otro ordenador: hay que leerla otra vez. La semana en curso sí se vuelve a leer sola, como mucho una vez por minuto. | `src/hooks/usePayroll.ts` | Volver a leer también las semanas terminadas al volver a la ventana |

### Móvil y envíos

| | Qué pasa | Dónde | Arreglo |
|---|---|---|---|
| P13 | Si quien entra es de administración con otro huerto, o sin huerto, el móvil reenvía sin fin una cubeta que el servidor ya rechazó para siempre. | `src/services/sync-queue/queueOwner.ts`, `supabase/functions/record-bucket/index.ts` | No repetir los rechazos de administración y avisar con el huerto de la cubeta. Los dos cambios van juntos |
| P14 | Sale «Todo enviado» cuando un fichaje de hace menos de 10 segundos sigue en el móvil. | `src/components/common/SyncStatusMonitor.tsx` | No decirlo mientras quede algo recién apuntado |
| P15 | Lo que el servidor rechazó se anuncia como enviado. Al cerrar sesión se pide esperar a que salga, y solo no va a salir. | `src/services/pendingWork.service.ts`, `src/components/common/SyncStatusMonitor.tsx` | Contar aparte lo rechazado |
| P16 | Cerrar sesión borra sin preguntar las cubetas rechazadas, también las de quien usó el móvil antes, y ya no se pueden volver a enviar. El manager las conserva 7 días en su aviso. | `src/services/pendingWork.service.ts`, `src/services/sharedDevice.ts` | Contar como trabajo sin enviar las que aún se pueden reintentar |
| P17 | Al entrar salen enseguida las cubetas, pero no lo demás que espera (fichajes, cambios): puede tardar hasta 5 minutos, o hasta desbloquear el móvil. | `src/components/common/HarvestSyncBridge.tsx` | Enviarlo todo al entrar |
| P18 | Con una foto subiendo despacio, «Enviar ahora» y «Reintentar» siguen ocupados hasta que termina, aunque lo demás ya haya salido. | `src/services/sync.service.ts` | No esperar a la foto para soltar el botón |
| P19 | En un móvil compartido, la cubeta de otra persona cuyo huerto es otro le sale a quien entra como «En este móvil nadie tiene su ID». | `src/hooks/useRunnerData.ts` | No contar las que esperan a otra persona |
| P20 | En un móvil compartido, el pase de lista cuenta también los fichajes sin enviar de otra persona. Visto en el código, sin probar. | `src/services/rollCall.service.ts` | Mirar de quién es cada uno |
| P21 | Si se quita del huerto a alguien con una salida sin enviar, la baja puede llegar antes que la salida. Visto en el código, sin probar. | `src/services/sync-queue/orderGroup.ts` | Poner la baja en la misma cola de esa persona |
| P22 | Si la base del móvil se queda colgada al guardar, el envío de cubetas espera sin límite. Visto en el código, sin probar. | `src/services/offline.service.ts` (`whenAllWritten`), `src/services/bucket-upload.service.ts` | Un tiempo máximo, dejando fuera de ese envío las cubetas a medio guardar: si salieran y luego el móvil dijera «no guardado», se escanearían otra vez y se pagarían dos veces |
| P23 | Al tocar un aviso del móvil se abre el inicio de tu puesto, no el mensaje, el turno o el pedido del que habla. Si ya estabas ahí, no pasa nada. | `supabase/functions/_shared/push-outbox.ts`, `src/utils/notificationOpen.ts` | Guardar con cada aviso la pantalla que le toca |
| P24 | El aviso de hoja de horas rechazada enseña el nombre y el motivo con la pantalla del móvil bloqueada. | `supabase/functions/_shared/push-messages.ts` | Dejar el nombre y el motivo dentro de la app |
| P25 | Una cubeta rechazada se queda en rojo en el móvil del runner y solo ofrece «Reintentar», aunque ya se haya resuelto de otra manera. Es a propósito, para no perder trabajo. | `src/components/views/runner/LogisticsView.tsx` | Que el manager pueda descartarla con un motivo |
| P26 | Al abrir la app, todos los móviles descargan las cubetas del día de todo el huerto: con unas 3.800, 2,4 MB sin comprimir. | `src/repositories/store-sync.repository.ts` (`getBucketRecordsQuery`) | Pedir solo las columnas que se usan |
| P27 | Al abrir la app sin señal, la pantalla del equipo cuenta como presentes a quienes ayer no ficharon la salida. El pase de lista lo hace bien. | `src/services/harvestMetrics/roster.ts` | Mirar de qué día es el turno |
| P28 | Sin señal, la pantalla de corregir horas puede enseñar una copia de hace días sin decirlo. El servidor no deja guardar encima de algo más nuevo. | `src/components/views/manager/TimesheetEditor.tsx` | Decirlo, como en las demás hojas de horas |
| P29 | Si el aviso de turnos sin cerrar no se pudo leer por falta de señal, no se repite solo cuando vuelve. | `src/components/common/UnclosedShiftsAlert.tsx` | Leerlo otra vez al recuperar la conexión |
| P30 | Pedir una corrección de las horas propias necesita señal: no se guarda para enviarla después. | `src/services/my-timesheet.service.ts` (`requestCorrection`) | Mandarla por la cola de mensajes |
| P31 | Mientras se comprueba la contraseña al entrar, sale en rojo «Error de sincronización» si había algo esperando. | `src/components/common/SyncStatusMonitor.tsx` | Mantener el aviso de «sin nadie dentro» hasta que termine la entrada |
| P32 | Al escanear con señal, un lector de pantalla puede no leer el código: una décima de segundo después ocupa su sitio «Todos los escaneos enviados». Lo trajo esta rama, al enviar cada cubeta al momento. Por eso falla una prueba de `e2e/mobile/a11y.spec.ts`. | `src/components/common/SyncStatusMonitor.tsx`, `src/components/ui/LiveAnnouncer.tsx` | No anunciar eso con el escáner abierto, o dejar un tiempo entre un aviso y el siguiente |
| P33 | Si el móvil no ha podido leer nunca el precio de la cubeta, «Mi cuenta» y la ficha de una persona usan $6.50, mientras el inicio pone una raya. | `src/components/common/account/AccountSheet.tsx`, `src/components/PickerDrawer/usePickerDrawerData.ts` | Mirar `known` de `useTodayPieceRate` y enseñar «—» |
| P34 | En modo oscuro no se leen dos avisos del escáner: el de bin lleno y el de un código que no se ha apuntado. El texto sale casi del mismo color que el fondo. | `src/components/modals/ScannerModal.tsx` | Cambiar `text-amber-950` por `text-amber-900`, que sí se aclara en modo oscuro |
| P35 | Lo que la versión anterior de la app dejó sin enviar no lleva apuntado de quién es: en un móvil compartido cuenta como de quien cierra sesión, y se borra con lo suyo. | `src/services/sharedDevice.ts`, `src/services/pendingWork.service.ts` | Que cada móvil envíe lo pendiente antes de pasar a la versión nueva |
| P36 | Con la señal muy lenta, escribir a alguien desde la lista de personas puede crear una conversación repetida: a los cinco segundos contesta la copia guardada en el móvil, que puede ser de antes. Visto en el código, sin probar. | `src/context/MessagingContext.tsx` (`getOrCreateConversation`), `scripts/pwa/api-cache-route.ts` | Que esa pregunta no use la copia guardada |

### Entrada, cuentas y huertos

| | Qué pasa | Dónde | Arreglo |
|---|---|---|---|
| P37 | Al cambiar de huerto en el ordenador con algo por enviar, el servidor lo rechaza en el huerto nuevo. | `src/context/AuthContext.tsx` (`switchOrchard`) | Contar lo que espera y preguntar antes de cambiar |
| P38 | Mientras cambia de huerto no se ve nada, y al recargarse se pierde lo que se estaba escribiendo. | `src/components/common/OrchardSwitcher.tsx` | Un estado de espera en el botón |
| P39 | En «¿Olvidaste tu contraseña?», un correo mal escrito ya no dice que el problema es el correo. Lo trajo la última tanda de esta rama. | `src/i18n/authErrorText.ts` | Reconocer «unable to validate email» |
| P40 | En el alta del código de dos pasos, si el código se acepta pero se pierde la respuesta y la página se recarga, «Generar código QR» falla hasta cerrar sesión y volver a entrar. | `src/components/MFASetup.tsx`, `src/hooks/useMFA.ts` | Si falla, renovar la sesión: así se entera de que el código ya está puesto |
| P41 | En un móvil, la cabecera de la página de administración no enseña el selector de huerto que sí sale en el ordenador. «Estructura del huerto», «Corregir cubetas» y «Hojas de horas» tienen el suyo dentro. | `src/components/common/DesktopLayout.tsx` | Enseñar `OrchardSwitcher` también en pantallas estrechas |
| P42 | Si se cierra una cuenta con la app abierta y el móvil se recarga, entra igual, con «Sin huerto» y sin decir por qué. Como mucho una hora después pide entrar de nuevo y entonces sí lo dice. No se pierde lo que estaba por enviar. | `src/hooks/useAuthSession.ts` (`loadUserProfile`) | Tratar la cuenta cerrada como la que no tiene puesto: a la pantalla de entrada, con el motivo |
| P43 | En un portátil de 650 px de alto, a partir del huerto 12 la lista para cambiar de huerto se sale de la pantalla y no se puede bajar. Tampoco se cierra con Escape. | `src/components/common/OrchardSwitcher.tsx` | Altura máxima con desplazamiento, y cerrar con Escape |
| P44 | Si fallan el correo o la contraseña al entrar, un lector de pantalla no dice el aviso. | `src/pages/Login.tsx` | `role="alert"` en el recuadro del error |
| P45 | «Términos» y «Privacidad», en la entrada y en el alta de la empresa, no llevan a ningún sitio. | `src/pages/Login.tsx`, `src/pages/OnboardingPage.tsx` | Dos páginas públicas con los textos de `docs/legal`, o quitar los enlaces (decisión 9) |
| P46 | Al dar de alta la empresa, el precio por cubeta queda en $6.50 sin haberlo preguntado, y la guía inicial del manager no sale porque ya hay un precio. | `supabase/functions/provision-orchard/index.ts`, `src/pages/Manager.tsx` | Preguntarlo en el alta |
| P47 | Con la sesión abierta, un enlace de correo caducado abre tu pantalla sin decir que el enlace no valía. | `src/services/passwordRecovery.ts`, `src/pages/Login.tsx` | Enseñar el aviso también fuera de la entrada |
| P48 | Si administración cambia solo el puesto de alguien, su app pasa a las pantallas nuevas sin decir por qué. El cambio de huerto sí lo dice. | `src/components/common/OrchardDataBootstrap.tsx` | Un aviso como el del huerto |
| P49 | Si el servidor falla dos veces justo al crear la empresa, ese correo se queda con una cuenta sin empresa y ya no sirve para repetir el alta. Muy raro. | `supabase/functions/provision-orchard/index.ts` | Que el alta reconozca esa cuenta y la termine |

### Horas, nómina y RR. HH.

| | Qué pasa | Dónde | Arreglo |
|---|---|---|---|
| P50 | En RR. HH., la cifra «Sobre el mínimo» cuenta también a quien tiene 0 horas esta semana, incluidas las cuentas de oficina. | `src/components/views/hhrr/PayrollTab.tsx` | Contar solo a quien tenga horas o paga |
| P51 | Una persona sin contrato en vigor sale como «Temporal» en «Contratos» y suma en «Plan», aunque su tarjeta diga «Sin contrato». | `src/services/hhrr/hrLogic.ts` (`buildEmployee`) | Dejar el tipo vacío y enseñar «Sin contrato» |
| P52 | El sueldo de quien cobra por horas cuenta todavía como complemento hasta el mínimo en cuatro sitios: la gráfica de 7 días del panel, el detalle de un día del informe semanal, la ficha de una persona y, si el servidor de nómina no contesta, la hoja diaria. Un team leader puede salir con «Suele quedar bajo el mínimo». | `src/services/analytics-trends.service.ts`, `src/hooks/useWeeklyReport.ts`, `src/services/picker-history.service.ts`, `src/services/payroll.service.ts` | Separarlo con `paidByTheHour`, como ya hacen la nómina y las cifras de arriba |
| P53 | Si RR. HH. acaba de cambiar un código en otro ordenador, el fichero de nómina sale con el antiguo hasta recargar. | `src/components/views/payroll/ExportTab.tsx` | Leer los códigos de todos al exportar, no solo los que faltan |
| P54 | Al cerrar la semana de pago no se avisa de los team leaders y runners en activo que no tienen ninguna hora apuntada, y así no cobrarían nada. | `supabase/functions/close-pay-week/index.ts`, `src/components/views/payroll/PayWeekCloseBar.tsx` | Enseñar quién en activo no tiene horas |
| P55 | Con señal y pasada la medianoche, la app deja desvincular a alguien cuyo turno empezó la víspera y sigue abierto. Ese turno se queda sin salida y no deja cerrar la semana de pago hasta que alguien lo corrija. | `src/services/rollCall.service.ts` (`isCheckedIn`), `src/repositories/attendance.repository.ts` (`getOpenShiftToday`) | Buscar también el turno abierto de la víspera, como ya hace el pase de lista |
| P56 | Si una semana se reabre y se cierra otra vez, el fichero de nómina lleva la semana entera con el mismo nombre que el primero, y ni él ni la pestaña de exportar avisan de que ya se sacó. Importarlo sin mirar pagaría dos veces. | `src/services/export.service.ts`, `src/components/views/payroll/ExportTab.tsx` | Avisarlo en la pestaña y en el nombre del fichero |
| P57 | Los ficheros para Xero y PaySauce usan nombres de conceptos que tienen que existir iguales en ese programa, como «Ordinary Hours» u «ORDINARY», y ninguna pantalla lo dice. | `src/services/export-payroll-formats.service.ts` | Enseñar la lista al exportar y probarla con una importación de verdad |
| P58 | El mínimo legal que entre en vigor el 1 de abril de 2027 no está en la app: hasta añadirlo se compararía con $23.95 la hora. El alta de una empresa nueva guarda además ese $23.95 en sus ajustes. | `src/services/harvestMetrics/pay.ts`, `supabase/functions/_shared/pay-rules.ts`, `supabase/functions/provision-orchard/index.ts` | Añadirlo en cuanto se publique, y que el alta use el mínimo del día |
| P59 | Si el mínimo de la empresa se guarda con una errata y se corrige otro día, los días de en medio se pagan con la errata. | `supabase/migrations/20261224092000_past_rates_repair.sql` | Al corregirlo, dejar elegir desde qué día vale |
| P60 | Las cubetas que se guardaron sin variedad antes de esta rama se siguen pagando al precio general, aunque la de su fila tenga el suyo. | `supabase/migrations/20261224082000_variety_of_the_scan_season.sql` | Una migración que les ponga la variedad de su fila, solo en semanas sin cerrar |
| P61 | Las hojas de horas antiguas con una corrección o un descanso mal puestos siguen igual hasta que alguien las corrija a mano. | `src/services/harvestMetrics/pay.ts` | Listar las de semanas sin cerrar y corregirlas |
| P62 | El team leader ve la paga de su gente sin las tarifas de contrato, en su inicio y en la ficha de cada persona: a quien cobra más del mínimo le sale de menos, y la pantalla no lo dice. | `src/components/views/team-leader/HomeView.tsx`, `src/components/PickerDrawer/usePickerDrawerData.ts`, `src/services/picker-history.service.ts` | Decirlo en la pantalla |
| P63 | Si alguien trabaja el mismo día en dos huertos, el panel del manager calcula su paga de hoy solo con lo de ese huerto. La nómina sí suma el día entero. | `src/services/harvestMetrics/perPicker.ts` | Una nota para quien ha fichado hoy en otro huerto |
| P64 | La gente de calidad y de logística no sale en el pase de lista ni en las hojas de horas, y ninguna pantalla lo dice. | `supabase/migrations/20261012010000_people_single_source.sql` | Decirlo, o darles ficha también |
| P65 | El aviso de visados que caducan en siete días mira cinco como mucho. | `src/services/notification.service.ts` | Quitar el límite, o decir cuántos hay |
| P66 | Si dos personas cambian a la vez el equipo de alguien, vale lo último que se guarda y nadie se entera. | `src/repositories/user.repository.ts` (`updatePerson`) | Comprobar la versión, como en las hojas de horas |
| P67 | Si no se pueden leer los nombres de los huertos, el fichero de nómina pone un código en su lugar y no avisa. | `src/components/views/payroll/ExportTab.tsx` | Avisar y dejar reintentar |
| P68 | Un ID que empieza por ceros, como 007, los pierde si el fichero de nómina se abre con doble clic en Excel. Sin probar en un Excel de verdad. | `src/services/export.service.ts`, `src/utils/escape.ts` | Avisarlo junto al botón |
| P69 | Con un precio general de $0, que los ajustes aceptan, la semana de nómina no carga y el día no se puede cerrar: la app rechaza la respuesta del servidor. | `src/schemas/api.schemas.ts` | Aceptar el 0 en `bucket_rate` |
| P70 | «Corregir cubetas» deja pasar cubetas a alguien sin turno ese día, y no avisa de que así la semana de pago no se podrá cerrar. | `src/components/views/bucket-fix/BucketFixView.tsx` | Avisar al elegir a esa persona |
| P71 | «Trabajadores activos» y «Plantilla activa» no coinciden: la primera cuenta solo a la gente de campo y la segunda suma las cuentas de oficina. | `src/pages/HHRR.tsx`, `src/components/views/hhrr/SeasonalPlanningTab.tsx` | Una sola lista para las dos, o decir en cada una a quién cuenta |
| P72 | En Nómina, en un ordenador de 1366 × 768, las cifras y los avisos salen encima de todas las pestañas y el contenido empieza a media pantalla. | `src/pages/Payroll.tsx` | Enseñarlos solo en la primera pestaña, como en el móvil |
| P73 | RR. HH. no tiene ninguna pantalla que diga quién está fichado hoy. | `src/config/navigation/hhrr.nav.ts`, `src/pages/HHRR.tsx` | Enseñar en su lista de personas la etiqueta de presencia que ya usa Equipos |
| P74 | Con dos huertos, a RR. HH. le faltan las cuentas de oficina, calidad y logística del otro, y sus documentos salen con una raya en vez del nombre. En el chat, RR. HH. y nómina solo encuentran a los de su huerto. | `supabase/migrations` (lectura de `users`) | Una migración que les deje leer nombre, puesto y estado de las cuentas de toda la empresa |
| P75 | Al crear una ausencia, el aviso de que se pisa con otra pone el mes en inglés. | `src/components/views/hhrr/agenda/NewLeaveModal.tsx` | Pasarle a la fecha el idioma de la app |
| P76 | Cuando el manager busca por su nombre a alguien de otro huerto y le ficha la entrada, sus botones no descansan dos segundos como los demás. Un segundo toque pide confirmación antes de fichar la salida. | `src/hooks/useRestAfterChange.ts` | Que descanse también una tarjeta que acaba de aparecer con el turno abierto |
| P77 | Al crear un contrato, si se pierde la respuesta y se vuelve a guardar, sale un error aunque el primero se guardó. Hay que volver a cargar la lista para verlo. | `src/repositories/contract.repository.ts` (`insertOne`) | Reconocer el que ya está guardado, como al cambiar uno |
| P78 | Cuando el servidor de nómina no contesta, el informe semanal y la hoja diaria usan solo el salario mínimo de ese huerto, y el informe solo cuenta lo trabajado en él. A quien trabajó el mismo día en dos huertos, o si otro tiene un mínimo más alto, le puede salir distinto que en la nómina, y la pantalla no lo dice. | `src/hooks/useWeeklyReport.ts`, `src/services/payroll.service.ts` (`computeDayOfPeople`) | Decir en la pantalla que el cálculo no es el de la nómina |
| P79 | El team leader puede pedir un permiso para quien ya tiene otro esos días, y su ventana no lo avisa. La de RR. HH. sí. | `src/components/views/team-leader/RequestLeaveModal.tsx` | Mirar los permisos de esa persona antes de enviarlo |
| P80 | En la vista de mes de la agenda no se distingue a dos personas con el mismo nombre: el código solo sale en la de semana. | `src/components/views/hhrr/CalendarTab.tsx` | Enseñar el código también ahí |
| P81 | Un documento vacío que se aceptó antes de esta rama sigue saliendo en la ficha de la persona como uno más, aunque ya no cuenta. | `src/repositories/hr-documents.repository.ts` (`listByPerson`) | Marcarlo como vacío |

### Pantallas del manager, calidad y logística

| | Qué pasa | Dónde | Arreglo |
|---|---|---|---|
| P82 | En Equipos, el manager ve a los team leaders, runners y equipos de toda la empresa, y la cifra de personal los cuenta a todos. | `src/components/views/manager/TeamsView.tsx` | Quedarse con quien es de este huerto o está fichado hoy en él |
| P83 | En «Inspeccionar» de calidad sale gente de otros huertos cuando aquí aún no ha fichado nadie, al buscar un nombre o al pedir ver a todos. | `src/components/views/qc/InspectTab.tsx` | Lo mismo: solo quien es de este huerto o está fichado hoy en él |
| P84 | En esa lista, quien no tiene fila asignada sale como «Fila 0». | `src/components/views/qc/InspectTab.tsx` | Enseñar la fila solo si es mayor que 0, como en el historial |
| P85 | Los precios con un decimal salen sin el segundo, como «$6.5», en el panel del complemento, en los ajustes y al pie del informe para imprimir. | `WageShieldPanel.tsx`, `SettingsView.tsx`, `settingsLogic.ts`, `export-pdf-template.service.ts` | Usar `formatNZD` y quitar el «$» que ya va escrito delante, también en los textos `dashboard.wage.piece_rate` y `dashboard.wage.piece_rate_general` de los tres idiomas: si no, saldría «$$6.50» |
| P86 | En los ajustes del manager, el subtítulo queda pegado a la tarjeta morada. | `src/components/views/manager/SettingsView.tsx` | Un margen por debajo de la cabecera |
| P87 | Seis botones de las fichas de persona no hacen nada al tocarlos: «Mensaje al jefe de equipo» (en dos fichas), «Marcar para QC», «Mensaje al encargado», «Enviar aviso al equipo» y «Marcar Ruta Completa». | `src/components/PickerDrawer/PickerDrawerToday.tsx`, `src/components/common/picker-profile/TeamLeaderPanel.tsx`, `src/components/common/picker-profile/RunnerPanel.tsx` | Conectarlos o quitarlos |
| P88 | En la campana, «Ver todos los mensajes» solo cierra el panel en el móvil, salvo al manager. En una pantalla ancha, al team leader le abre una página en blanco. | `src/components/common/ResponsiveLayout.tsx`, `src/components/common/DesktopLayout.tsx` | Que abra la pestaña de chat de cada puesto |
| P89 | En el móvil la campana lleva un punto aunque no haya nada nuevo. Con algo sin leer sale el número, que ya cuenta el chat, los avisos y los de calidad; la del inicio del runner lleva siempre el punto y nunca el número. | `src/components/common/Header.tsx`, `src/components/views/runner/LogisticsView.tsx` | Enseñarlo solo con algo sin leer |
| P90 | El runner ve siempre el precio general de la cubeta, también en una fila con otro precio. La paga es correcta. | `src/components/views/runner/LogisticsView.tsx` | Enseñar el de la fila |
| P91 | Las alertas de cubetas dan por imposible más de 8 a la hora, que con precios bajos es un ritmo normal. Con más de 200 alertas, los recuentos se quedan cortos. | `supabase/functions/detect-anomalies/index.ts`, `src/components/views/manager/AnomalyDetectionView.tsx` | Calcular el tope con el precio del huerto y enseñar el total del servidor |
| P92 | En el mapa de calor, si los días elegidos cruzan un cambio de temporada, se suman en la misma fila las cubetas de las dos. | `src/repositories/analytics-trends.repository.ts` | Separarlas por temporada |
| P93 | Un bin dado de alta sin señal que llega tarde vuelve al servicio aunque logística lo retirara después. | `src/services/sync-processors/bin.processor.ts`, `src/repositories/bin.repository.ts` | Comparar la hora del alta con la de la retirada |
| P94 | Las toneladas de todas las pantallas se calculan con 25 kg por cubeta, un peso que nadie ha confirmado. | `src/services/harvestMetrics/buckets.ts` | Poner el peso real de una cubeta llena |
| P95 | En la estructura del huerto y en los ficheros de la nómina, una fila antigua sin variedad sale como «Unknown». | `src/components/views/orchard-structure/OrchardStructureView.tsx`, `src/services/export.service.ts`, `src/services/export-payroll-formats.service.ts` | Usar `isKnownVariety`, como en las demás pantallas |
| P96 | En un móvil de 360 px, «Chat» queda cortada en la barra de RR. HH., que tiene siete pestañas. Calculado, no visto. | `src/components/common/BottomNav.tsx`, `src/config/navigation/hhrr.nav.ts` | Agrupar pestañas, como en el menú del manager |
| P97 | En Nómina, en RR. HH. y en «Inspeccionar» de calidad quedan textos pequeños en gris claro, difíciles de leer con mucha luz. | `src/components/views/payroll`, `src/components/views/hhrr`, `src/components/views/qc/InspectTab.tsx` | Usar `text-text-muted` en lugar de `text-slate-400` |
| P98 | En administración, la pestaña «Usuarios» lleva siempre un globo rojo con el número de cuentas activas, que parece un aviso. | `src/pages/Admin.tsx` | Quitarlo: la cifra ya está en la tarjeta |
| P99 | En administración, en un móvil, las tarjetas de arriba ocupan media pantalla también en la estructura del huerto y en «Corregir cubetas». | `src/pages/Admin.tsx` | No enseñarlas ahí, como en el chat y en las hojas de horas |
| P100 | En el móvil del manager, con la estructura del huerto abierta no queda marcada ninguna pestaña de abajo. | `src/pages/Manager.tsx` | Añadir `structure` a las que marcan «Más» |
| P101 | El aviso de cubetas rechazadas se lee al abrir la pantalla y no cambia solo. | `src/components/common/RejectedScansAlert.tsx` | Volver a leerlo cada pocos minutos y al volver a la ventana |
| P102 | El botón flotante «Aviso» tapa parte de la última tarjeta: la esquina en un portátil, y la tarjeta entera en «Equipos» en el móvil. | `src/pages/Manager.tsx` | Dejar hueco por debajo del contenido en las pestañas que lo llevan |
| P103 | Seis textos no dicen lo que pasa: el archivo de chat que ya no está en el móvil sale como rechazado por el servidor; «turno sin cerrar» sale también sin ningún turno; si cerrar la semana tarda demasiado se lee un aviso general; si dos personas reabren la misma semana, a la segunda se le dice que lo intente de nuevo, no que ya está abierta; «reintento n/50» no es el límite de verdad; y el de los ajustes sobre el registro no nombra las cubetas corregidas, que también se guardan. | `src/services/message-outbox.service.ts`, `src/components/common/picker-profile/HistoryTab.tsx`, `src/i18n/serverErrorText.ts`, `src/components/common/SyncStatusMonitor.tsx` | Un texto propio para cada caso |
| P104 | En español quedan cuatro nombres que no son los del resto de la app: «código» en vez de ID, «Nóminas» en vez de «Nómina», «pase de lista» en vez de «Asistencia» y «Pieza» en vez de «Por cubetas». | `src/i18n/locales/es/manager.ts`, `src/i18n/locales/es/manager3.ts` | Usar la palabra que ya usa el resto |
| P105 | El texto de privacidad no dice que las fotos del chat y de calidad ya vistas se guardan sin cifrar en el móvil, hasta 30 MB. | `src/i18n/locales/en/legal.ts` (y es, fr) | Añadirlo antes de publicarlo |
| P106 | En «Registro de auditoría», a 1366 px de ancho, el botón «Exportar» se sale de su tarjeta. | `src/components/AuditLogViewer.tsx` | Dejar que los botones bajen de línea |
| P107 | «Bins llenos de cereza» y el dibujo de unas cerezas salen también en un huerto de manzanas: almacén, mapa, informes y aviso de prueba. | `src/i18n/locales/{en,es,fr}/runner.ts`, `OrchardMapView.tsx`, `BlockCard.tsx`, `RowCard.tsx`, `weeklyReportExport.ts`, `export-pdf-template.service.ts`, `notification.service.ts` | No nombrar la fruta y cambiar el dibujo por una cubeta |
| P108 | En el almacén del runner sale «Crítico» a secas con menos de 5 bins vacíos, y siempre si el huerto no usa bins. | `src/components/views/runner/WarehouseView.tsx` | Decir que quedan pocos bins vacíos, y nada si no hay bins dados de alta |
| P109 | En «Tendencias» de calidad, un día sin inspecciones sale con «0%» de rechazo. | `src/components/views/qc/TrendsTab.tsx` | Enseñar «—», como la gráfica de arriba |
| P110 | En un móvil compartido, el aviso de una cubeta rechazada dice que la escaneó quien la envió. | `supabase/functions/record-bucket/index.ts`, `src/components/common/RejectedScansAlert.tsx` | Guardar también quién la escaneó (necesita una migración) |
| P111 | Cuando la sesión caduca y se pide otra vez la contraseña, un lector de pantalla no dice el error. | `src/components/modals/ReAuthModal.tsx` | `role="alert"` en ese texto |
| P112 | En los filtros de las listas, cada palabra sale con mayúscula inicial, y el botón de quitar un filtro le lee al lector de pantalla un nombre interno en inglés. | `src/components/ui/FilterBar.tsx` | Quitar `capitalize` y usar el nombre que se ve |
| P113 | En Equipos, en un móvil de 360 a 412 px de ancho, la tarjeta de un team leader casi no deja sitio a su nombre y dos textos se montan. | `src/components/views/manager/TeamLeaderCard.tsx` | Dejar que las cifras bajen de línea |
| P114 | En español, la cabecera del team leader baja a dos líneas por debajo de 408 px de ancho, y la de calidad ya a 412. | `src/components/common/Header.tsx` | Un ancho base corto para el título, y recortarlo si no cabe |
| P115 | El informe del día, si se descarga con señal, no dice cuántas cubetas siguen sin enviar en ese aparato. Sin señal sí lo dice. | `src/services/analytics.service.ts` (`generateDailyReport`) | Escribirlo siempre que quede alguna |
| P116 | Si la página sigue abierta al pasar la medianoche, «Fichados hoy» y «Cubetas hoy» de administración y «Reparto de hoy» de calidad siguen enseñando lo de ayer hasta que se vuelve a abrir. | `src/hooks/useAdmin.ts`, `src/pages/QualityControl.tsx` | Volver a leerlas al cambiar el día en Nueva Zelanda |
| P117 | En el escudo antifraude, una alerta descartada vuelve a salir también si baja de alta a media, y la de escaneos repetidos sigue descartada aunque pase a alta. | `src/services/fraud-detection.service.ts` (`anomalyKey`) | Recordar con qué gravedad se descartó y volver a enseñarla solo si sube |
| P118 | En «Flota», el conductor y el estado se cambian en la propia tarjeta sin mirar si otra persona los acaba de cambiar: vale lo último y nadie se entera. | `src/components/views/logistics/FleetTab.tsx` | Enviar también lo que se veía, como hace el formulario |
| P119 | En el historial de viajes de logística, un vehículo guardado con «No driver» enseña ese texto como si fuera el nombre del conductor. | `src/services/logistics-dept.service.ts` (`fetchTransportHistory`) | Quitarlo también ahí |
| P120 | La tarjeta de calidad de hoy del team leader enseña la hora en que llegó la inspección, no la hora en que se hizo. | `src/components/views/team-leader/TeamQualityTodayCard.tsx` | Enseñar `inspected_at` |
| P121 | En la lista de bins de logística, en los usuarios de administración y en la estructura del huerto, el aviso de que algo no se guardó sale arriba del todo: con una lista larga no se ve. | `src/components/views/logistics/BinsTab.tsx`, `src/pages/admin/AdminUsersTab.tsx`, `src/components/views/orchard-structure/OrchardStructureView.tsx` | Llevar la pantalla hasta el aviso con `bringIntoView` |
| P122 | En el móvil del manager, una pestaña se abre a la altura donde se dejó la anterior. En los demás puestos se abre por arriba. | `src/pages/Manager.tsx` | Subir la pantalla al cambiar, como `ResponsiveLayout` |
| P123 | En las gráficas del panel, si las horas y las cubetas de la semana ya se habían leído y no se pueden volver a leer, se quedan las últimas cifras y no se dice. | `src/services/payInputs.ts` | Decirlo, como las demás pantallas |
| P124 | En los ajustes, borrar la «Meta de Cubetas / Hora» o escribir algo que no es un número la devuelve a lo de antes sin decir nada. | `src/components/views/manager/settings/SettingsFields.tsx` | Decirlo, como en los demás números |

### Lo que la app no deja hacer todavía

| | Qué pasa | Dónde | Arreglo |
|---|---|---|---|
| P125 | Añadir una cubeta que no llegó a escanearse: «Corregir cubetas» solo pasa, quita o devuelve las que ya existen. | `src/components/views/bucket-fix/BucketFixView.tsx` | Una opción para apuntarla, con motivo |
| P126 | Poner el precio de un día pasado: solo se puede cambiar el de hoy. | `src/components/views/manager/settings/DailyPieceRatesEditor.tsx` | Dejar elegir el día mientras su semana no esté cerrada |
| P127 | Cerrar un día pasado que nadie cerró. Administración ve cuántos faltan y no tiene dónde cerrarlos. | `src/pages/admin/ClosedDayNotice.tsx`, `src/components/views/manager/SettingsView.tsx` | Enseñar ahí el botón también cuando ese día no tiene cierre |
| P128 | Corregir o quitar una inspección de calidad guardada por error o a la persona equivocada. | `src/repositories/qc.repository.ts`, `src/components/views/qc/HistoryTab.tsx` | Anularla con un motivo |
| P129 | Pasar un equipo entero a otro team leader: RR. HH. tiene que cambiar a cada persona en su ficha. | `src/components/views/hhrr/EmployeeDrawer.tsx` | Un botón que lo haga de una vez |
| P130 | Que otro team leader fiche a la gente de quien ha faltado: solo pueden el manager y administración. | `supabase/functions/_shared/attendance-access.ts` | Lo decide Ibra |

### Servidor y base de datos

| | Qué pasa | Dónde | Arreglo |
|---|---|---|---|
| P131 | El tamaño y el tipo de los documentos de RR. HH. los comprueba solo la app: el almacén del servidor no tiene límite propio. | `supabase/migrations` (almacén `hr-documents`) | Una migración que los ponga, después de decidir qué tipos se aceptan |
| P132 | La página puede cargar imágenes de cualquier dirección segura (https), no solo del servidor de la empresa. | `scripts/csp.mjs` | Dejar solo las direcciones que se usan, después de comprobar que ninguna imagen viene de fuera |
| P133 | Una cubeta que llega tarde de alguien a quien ya se archivó se rechaza, aunque la recogiera antes. El manager ve el aviso. | `supabase/migrations/20261013101000_pay_data_policies.sql` («Restrict scans of archived pickers») | Una migración que mire la fecha de la baja, como ya hacen los fichajes |
| P134 | Si una cubeta rechazada se vuelve a enviar y se rechaza por otro motivo, el manager sigue leyendo el primero. | `supabase/functions/record-bucket/index.ts`, `supabase/migrations` (`rejected_scans`) | Guardar el último motivo. Necesita una migración que deje cambiar esa fila: hoy la tabla solo deja leer y añadir, y quitar solo `ignoreDuplicates` haría que el manager dejara de recibir estos avisos |
| P135 | Las copias de seguridad se guardan sin cifrar, con contratos, documentos, horas y pagos. La de Windows queda además con los permisos de la carpeta o el disco donde se guarda: si ese disco lo usa más gente, puede leerla. | `scripts/backup-local.sh`, `scripts/backup-local.ps1` | Cifrarlas al terminar, o guardarlas en un disco cifrado. En Windows, dejar la carpeta solo para quien hace la copia |
| P136 | Un móvil con una versión antigua de la app puede guardar una corrección de horas encima de la de otra persona sin avisar. | `supabase/functions/_shared/correction-times.ts` | Exigir la versión vista cuando ya no queden apps antiguas |
| P137 | Al añadir un turno que falta, el motivo y que no se pise con otro los comprueba la función del servidor, no la base. | `supabase/functions/_shared/attendance-shifts.ts` | Que la base lo exija también |
| P138 | Con más de 1.000 personas trabajando a la vez, la app no las marcaría a todas como fichadas. Visto en el código, sin probar. | `src/repositories/store-sync.repository.ts` | Leerlas por páginas |
| P139 | Quedan avisos de seguridad en librerías ajenas: 22 la última vez que se contaron, 4 altos (Capacitor, sharp y jsdom). | `package-lock.json` | Repetir `npm audit` y actualizarlas |
| P140 | El cierre del día guarda el coste total y cuánta gente quedó por debajo del mínimo, y ninguna pantalla lee esas dos cifras. | `src/components/views/manager/DayClosureButton.tsx` | Dejar de guardarlas ahí: el coste ya queda en la auditoría |
| P141 | `check-compliance` sigue contando como por debajo del mínimo a quien cobra por horas. Ninguna pantalla llama a esa función. | `supabase/functions/check-compliance/index.ts` | Leer el puesto de cada persona y usar `paidByTheHour`, o quitarla |
| P142 | `close_payroll_period` es una función antigua de la base que falla siempre. La semana se cierra con `close-pay-week`. | `supabase/migrations`, `src/mocks/handlers/database.ts`, `src/types/database.types.ts`, `supabase/tests/security` | Borrarla en una migración nueva y quitar a la vez su prueba de `10_pay_data.sql` y su nombre de `01_catalog.sql`: si no, esa prueba falla |
| P143 | `api-v1`, la conexión para programas de fuera, rechaza todas las peticiones porque falta la tabla `api_keys`, y cuenta el día en hora UTC. Ninguna pantalla la ofrece. | `supabase/functions/api-v1/index.ts` | Borrarla con sus dos archivos de la app, o crear la tabla |

### Código que ninguna pantalla usa

| | Qué pasa | Dónde | Arreglo |
|---|---|---|---|
| P144 | Dos funciones del envío que solo usan las pruebas: `getMaxRetryCount` y `getQueueSummary`. | `src/services/sync.service.ts`, `src/services/sync-queue/queueStore.ts` | Quitarlas con sus pruebas |
| P145 | Una segunda copia del cálculo de la lista de conversaciones, que solo usan las pruebas: `buildChatGroups` de `useMessagingActions.ts`. La app usa la de `messagingLogic.ts`. | `src/hooks/useMessagingActions.ts` | Quitarla con sus pruebas |
| P146 | La ventana para importar gente desde un CSV existe, pero ningún botón la abre: `canImportPickers` no se activa nunca. En `main` pasa lo mismo. | `src/components/views/manager/teams/TeamsToolbar.tsx`, `src/components/modals/ImportCSVModal.tsx` | Decidir quién la usa (el alta en bloque es de RR. HH.) o quitarla |
| P147 | Marcar una fila como terminada: `completeRow` y `updateRowProgress` existen y ningún botón los llama. | `src/stores/slices/rowSlice.ts` | Añadir el botón o borrarlas |

## Los 16 flujos entre puestos

Probados el 25 de diciembre con esta rama compilada, el servidor y la base de verdad. Cada puesto tenía su propia sesión abierta a la
vez; los de campo, en pantalla de móvil. Usan una empresa de prueba que se borra al terminar.

**12 llegan solos. En 4 hay algo que la otra persona no ve a tiempo con la pantalla abierta: en el 8 tarda hasta un minuto, y en el 9,
el 13 y el 15 hay que recargar.** El dato se guarda bien en los cuatro.

| | Flujo | Resultado |
|---|---|---|
| 1 | Se escanea una cubeta | El equipo y el manager la ven al momento. Nómina, al volver a su pestaña, en un minuto como mucho |
| 2 | Se ficha la entrada y la salida | Lo mismo. RR. HH. no tiene ninguna pantalla que diga quién está trabajando hoy |
| 3 | Se corrige una hoja ya aprobada | Vuelve a nómina para revisar, con la hora nueva, y la auditoría dice quién la cambió |
| 4 | Nómina aprueba y rechaza hojas | El equipo y el manager lo ven, con el motivo del rechazo |
| 5 | Calidad pone una mala nota | El aviso llega al momento al equipo y al manager |
| 6 | Se pide una recogida | Logística y el manager la ven en 3 segundos, y quien la pidió sigue el vehículo hasta el final |
| 7 | El manager manda un aviso | Llega al momento, y solo a los puestos elegidos |
| 8 | Dos personas se escriben | ✘ **El primer mensaje de una conversación nueva** tarda hasta un minuto en salir, o hasta que se cambia de pestaña. Los siguientes llegan al momento |
| 9 | RR. HH. apunta una ausencia | ✘ RR. HH. la ve al momento. **El pase de lista y Equipos, al recargar**, o al volver a entrar pasados 5 minutos |
| 10 | RR. HH. sube una tarifa por hora | Nómina paga la nueva en un minuto como mucho |
| 11 | El manager cambia el precio de la cubeta | El campo lo ve al momento, nómina en un minuto, y los días pasados conservan el suyo |
| 12 | El manager da una fila a un equipo | Su mapa la enseña al momento, y no enseña como propia la de otro |
| 13 | Administración cierra una cuenta | ✘ Esa persona ya no puede entrar y la app le dice por qué. **La lista de RR. HH. sigue igual hasta recargar** |
| 14 | Logística cambia un bin | El total cambia en 3 segundos; la lista por zonas, en un minuto |
| 15 | Alguien cambia su nombre | ✘ **El manager sigue viendo el antiguo hasta recargar** o volver a la ventana |
| 16 | El manager cierra el día | El campo lo sabe al momento, y no entran más cubetas ni fichajes |

La prueba está en `e2e/mobile/role-flows.spec.ts`. Lo que hoy no llega solo está apuntado dentro: cuando se arregle, la prueba avisa
para que se quite de la lista.

## Comprobar la unión

Lo que da cada comprobación en esta rama. Al unir, estos números solo deberían bajar por lo que se quite a propósito.

| Qué | Cómo | En esta rama |
|---|---|---|
| Estilo, tipos y compilación | `npm run lint` y `npm run build` | Sin avisos ni errores |
| Pruebas de la app | `npm test` | 725 archivos y 7.760 pruebas, ninguna falla. GitHub usa `vitest.config.ci.ts`, que deja fuera la carpeta `tests/`: 717 archivos y 7.478 pruebas |
| Textos e iconos | `npm run i18n:check` y `npm run icons:check` | 2.504 textos en cada uno de los tres idiomas |
| Peso | `npm run perf:budget`, después de compilar | 2.649 KB para trabajar sin señal; el tope es 2.660 |
| Permisos y reglas de la base | `bash scripts/test-db-security.sh` | 2.908 comprobaciones, ninguna falla |
| Una base nueva desde cero | `python3 scripts/test-local-db.py` | 177 migraciones y los datos de ejemplo. Repite las 2.908 |
| Funciones del servidor | `npm run test:functions` | 25 pruebas, ninguna falla |
| Navegador: móvil y oficina | `npm run test:e2e:smoke` | 21 pruebas en un móvil y 14 en un ordenador, ninguna falla |
| Navegador: lo demás del móvil | `npx playwright test --project=pixel-7 a11y i18n screens offline-chaos logistics-live bins-offline icons live-recovery login pwa session` | 45 pruebas: pasan 44. Falla una de `a11y`, y con razón: un lector de pantalla puede no leer el código escaneado ([sin arreglar](#encontrado-y-sin-arreglar)) |
| Los 16 flujos | `npx playwright test --project=desktop role-flows` | Los 16 pasan; en el 8, el 9, el 13 y el 15 la prueba ya cuenta con que algo no llega solo |
| Empresa desde cero | `npm run test:e2e:fresh` | 6 pruebas, ninguna falla |
