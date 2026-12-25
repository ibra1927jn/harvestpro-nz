# Textos, idiomas y accesibilidad

47 arreglos. Volver a la [lista general](../2026-12-25-lista-de-arreglos.md) o al [índice por archivo](por-archivo.md).

Sin prueba propia, hay que mirarlos a mano al unir: TXT-01, TXT-04, TXT-18, TXT-20, TXT-46.

### TXT-01

- **Fallaba:** En un móvil no cabía el texto de las casillas de cada bloque en el mapa.
- **Ahora:** Cabe entero en todos los idiomas.
- **Archivos:** `src/components/views/manager/orchard-map/BlockCard.tsx`
- **Base de datos:** no cambia
- **La vigila:** sin prueba propia. Ninguna prueba mide si el texto cabe dentro de la casilla: la de idiomas en el móvil (e2e/mobile/i18n.spec.ts) abre el mapa, pero solo ve lo que se sale de la pantalla o lo que sale cortado.
- **Cambios:** `6a7000c6`

### TXT-02

- **Fallaba:** El registro de auditoría salía siempre en inglés, aunque la app estuviera en otro idioma.
- **Ahora:** La pantalla sale en el idioma de la app, y el archivo exportado sigue en inglés.
- **Archivos:** `src/components/AuditLogViewer.tsx`, `src/i18n/locales/en/audit.ts`, `src/i18n/locales/es/audit.ts`, `src/i18n/locales/fr/audit.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/i18n/check-i18n.test.ts` «has every key in every locale, matching placeholders and no new hard-coded text»
- **Ojo:** Las pruebas propias de la pantalla la miran en inglés. Lo que avisa si vuelven los textos sueltos es la lista de los que se toleran (scripts/i18n/hardcoded-baseline.json): desde `f3402f07` ([ENV-38](04-sin-senal-y-envios.md#env-38), [HUE-19](13-huertos-y-temporadas.md#hue-19), [PER-56](02-personas-y-contratos.md#per-56)…) solo deja 1 aquí, y eran 36.
- **Al unir:** Los textos audit.* son nuevos en los tres idiomas y se cargan desde index.ts de cada uno.
- **Cambios:** `307df049`

### TXT-03

- **Fallaba:** El registro de auditoría llamaba «pay_weeks» a las semanas de pago y «picker» al personal, y los cierres de semana no se podían filtrar.
- **Ahora:** Dice «Semanas de pago» y «Personal», y se puede filtrar por semanas de pago.
- **Archivos:** `src/components/AuditLogViewer.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/AuditLogViewer.test.tsx` «names what the database and the app write under another name»
- **Cambios:** `3cd6c6ee`

### TXT-04

- **Fallaba:** Desde que RR. HH. avisa cuando algo no se ha podido cargar, el aviso decía que salía como un guion, pero algunas cifras eran las de la última lectura.
- **Ahora:** Dice que sale un guion o el último valor leído, en los tres idiomas.
- **Archivos:** `src/i18n/locales/en/hr.ts`, `src/i18n/locales/es/hr.ts`, `src/i18n/locales/fr/hr.ts`
- **Base de datos:** no cambia
- **La vigila:** sin prueba propia. Es solo un texto y ninguna prueba comprueba lo que dice.
- **Al unir:** Es el texto hr.load_partial, creado en `a12c90f6` ([PER-21](02-personas-y-contratos.md#per-21), [PER-22](02-personas-y-contratos.md#per-22), [PER-24](02-personas-y-contratos.md#per-24)): en la versión antigua ese aviso no existe.
- **Cambios:** `017fafa8`, `7848bcb9`

### TXT-05

- **Fallaba:** El precio por cubeta salía como precio por bin en Mi cuenta y en la pantalla de quien dirige un equipo, y logística llamaba cubetas a los bins.
- **Ahora:** Cada cosa lleva su nombre: el precio es por cubeta y logística cuenta bins.
- **Archivos:** `src/components/common/account/AccountSheet.tsx`, `src/components/views/team-leader/HomeView.tsx`, `src/components/views/logistics/HistoryTab.tsx`, `src/components/views/logistics/RequestsTab.tsx`, `src/components/views/manager/logistics/RunnerLeaderboard.tsx`, `src/i18n/locales/es/teamLeader.ts`, `src/i18n/locales/es/logistics.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/team-leader/team-leader-smoke.test.tsx` «shows today's piece rate of the orchard»; `src/components/common/account/AccountSheet.test.tsx` «shows every section, the read-only work data and the real app version»; `src/components/views/manager/logistics/RunnerLeaderboard.test.tsx` «renderiza tabla con cols Runner/Bins/Avg Cycle (la cifra suma los bins de sus viajes)»
- **Al unir:** El texto tl.per_bin se llama ahora tl.per_bucket en los tres idiomas, y logística usa el texto nuevo logi.bins_n.
- **Cambios:** `1db2d6d2`, `7f9cc4e1`

### TXT-06

- **Fallaba:** Los ajustes decían que todas las acciones quedaban registradas, y no era así.
- **Ahora:** Dicen qué cambios se registran de verdad: personas, fichajes, precios, ajustes y cierres del día.
- **Archivos:** `src/i18n/locales/en/settings.ts`, `src/i18n/locales/es/settings.ts`, `src/i18n/locales/fr/settings.ts`
- **Base de datos:** `20261224013000_day_closure_guard.sql`: La necesita aunque la creó `59d97a4e` ([BDD-03](10-permisos-y-servidor.md#bdd-03)): disparador audit_day_closures de la tabla day_closures, que apunta en el registro cada cierre, cambio o borrado de un día.
- **La vigila:** `src/components/views/manager/SettingsView.test.tsx` «says what is logged (the tables with an audit trigger), not «all actions»»
- **Al unir:** Las correcciones de cubetas también se registran desde la migración `20261224120000` ([BDD-12](10-permisos-y-servidor.md#bdd-12), [CUB-10](05-escaner-y-cubetas.md#cub-10), [CUB-24](05-escaner-y-cubetas.md#cub-24)) y el texto aún no lo dice.
- **Cambios:** `7f9cc4e1`

### TXT-07

- **Fallaba:** Cuando el servidor rechazaba un fichaje, el motivo salía en inglés y con un código.
- **Ahora:** Se dice con las palabras de la app y con el nombre de la persona.
- **Archivos:** `src/i18n/serverErrorText.ts`, `src/components/common/syncTypeLabel.ts`, `src/components/common/rollcall/useRollCallActions.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/team-leader/AttendanceView.doubleTap.test.tsx` «a server refusal is said in the words of the app: %s»; `src/components/views/team-leader/AttendanceView.offline.test.tsx` «a server refusal (closed day) is shown to the team leader»
- **Al unir:** El texto de cada rechazo sale ahora de serverErrorText.ts, para toda la app (cambio posterior `122b411d`). El pase de lista se repartió después en src/components/common/rollcall (`50496187`), que comparten la pantalla de quien lleva un equipo y la del huerto entero; AttendanceView.tsx solo une las piezas.
- **Cambios:** `0b6a360a`, `122b411d`, `50496187`

### TXT-08

- **Fallaba:** Los errores del servidor salían en inglés y sin decir qué hacer en el pase de lista, las horas, logística, la agenda, las filas, la semana de pago y el cierre del día.
- **Ahora:** Salen en el idioma de la persona y dicen qué hacer.
- **Archivos:** `src/i18n/serverErrorText.ts`, `src/components/common/syncTypeLabel.ts`, `src/components/common/rollcall/useRollCallActions.ts`, `src/components/views/manager/TimesheetEditor.tsx`, `src/components/views/logistics/RequestsTab.tsx`, `src/components/views/hhrr/CalendarTab.tsx`, `src/hooks/usePayroll.ts`, `src/components/views/manager/DayClosureButton.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/i18n/serverErrorText.test.tsx` «knows "%s"», «anything else is one plain sentence; the original goes to the log», «keeps what the person has to do», «the list of failed changes also knows the roll call errors», «roll call in French: check in, check out and break», «logistics in Spanish: a bin the server refuses»; `src/components/views/manager/DayClosureButton.test.tsx` «says why the day was not closed in plain words, not with the text of the database»
- **Al unir:** serverErrorText.ts reconoce los errores por los códigos y las frases del servidor (DAY_CLOSED, BADGE_TAKEN y demás): si la otra versión cambia esos textos en la base o en las funciones, hay que cambiarlos también aquí. `50496187` pasó los errores del pase de lista de AttendanceView.tsx a useRollCallActions.ts, y la tabla reconoce también los de turnos que se pisan, demasiado largos o con el descanso fuera.
- **Cambios:** `122b411d`, `28e5b9ae`, `50496187`

### TXT-09

- **Fallaba:** En una lista larga del móvil, el aviso de que algo no se guardó salía arriba, fuera de la vista.
- **Ahora:** La pantalla se mueve hasta el aviso en la agenda, los documentos y el personal de RR. HH. y en la flota de logística. En la lista de bins, en los usuarios de administración y en «Estructura del huerto» el aviso sigue saliendo arriba y la pantalla no se mueve.
- **Archivos:** `src/utils/bringIntoView.ts`, `src/components/views/hhrr/CalendarTab.tsx`, `src/components/views/hhrr/DocumentsTab.tsx`, `src/components/views/hhrr/EmployeesTab.tsx`, `src/components/views/logistics/FleetTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/logistics/fleetBins.test.tsx` «the same field changed by somebody else: says so and closes the old form»
- **Al unir:** src/utils/bringIntoView.ts es compartido: también lo usa Ajustes (SettingsFormComponents.tsx).
- **Cambios:** `a274edc7`

### TXT-10

- **Fallaba:** En un móvil, los botones de algunas ventanas y los mensajes salían fuera de la pantalla.
- **Ahora:** Se dibujan sobre la pantalla entera y cada ventana se puede desplazar hasta sus botones.
- **Archivos:** `src/components/ui/ModalOverlay.tsx`, `src/components/ui/Toast.tsx`, `src/index.css`, `src/components/views/manager/RowAssignmentModal.tsx`, `src/components/views/manager/BroadcastModal.tsx`, `src/components/views/hhrr/DocumentsTab.tsx`, `src/components/views/logistics/RequestsTab.tsx`, `src/components/PickerDrawer/PickerDrawer.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/ui/overlays.portal.test.tsx` «ModalOverlay goes to document.body and can always scroll to its buttons», «Toast goes to document.body», «every one goes through createPortal»
- **Al unir:** Una prueba rechaza cualquier ventana o mensaje a pantalla completa sin createPortal: las ventanas de la otra versión también tienen que llevarlo. La clase dialog-panel está en src/index.css.
- **Cambios:** `b9d3bb50`, `90de3a39`

### TXT-11

- **Fallaba:** Con lector de pantalla, seis ventanas se anunciaban solo como «Dialog».
- **Ahora:** Cada una dice su título, en el idioma de la app.
- **Archivos:** `src/components/ui/ModalOverlay.tsx`, `src/components/modals/AddPickerModal.tsx`, `src/components/modals/BroadcastModal.tsx`, `src/components/modals/DaySettingsModal.tsx`, `src/components/modals/ImportCSVModal.tsx`, `src/components/modals/RowAssignmentModal.tsx`, `src/components/modals/TeamLeaderSelectionModal.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/ui/ui-components.test.tsx` «applies custom ariaLabel»; `src/components/modals/import-csv/import.language.test.tsx` «%s: nothing stays in English in any step»
- **Al unir:** ModalOverlay exige ahora ariaLabel: una ventana de la otra versión que no lo lleve no compila, y eso es lo que vigila las seis. Las pruebas miran que el título llegue al lector y que el de la ventana de importar salga traducido.
- **Cambios:** `1ff2bd8c`

### TXT-12

- **Fallaba:** Todos los mensajes desaparecían a los tres segundos, también los largos, y uno nuevo heredaba el tiempo del anterior.
- **Ahora:** Cada mensaje tiene su propio tiempo, más largo cuanto más texto lleva.
- **Archivos:** `src/components/ui/Toast.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/ui/Toast.test.tsx` «una frase larga se queda más tiempo», «un mensaje nuevo tiene su propio tiempo»
- **Cambios:** `6c54cafb`, `90de3a39`

### TXT-13

- **Fallaba:** Con dos ventanas abiertas a la vez, al cerrarlas la página de detrás se podía quedar bloqueada o soltarse antes de tiempo.
- **Ahora:** Se suelta al cerrar la última, en el orden que sea.
- **Archivos:** `src/hooks/useScrollLock.ts`, `src/components/ui/ModalOverlay.tsx`, `src/components/ui/Drawer.tsx`, `src/components/common/account/accountUi.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useScrollLock.test.tsx` «opening %s and closing the first one first leaves the page free at the end», «gives back what the page had»; `src/components/ui/overlays.portal.test.tsx` «closing a second dialog leaves the page locked while the first one is open»
- **Al unir:** src/hooks/useScrollLock.ts es compartido: ninguna ventana debe bloquear la página por su cuenta.
- **Cambios:** `6ad56192`, `b9d3bb50`

### TXT-14

- **Fallaba:** Si el móvil estaba en modo oscuro, la app también salía en oscuro sin que nadie lo pidiera, y el primer toque del botón no cambiaba nada.
- **Ahora:** Empieza en claro hasta que alguien elija otra cosa, y el botón funciona al primer toque.
- **Archivos:** `src/hooks/useTheme.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useTheme.test.ts` «starts light when nothing was chosen, also on a phone in dark mode», «the first tap on a phone in dark mode does what the button says», «a value left by an older version (system) counts as light»
- **Cambios:** `15cab890`

### TXT-15

- **Fallaba:** En modo oscuro, los nombres y las cifras salían oscuros sobre fondo oscuro.
- **Ahora:** Cada color tiene una versión para el modo oscuro que se lee bien. Quedan dos avisos del escáner, el de bin lleno y el de un código que no se ha apuntado, que en modo oscuro no se leen.
- **Archivos:** `tailwind.dark.js`, `tailwind.config.js`, `src/index.css`, `src/components/views/runner/LogisticsView.tsx`, `src/components/common/NotificationPanel.tsx`, `src/components/common/OrchardDataBootstrap.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/ui/palette.contrast.test.ts` «grey texts on bg-%s», «%s texts on its own tint and on a card», «white cards with opacity follow the same variable (they stayed white with light text)»
- **Al unir:** Los colores del modo oscuro salen de tailwind.dark.js: las reglas .dark para clases sueltas (.dark .bg-white, .dark .text-slate-800 y parecidas) se quitaron de src/index.css y no hay que recuperarlas. Las de campos y casillas se quedan (la de la casilla marcada es de `ab85fcf4`, [TXT-25](14-textos-e-idiomas.md#txt-25)).
- **Cambios:** `15cab890`

### TXT-16

- **Fallaba:** En un móvil pequeño, el botón de salir bajaba a una segunda fila y la barra de administración no cabía.
- **Ahora:** El botón de salir queda en la misma fila que los demás botones de arriba, y la barra de administración cabe. Si el título es largo, esa fila de botones entera sale debajo de él.
- **Archivos:** `src/components/common/Header.tsx`, `src/components/common/DesktopLayout.tsx`, `src/components/common/OrchardSwitcher.tsx`
- **Base de datos:** no cambia
- **La vigila:** `e2e/mobile/screens.spec.ts` «${role}: every main screen is usable»
- **Al unir:** La prueba solo avisa si algo se sale por el lado. Que el botón de salir quede en la primera fila no lo mira ninguna: depende de que la lista de huertos ceda sitio (clases flex-1 basis-16 min-w-0 en OrchardSwitcher.tsx).
- **Cambios:** `9b1004a8`

### TXT-17

- **Fallaba:** En el móvil, una pestaña se abría a la altura donde se dejó la anterior y con los totales de la primera delante.
- **Ahora:** Cada pestaña se abre por arriba, y en RR. HH. y en nómina los totales salen solo en la primera. Falta manager: en el móvil tiene su propio menú de abajo, y ahí una pestaña se sigue abriendo a la altura donde se dejó la anterior.
- **Archivos:** `src/components/common/ResponsiveLayout.tsx`, `src/pages/HHRR.tsx`, `src/pages/Payroll.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/ResponsiveLayout.test.tsx` «mobile: a tab opens at its top, not at the depth where the last one was left»; `src/pages/HHRR.test.tsx` «on a phone the totals are only on the first tab: the others open on what was tapped»; `src/pages/Payroll.test.tsx` «on a phone the totals and notices are only on the first tab: the others open on what was tapped»
- **Cambios:** `9b1004a8`

### TXT-18

- **Fallaba:** A pleno sol no se leían los textos grises del pase de lista, de calidad y del menú de abajo.
- **Ahora:** Llevan un gris más oscuro el pase de lista, la lista de personas de calidad y el menú de abajo. En la pantalla de inspeccionar siguen en gris claro las ayudas y los textos pequeños de los pasos.
- **Archivos:** `src/components/common/rollcall/RollCallCard.tsx`, `src/components/views/qc/InspectTab.tsx`, `src/components/common/BottomNav.tsx`, `src/components/common/Header.tsx`, `src/components/common/DesktopLayout.tsx`
- **Base de datos:** no cambia
- **La vigila:** sin prueba propia. Una prueba vigila que ese gris se lea bien, pero ninguna mira qué gris usa cada lista, y la prueba de accesibilidad del navegador no mira los colores.
- **Al unir:** Los grises del pase de lista estaban en AttendanceView.tsx y `50496187` los pasó a RollCallCard.tsx, la tarjeta que comparten quien dirige el equipo y manager.
- **Cambios:** `9b1004a8`, `50496187`

### TXT-19

- **Fallaba:** Con la app en español o francés, los días y los meses, los buscadores de logística, las tarjetas de administración y el recuento de chats salían en inglés.
- **Ahora:** Salen en el idioma de la persona, con el día antes del mes y la fecha de Nueva Zelanda. Queda uno en inglés: el mes en el aviso de ausencias que se pisan, al crear una ausencia.
- **Archivos:** `src/utils/nzFormat.ts`, `src/components/views/hhrr/CalendarTab.tsx`, `src/components/views/logistics/FleetTab.tsx`, `src/components/views/logistics/RequestsTab.tsx`, `src/pages/Admin.tsx`, `src/components/common/messaging/MessagingSidebar.tsx`, `src/components/common/messaging/messagingHelpers.ts`, `src/components/common/row-history/RowHistory.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/i18n/screens.language.test.tsx` «logistics: search box and read-only badge», «administrator cards», «one conversation is singular», «days with words»; `src/utils/nzFormat.test.ts` «words of the date in the language of the screen; day before month and NZ day stay»
- **Al unir:** formatNZDate recibe el idioma como tercer dato: en pantalla hay que pasárselo, y sin él sale en inglés, que es lo que esperan a propósito las exportaciones y la nómina.
- **Cambios:** `51bea69a`, `bbd80fcb`

### TXT-20

- **Fallaba:** En un móvil pequeño no se veía el nombre de cada persona en la lista de usuarios de administración.
- **Ahora:** El nombre tiene su propia línea.
- **Archivos:** `src/pages/admin/AdminUsersTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** sin prueba propia. Ninguna prueba mide el ancho de ese nombre: e2e/mobile/screens.spec.ts solo mira que nada se salga de la pantalla.
- **Al unir:** `bbd80fcb` ([CTA-16](09-cuentas-e-invitaciones.md#cta-16)) quita después el rol repetido en esa misma lista: quedarse con la última versión.
- **Cambios:** `26ea8189`

### TXT-21

- **Fallaba:** Los buscadores no encontraban a una persona si faltaba un acento, sobraba un espacio o los nombres iban en otro orden.
- **Ahora:** La encuentran con o sin acentos, con espacios de más y en cualquier orden.
- **Archivos:** `src/components/views/hhrr/EmployeesTab.tsx`, `src/components/views/hhrr/ContractsTab.tsx`, `src/components/views/hhrr/DocumentsTab.tsx`, `src/components/views/hhrr/SeasonalPlanningTab.tsx`, `src/components/views/qc/inspectList.ts`, `src/components/ui/Dropdown.tsx`, `src/components/modals/staff-selection/staffSelectionLogic.ts`, `src/components/common/messaging/MessagingSidebar.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/searchBoxes.test.tsx` «search boxes», «inspect list (name or sticker) and link staff»; `src/utils/searchText.test.ts` «finds a person whatever the spaces, accents, capitals or order», «every word has to be there»
- **Al unir:** El ayudante src/utils/searchText.ts nació en `26ea8189` ([CTA-15](09-cuentas-e-invitaciones.md#cta-15), [CTA-17](09-cuentas-e-invitaciones.md#cta-17), [TXT-20](14-textos-e-idiomas.md#txt-20)) y tiene que ir con esto; una pantalla con buscador propio debe usar matchesSearch.
- **Cambios:** `a2261c88`

### TXT-22

- **Fallaba:** Con teclado o lector de pantalla no se podían abrir muchas tarjetas, filas y fotos, sobre todo en las pantallas de oficina.
- **Ahora:** Todo lo que se puede tocar funciona también con teclado y lector de pantalla.
- **Archivos:** `src/utils/pressable.ts`, `src/components/views/manager/TeamLeaderCard.tsx`, `src/components/views/manager/WageShieldPanel.tsx`, `src/components/views/manager/HeatMapView.tsx`, `src/components/views/manager/RowListView.tsx`, `src/components/views/manager/PerformanceFocus.tsx`, `src/components/modals/staff-selection/StaffRow.tsx`, `src/components/views/hhrr/EmployeesTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** `scripts/a11y-clickable.test.ts` «no box with onClick alone», «the list of cards opened by their name is up to date»; `src/components/views/manager/WageShieldPanel.test.tsx` «someone below the minimum can be opened with the keyboard»; `src/components/views/manager/TeamLeaderCard.test.tsx` «opens the profile of someone in the team with the keyboard»
- **Al unir:** buttonLike (src/utils/pressable.ts) es compartido. La prueba rechaza cualquier caja que solo responda al toque, también las que traiga la otra versión.
- **Cambios:** `e4d5624c`

### TXT-23

- **Fallaba:** Al cerrar el escáner, quien usa teclado o lector de pantalla perdía el sitio.
- **Ahora:** Vuelve al botón que lo abrió.
- **Archivos:** `src/pages/Runner.tsx`, `src/components/views/runner/ScanBar.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/pages/Runner.scan.test.tsx` «closing the scanner gives the focus back to the button that opened it, for the keyboard and the screen reader»
- **Cambios:** `6ad56192`

### TXT-24

- **Fallaba:** Algunos errores al entrar salían en inglés y con palabras técnicas.
- **Ahora:** Salen en una frase sencilla y en el idioma de la app, también en la ventana de sesión caducada.
- **Archivos:** `src/i18n/authErrorText.ts`, `src/components/modals/ReAuthModal.tsx`, `src/components/MFASetup.tsx`, `src/components/MFAVerify.tsx`, `src/i18n/locales/es/login.ts`, `src/i18n/locales/en/login.ts`, `src/i18n/locales/fr/login.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/i18n/authErrorText.test.ts` «something new is one plain sentence»; `src/components/modals/ReAuthModal.test.tsx` «no signal: says so in the language of the app»
- **Cambios:** `b3a80ea9`, `df3573c3`

### TXT-25

- **Fallaba:** En modo oscuro, una casilla recién marcada parecía vacía.
- **Ahora:** Se ve marcada.
- **Archivos:** `src/index.css`
- **Base de datos:** no cambia
- **La vigila:** `src/components/ui/palette.contrast.test.ts` «the white tick of a ticked box can be seen, also on the one just tapped»
- **Cambios:** `ab85fcf4`

### TXT-26

- **Fallaba:** El aviso de turnos sin salida mandaba a quien dirige un equipo a «Asistencia», donde no se corrige un día pasado, y en inglés y francés a una pestaña que no existe.
- **Ahora:** Nombra la pestaña donde se corrige, tal como sale en el menú de quien lo lee, y dice qué hay que hacer.
- **Archivos:** `src/components/common/UnclosedShiftsAlert.tsx`, `src/components/views/team-leader/HomeView.tsx`, `src/i18n/locales/es/teamLeader.ts`, `src/i18n/locales/es/shared.ts`, `src/i18n/locales/en/teamLeader.ts`, `src/i18n/locales/en/shared.ts`, `src/i18n/locales/fr/teamLeader.ts`, `src/i18n/locales/fr/shared.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/i18n/textsNameScreens.test.tsx` «the team leader is sent to the tab where a past day can be corrected», «the manager is sent to theirs»
- **Al unir:** El nombre de la pestaña sale del propio menú (nav.timesheet y nav.timesheets): si la otra versión la llama de otra forma, el aviso se adapta solo.
- **Cambios:** `6bd0bdb5`

### TXT-27

- **Fallaba:** En Ajustes ponía que el salario mínimo lo cambia RR. HH., que no tiene dónde cambiarlo, y que cerrar el día cierra también la nómina.
- **Ahora:** Dice que el mínimo legal se aplica solo, que una tarifa mayor va en el contrato de cada persona y que la nómina se cierra aparte, por semanas.
- **Archivos:** `src/components/views/manager/SettingsView.tsx`, `src/components/views/manager/settings/SettingsFields.tsx`, `src/i18n/locales/es/settings.ts`, `src/i18n/locales/en/settings.ts`, `src/i18n/locales/fr/settings.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/SettingsView.test.tsx` «shows locked minimum wage field for manager role (canEditMinWage=false)», «renders Day Closure description»
- **Cambios:** `6bd0bdb5`

### TXT-28

- **Fallaba:** En Ajustes, el motivo por el que el salario mínimo tiene un candado solo salía al pasar el ratón, así que en un móvil no se podía leer.
- **Ahora:** Está escrito debajo, siempre a la vista.
- **Archivos:** `src/components/views/manager/settings/SettingsFields.tsx`, `src/components/views/manager/SettingsView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/SettingsView.test.tsx` «shows locked minimum wage field for manager role (canEditMinWage=false)»
- **Al unir:** LockedField recibe ahora note en vez de tooltip: si la otra versión lo usa en otro sitio, hay que cambiarlo también allí. Lo que dice ese texto está en otra fila, del mismo cambio.
- **Cambios:** `6bd0bdb5`

### TXT-29

- **Fallaba:** Al corregir un turno, un lector de pantalla no siempre decía qué hora era cada casilla.
- **Ahora:** Cada casilla dice cuál es: la entrada, la salida o el descanso.
- **Archivos:** `src/components/views/manager/TimesheetRow.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/TimesheetEditor.test.tsx` «enters edit mode when edit button is clicked»
- **Al unir:** El mismo cambio hace que la lista de días con cubetas y sin turno (TimesheetsTab.tsx, de `e38a1ddc`, [HOR-16](01-fichajes-y-horas.md#hor-16)) se recorra con el teclado.
- **Cambios:** `8b076914`

### TXT-30

- **Fallaba:** Las cantidades salían con el plural entre paréntesis, como «3 cubeta(s)», y los archivos exportados decían «1 pickers».
- **Ahora:** Cada texto usa el singular o el plural que toca, o dice la cantidad de una forma que vale para cualquiera, como «Hojas de horas aprobadas: 2».
- **Archivos:** `scripts/i18n/check-i18n.mjs`, `scripts/i18n/office-texts.mjs`, `src/i18n/index.ts`, `src/utils/nzFormat.ts`, `src/services/analytics.service.ts`, `src/utils/weeklyReportSections.ts`, `src/components/views/logistics/RequestsTab.tsx`, `src/components/views/manager/OrchardMapView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/i18n/i18n-module.test.ts` «one has its own form; in French so has zero», «no text writes the plural in brackets: bucket(s), cubeta(s), seau(x)»; `src/i18n/check-i18n.test.ts` «a count asks for the pair: t("a.people", { n }) needs a.people_one and a.people_other»; `src/services/__tests__/analytics-daily-report.test.ts` «la tarifa del contrato es su mínimo, y el resumen no habla de «cumplimiento»»; `src/utils/weeklyReportExport.test.ts` «the team table finds its people by id, also with two people of the same name»
- **Al unir:** Un texto con cantidad lleva dos claves, _one y _other, y se pide sin decir cuál: t('clave', { n }). Con «(s)», o si una pantalla pide una clave que ya no existe (orchardMap.one_variety, assignModal.teams_on_row_plural, chat.conversations_n), no pasa npm run i18n:check; la que siga usando .replace('{n}') saldrá siempre en plural. office-texts.mjs (de `6ea4f4ef`, [ARR-12](15-arranque-y-android.md#arr-12)) tiene que viajar con src/i18n/index.ts. En los archivos exportados lo hace countOf(), de nzFormat.ts. Cada idioma tiene un tope de peso en perf-budget.json, de 28 KB desde `c1b84381` ([CUB-32](05-escaner-y-cubetas.md#cub-32)).
- **Cambios:** `da23d3a4`, `d33111a2`, `d29b0d15`

### TXT-31

- **Fallaba:** La misma cosa tenía varios nombres según la pantalla, como «hilera» y «fila» o «planilla» y «hoja de horas», y algunos textos mandaban a botones que no se llaman así.
- **Ahora:** Cada cosa tiene un solo nombre en todas las pantallas y en los avisos del móvil, y los textos llaman a cada botón por el nombre que tiene.
- **Archivos:** `scripts/i18n/check-i18n.mjs`, `scripts/i18n/check-i18n.d.mts`, `supabase/functions/_shared/push-messages.ts`, `src/i18n/locales/es/teams.ts`, `src/i18n/locales/es/runner.ts`, `src/i18n/locales/es/manager3.ts`, `src/i18n/locales/es/payroll.ts`, `src/i18n/locales/es/teamLeader.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/i18n/check-i18n.test.ts` «has every key in every locale, matching placeholders and no new hard-coded text», «reports a retired word or a plural in brackets, with the one to use», «the code on the phone has one name, there is one word for signal, and no long dashes»; `src/i18n/meaning.test.ts` «%s sends to %s by the name it has on screen»; `supabase/functions/_shared/push-outbox.test.ts` «uses the words of the app: bins, pedido, diffusion, and no "bin(s)"»
- **Al unir:** La lista RETIRED de check-i18n.mjs dice la palabra de cada cosa en los tres idiomas: los textos de la otra versión tienen que pasar npm run i18n:check. El aviso de privacidad queda fuera a propósito, para quien lleve lo legal. push-messages.ts lo cambia también `ffca6a66` ([BIN-23](06-bins-y-transporte.md#bin-23)) (fila de Logística): quedarse con la última versión.
- **Cambios:** `b7290eb0`, `bde84c00`, `8e998c2b`, `d33111a2`, `d29b0d15`, `2cb28266`

### TXT-32

- **Fallaba:** Al crear un grupo del chat, en la puesta en marcha, en la estructura del huerto, al guardar los ajustes y en el aviso de privacidad podía salir en inglés el texto del servidor.
- **Ahora:** Sale el motivo en el idioma de la app, o una frase sencilla si no se conoce, y el texto original queda solo en el registro de errores.
- **Archivos:** `src/components/common/UnifiedMessagingView.tsx`, `src/components/manager/ManagerSetupWizard.tsx`, `src/components/views/orchard-structure/structureLogic.ts`, `src/services/settings.service.ts`, `src/components/modals/PrivacyConsentModal.tsx`, `src/i18n/serverErrorText.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/UnifiedMessagingView.loadFailed.test.tsx` «a group that is not created says why, without the text of the server»; `src/components/manager/ManagerSetupWizard.test.tsx` «refused by the database: says why in words»; `src/components/views/orchard-structure/structureLogic.test.ts` «known constraints and permissions»; `src/services/settings.service.test.ts` «dice el motivo en el idioma de la app»
- **Al unir:** El grupo del chat, la puesta en marcha y los ajustes pasan por serverErrorText.ts (de `122b411d`, [HOR-57](01-fichajes-y-horas.md#hor-57), [PER-01](02-personas-y-contratos.md#per-01), [TXT-07](14-textos-e-idiomas.md#txt-07)…). La estructura del huerto tiene su propia tabla (structureErrorView, en structureLogic.ts): si la otra versión cambia esos textos o esas reglas de la base, hay que cambiarlos también ahí. El aviso de privacidad enseña siempre la misma frase (privacy.error) y no tiene prueba propia de este fallo. Los errores al entrar y al activar la verificación en dos pasos, del mismo cambio (authErrorText.ts, ReAuthModal.tsx y MFASetup.tsx), están en la fila de `b3a80ea9` ([CUB-13](05-escaner-y-cubetas.md#cub-13), [CUB-21](05-escaner-y-cubetas.md#cub-21), [CUB-22](05-escaner-y-cubetas.md#cub-22)…).
- **Cambios:** `df3573c3`

### TXT-33

- **Fallaba:** Algunos textos se entendían mal: la comida «a las 4 h» parecía a las cuatro, «Todos están en camino» hablaba del ritmo, y «Tasa de Cubetas» y «Tasa Efectiva» no decían si era un precio o un ritmo.
- **Ahora:** Dicen que la comida, sin pagar, toca tras 4 h de trabajo y que todos van bien de ritmo, y la ficha de cada persona pone cuántas cubetas por hora y «Pago por hora de hoy».
- **Archivos:** `src/i18n/locales/es/hr.ts`, `src/i18n/locales/es/dashboard.ts`, `src/i18n/locales/es/panel.ts`, `src/i18n/locales/en/hr.ts`, `src/i18n/locales/en/panel.ts`, `src/i18n/locales/fr/hr.ts`, `src/i18n/locales/fr/panel.ts`, `src/i18n/locales/fr/insights.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/i18n/meaning.test.ts` «hr.agenda.breaks_reminder», «dashboard.perf.on_track», «the price of a bucket and the pace of a person do not share a name»; `src/components/views/hhrr/hhrr-views.test.tsx` «keeps a fixed legal reminder about breaks, without calculated times»
- **Al unir:** Solo cambian los textos, en los tres idiomas. En francés, además, el plus de festivo parecía un precio a la mitad (insights.ts) y unas cubetas se llamaban bins (panel.ts). El nombre «Pago por hora de hoy» no tiene prueba propia.
- **Cambios:** `2844326f`

### TXT-34

- **Fallaba:** Algunos mensajes eran técnicos o alarmaban sin explicar, como «Almacenamiento no persistente», «Limpiar Caché y Recargar», «Cumplimiento de auditoría» en la hoja de horas o «ALERTA CRÍTICA» al cerrar sesión con trabajo sin enviar.
- **Ahora:** Dicen con palabras sencillas qué pasa y qué hacer, como «Instala la app desde el menú del navegador», «Descargar los datos otra vez», «Toda corrección queda registrada» o «Trabajo sin enviar», con lo que se borraría.
- **Archivos:** `src/i18n/locales/es/misc.ts`, `src/i18n/locales/es/legal.ts`, `src/i18n/locales/es/manager3.ts`, `src/i18n/locales/es/scanner.ts`, `src/i18n/locales/es/shared.ts`, `scripts/i18n/check-i18n.mjs`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/ErrorBoundary.test.tsx` «renders the button that downloads the data again»; `src/components/views/manager/TimesheetEditor.test.tsx` «renders audit compliance info box»; `src/i18n/meaning.test.ts` «pwa.storage_warning»; `scripts/docs.test.ts` «the manual: what goes in «» is on screen in Spanish»; `src/i18n/check-i18n.test.ts` «has every key in every locale, matching placeholders and no new hard-coded text»
- **Al unir:** Cambian los mismos textos en inglés y francés. El botón de la pantalla de error hace lo mismo que antes (`f9f29db7`, [ARR-05](15-arranque-y-android.md#arr-05), [ARR-06](15-arranque-y-android.md#arr-06) y `09b2411e`, [ARR-06](15-arranque-y-android.md#arr-06), [ENT-20](08-entrada-y-sesion.md#ent-20), [HUE-05](13-huertos-y-temporadas.md#hue-05)). El aviso de instalar la app sale solo en móviles y tabletas desde `bd698c59` ([ARR-14](15-arranque-y-android.md#arr-14)). El manual cita el aviso «Trabajo sin enviar».
- **Cambios:** `2cb28266`, `2844326f`, `d29b0d15`

### TXT-35

- **Fallaba:** Las tarjetas del «Escudo Anti-Fraude» explicaban en inglés por qué saltaban y enseñaban debajo los nombres internos de las cifras.
- **Ahora:** Dicen la regla con el nombre de su filtro y el motivo con sus cifras, en el idioma de quien las lee.
- **Archivos:** `src/components/views/manager/AnomalyDetectionView.tsx`, `src/components/views/manager/anomaly/AnomalyCard.tsx`, `src/components/views/manager/anomaly/SmartDismissals.tsx`, `src/components/views/manager/anomaly/anomaly.constants.ts`, `src/components/views/manager/anomaly/anomalyText.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/anomaly/AnomalyCard.test.tsx` «%s, %s: the rule by the name of its filter, and why», «without the figures (an older function), what the server says»; `src/components/views/manager/anomaly/SmartDismissals.test.tsx` «names the rule and the reason in the language of the reader, not «peer_outlier»»
- **Al unir:** anomalyText.ts (nuevo) usa las cifras (evidence) que manda detect-anomalies y, si falta alguna, enseña la frase del servidor. SmartDismissals necesita ahora la lista del día (anomalies); una tarjeta descartada que ya no sale en ella enseña la frase guardada, en inglés.
- **Cambios:** `ce55b372`

### TXT-36

- **Fallaba:** Los avisos de riesgo de la ficha de cada persona salían siempre en inglés.
- **Ahora:** Salen en el idioma de quien los lee, con sus cifras.
- **Archivos:** `src/components/common/picker-profile/RiskBadge.tsx`, `src/services/picker-history.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/picker-profile/RiskBadge.test.tsx` «%s: %#»; `src/services/__tests__/picker-history.service.test.ts` «detects fatigue risk at 10+ consecutive days»
- **Al unir:** El servicio da «facts» en vez de «label» y «detail», y la pantalla escribe la frase.
- **Cambios:** `872286c6`

### TXT-37

- **Fallaba:** La ventana «Exportar Informe» salía siempre en inglés y anunciaba una columna que el archivo ya no lleva.
- **Ahora:** Sale en el idioma de la app, ya no anuncia esa columna y avisa de que el archivo sale en inglés.
- **Archivos:** `src/components/views/manager/weekly-report/ExportModal.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/weekly-report/ExportModal.test.tsx` «%s: speaks the language of the app and says the file comes in English»
- **Al unir:** La lista de columnas está escrita a mano en los textos insights.export.*, y ninguna prueba la compara con el archivo (weeklyReportExport.ts): no nombra la del pago por horas, que añadió después `e6ebcbf0` ([NOM-56](03-nomina-y-precios.md#nom-56)).
- **Cambios:** `872286c6`

### TXT-38

- **Fallaba:** Donde faltaba un nombre salían palabras en inglés, como «Unknown», «Direct Chat» u «Orchard».
- **Ahora:** Salen en el idioma de la app, como «Desconocido» o «Huerto».
- **Archivos:** `src/context/messagingLogic.ts`, `src/services/simple-messaging.service.ts`, `src/repositories/user.repository.ts`, `src/repositories/attendance.repository.ts`, `src/services/payroll/timesheetLogic.ts`, `src/hooks/useRowHistory.ts`, `src/components/PickerDrawer/drawerTheme.ts`, `src/hooks/useOrchardMap.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/i18n/unknownNames.test.tsx` «in the chat: the list, the messages and the people to write to», «in HR, in the timesheets and in the open shifts», «in the row history: a leader who is not in the crew, and rows without a leader»; `src/i18n/ownWords.test.tsx` «the orchard whose name has not been read», «rows to assign when the orchard has no blocks yet»
- **Al unir:** Los servicios de esta fila ponen ya la palabra traducida (translate('common.unknown')): compararlos con «Unknown» deja de valer. picker.service.ts, attendance.service.ts y crewSlice.ts siguen poniendo «Unknown», pero ahí no llega a verse: la base exige el nombre. En la ficha de una persona (drawerTheme.ts) el nombre puede faltar y lo pone PickerDrawer.tsx. También cambian UnifiedMessagingView.tsx, InsightsView.tsx, SettingsView.tsx y RowAssignmentModal.tsx (views/manager).
- **Cambios:** `872286c6`, `f3402f07`

### TXT-39

- **Fallaba:** Cuando fallaba una parte de la pantalla, la tarjeta de error ponía su nombre interno en inglés, como «Tactical Map no se pudo cargar».
- **Ahora:** Dice «Esta sección no se pudo cargar», en el idioma de la app, y el nombre interno va solo en el informe del error.
- **Archivos:** `src/components/ui/ComponentErrorBoundary.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/__tests__/ComponentErrorBoundary.test.tsx` «%s: no English name on screen; the report still says which part broke»
- **Al unir:** El texto errorBoundary.failed ya no lleva el nombre, y errorBoundary.this_section ya no existe.
- **Cambios:** `3cd6c6ee`

### TXT-40

- **Fallaba:** El enlace para saltar al contenido, que usa quien navega con teclado o con lector de pantalla, estaba siempre en inglés.
- **Ahora:** Dice «Saltar al contenido», en el idioma de la app.
- **Archivos:** `src/i18n/index.ts`, `src/i18n/locales/es/common.ts`, `src/i18n/locales/en/common.ts`, `src/i18n/locales/fr/common.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/i18n/i18n.test.tsx` «keeps <html lang> and the skip link of index.html in sync with the selected locale»
- **Al unir:** El enlace está en index.html, fuera de la app: src/i18n/index.ts lo busca por su destino, a[href="#main-content"], y le cambia el texto.
- **Cambios:** `3cd6c6ee`

### TXT-41

- **Fallaba:** La primera tarjeta de «Inicio» decía a quien lleva un equipo «Toda la cuadrilla activa y verificada», también con gente sin fichar o pendiente.
- **Ahora:** Dice qué hay que comprobar: los ID, los arneses y quién sigue pendiente.
- **Archivos:** `src/components/views/team-leader/HomeView.tsx`, `src/i18n/locales/es/teamLeader.ts`, `src/i18n/locales/en/teamLeader.ts`, `src/i18n/locales/fr/teamLeader.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/team-leader/team-leader-views.test.tsx` «does not claim that everybody is verified: it says what to check»
- **Cambios:** `bde84c00`

### TXT-42

- **Fallaba:** La pantalla de entrada de un ordenador decía «Cumple normativa NZ» con un 100 % que nadie había comprobado.
- **Ahora:** Dice lo que la app hace: cuántos idiomas tiene, que funciona sin conexión, el acceso según el rol y el complemento hasta el mínimo.
- **Archivos:** `src/components/auth/login/HeroPanel.tsx`, `src/i18n/locales/es/login.ts`, `src/i18n/locales/en/login.ts`, `src/i18n/locales/fr/login.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/auth/login/login-components.test.tsx` «says what the app does, not an invented compliance figure»
- **Cambios:** `b653a4cd`

### TXT-43

- **Fallaba:** En Ajustes, la «Zona de Peligro» llamaba irreversible al cierre del día, y un admin puede reabrirlo.
- **Ahora:** Dice que solo un administrador puede deshacerlo.
- **Archivos:** `src/i18n/locales/es/settings.ts`, `src/i18n/locales/en/settings.ts`, `src/i18n/locales/fr/settings.ts`
- **Base de datos:** `20261224111000_reopen_day.sql`: La necesita aunque la creó `29484e9f` ([BDD-03](10-permisos-y-servidor.md#bdd-03), [HOR-60](01-fichajes-y-horas.md#hor-60)) (zona Fichajes y horas): función nueva reopen_day(huerto, día, motivo), con la que un admin reabre un día cerrado.
- **La vigila:** `src/i18n/meaning.test.ts` «settings.danger.subtitle»
- **Al unir:** Va con poder reabrir un día cerrado (`29484e9f`, [BDD-03](10-permisos-y-servidor.md#bdd-03), [HOR-60](01-fichajes-y-horas.md#hor-60) y `62ab74c4`, [HOR-60](01-fichajes-y-horas.md#hor-60)): sin eso, el texto no sería verdad.
- **Cambios:** `8e998c2b`

### TXT-44

- **Fallaba:** Al cambiar el idioma sin señal, la app decía que se guardaría en la cuenta más tarde, y no se guardaba nunca.
- **Ahora:** Dice que el cambio es solo por ahora y que hay que elegirlo otra vez con señal para que se quede.
- **Archivos:** `src/i18n/locales/es/account.ts`, `src/i18n/locales/en/account.ts`, `src/i18n/locales/fr/account.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/account/AccountSheet.test.tsx` «offline: the language changes only for now, and it says how to keep it»; `src/i18n/meaning.test.ts` «account.language.saved_locally»
- **Cambios:** `4ecd8311`

### TXT-45

- **Fallaba:** La guía inicial mandaba solo a «Ajustes» para cambiar la variedad de un bloque, que se cambia en otra pantalla, y «Equipos» sin nadie proponía importar una lista, que ninguna pantalla permite.
- **Ahora:** La guía manda también a «Estructura del huerto», y «Equipos» a «Vincular Personal», que es donde se hace.
- **Archivos:** `src/i18n/locales/es/manager3.ts`, `src/i18n/locales/en/manager3.ts`, `src/i18n/locales/fr/manager3.ts`, `src/i18n/locales/es/teams.ts`, `src/i18n/locales/en/teams.ts`, `src/i18n/locales/fr/teams.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/i18n/meaning.test.ts` «%s sends to %s by the name it has on screen»
- **Al unir:** El texto de «Equipos» sin nadie (TeamsView.tsx y RunnersSection.tsx) no tiene prueba propia.
- **Cambios:** `4ecd8311`, `d29b0d15`

### TXT-46

- **Fallaba:** El manual mandaba dar de alta a quien nadie encontraba por su ID. Si ya estaba en la app con el ID mal escrito, quedaba dos veces.
- **Ahora:** Dice que RR. HH. le corrige el ID en su ficha, y que solo se da de alta a quien es nuevo.
- **Archivos:** `docs/MANUAL_OPERACIONES.md`
- **Base de datos:** no cambia
- **La vigila:** sin prueba propia. Es una frase del manual.
- **Cambios:** `54dfc2c4`

### TXT-47

- **Fallaba:** Dos nombres distintos para lo mismo: en español, «por pieza» junto a «por cubetas» en el detalle de la paga; en francés, dos nombres para el registro de auditoría.
- **Ahora:** El mismo nombre en los dos sitios.
- **Archivos:** `src/i18n/locales/es/payroll.ts`, `src/i18n/locales/fr/admin.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/i18n/meaning.test.ts` «%s sends to %s by the name it has on screen»
- **Cambios:** `54dfc2c4`
