# Panel del manager, mapa e informes

62 arreglos. Volver a la [lista general](../2026-12-25-lista-de-arreglos.md) o al [índice por archivo](por-archivo.md).

Sin prueba propia, hay que mirarlos a mano al unir: PAN-27, PAN-54.

### PAN-01

- **Fallaba:** Un nombre con símbolos podía estropear el informe semanal que se imprime.
- **Ahora:** Todo lo que escribe la gente sale tal cual, como texto, y no puede cambiar la hoja.
- **Archivos:** `src/utils/escape.ts`, `src/utils/weeklyReportExport.ts`, `src/utils/weeklyReportCharts.ts`, `src/utils/weeklyReportSections.ts`, `src/services/export-pdf-template.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/utils/weeklyReportExport.test.ts` «shows a name with HTML as text and never as markup», «the print frame cannot run scripts»; `src/utils/escape.test.ts` «neutralises tags, attributes and entities»
- **Al unir:** escape.ts es un ayudante nuevo (escapeHtml y escapeCsvCell): todo informe o exportación que añada la otra versión tiene que pasar por él.
- **Cambios:** `1b2b50c1`

### PAN-02

- **Fallaba:** Con la cosecha en marcha, cada cubeta que llegaba paraba un momento la pantalla.
- **Ahora:** La pantalla ya no se para por las fechas, que se preparan una sola vez en lugar de miles.
- **Archivos:** `src/utils/nzst.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/utils/nzst.formatters.test.ts` «builds no formatter per call», «gives the same date, time and offset as before, daylight-saving changes included», «holds exactly the instants of that NZ day, also when the day has 23 or 25 hours»
- **Al unir:** La otra mitad es `a3870ae6` ([PAN-03](12-panel-mapa-e-informes.md#pan-03)) (storeSync.ts y useManagerActions.ts), que usa nzDayRangeMs, función nueva de nzst.ts. `190f623b` ([PER-48](02-personas-y-contratos.md#per-48)) añade después daysBetweenYMD en el mismo archivo.
- **Cambios:** `f4fc0051`

### PAN-03

- **Fallaba:** Con mucha gente, la pantalla se congelaba cada vez que llegaban cubetas en vivo.
- **Ahora:** La cubeta aparece al momento, y la paga y las horas de toda la gente se recalculan juntas, como mucho una vez cada 0,4 segundos.
- **Archivos:** `src/stores/liveRecalculation.ts`, `src/stores/persistStorage.ts`, `src/stores/slices/intelligenceSlice.ts`, `src/stores/storeSync.ts`, `src/stores/useHarvestStore.ts`, `src/hooks/useManagerActions.ts`, `src/components/views/manager/DashboardView.tsx`, `src/services/compliance.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/stores/liveRecalculation.test.ts` «a burst of 50 buckets is stored at once and recalculated once, with every bucket counted»; `src/stores/recalculation.parity.test.ts` «pay, hours, buckets and tons: %s»; `src/stores/persistStorage.test.ts` «does not rewrite when only unsaved data changed, and saves every change that matters»
- **Al unir:** Ayudantes nuevos src/stores/liveRecalculation.ts y src/stores/persistStorage.ts. Necesita nzDayRangeMs() de src/utils/nzst.ts (`f4fc0051`, [PAN-02](12-panel-mapa-e-informes.md#pan-02)). Lo que se calcula está en src/stores/slices/intelligenceSlice.ts, que `44984d4a` ([NOM-30](03-nomina-y-precios.md#nom-30), [PAN-25](12-panel-mapa-e-informes.md#pan-25), [PAN-26](12-panel-mapa-e-informes.md#pan-26)…) cambió después (la paga de hoy con el precio de cada contrato y el festivo): conviene llevarlo entero.
- **Cambios:** `a3870ae6`

### PAN-04

- **Fallaba:** El panel de salarios y el informe diario valoraban todas las cubetas al precio general, así que señalaban a gente que sí llegaba al mínimo y escondían a quien no llegaba.
- **Ahora:** Cada cubeta vale el precio de su variedad, igual que en el pago en vivo, y la cabecera aclara que el precio que enseña es solo el general.
- **Archivos:** `src/components/views/manager/WageShieldPanel.tsx`, `src/components/views/manager/DashboardView.tsx`, `src/services/analytics.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/WageShieldPanel.test.tsx` «nobody is shown below the minimum when the variety pays more (28 × $9 for 8 h)», «shows who really is below when the variety pays less (28 × $5 for 8 h)», «says that the price in the header is only the general one»; `src/components/views/manager/DashboardView.test.tsx` «gives the price of each variety to the panel and to the exported report»; `src/services/__tests__/analytics-daily-report.test.ts` «paga cada cubeta al precio de su variedad (general %d, Lapins %d)»
- **Cambios:** `74ab3cba`

### PAN-05

- **Fallaba:** Desde que el pago del panel usa las tarifas de los contratos, los datos de los siete últimos días se descargaban dos veces al abrir el panel o el análisis.
- **Ahora:** Se piden una sola vez, cuando ya se han leído las tarifas de los contratos.
- **Archivos:** `src/components/views/manager/WageShieldPanel.tsx`, `src/hooks/useCostAnalytics.ts`, `src/stores/contractRates.ts`, `src/stores/slices/intelligenceSlice.ts`, `src/stores/storeTypes.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/WageShieldPanel.test.tsx` «waits for the contracts before asking for the week: it is a big download, once is enough»; `src/hooks/useCostAnalytics.load.test.ts` «is asked for once, when the contracts are in», «contracts that could not be read do not leave the screen waiting»; `src/stores/contractRates.test.ts` «reading the same contracts again keeps the map (the week is not asked for again)»
- **Al unir:** En la versión antigua no pasa: lo trajo `44984d4a` ([NOM-30](03-nomina-y-precios.md#nom-30), [PAN-25](12-panel-mapa-e-informes.md#pan-25), [PAN-29](12-panel-mapa-e-informes.md#pan-29)) y van juntos.
- **Cambios:** `2f7e3a0c`

### PAN-06

- **Fallaba:** El panel llamaba «Sangrado Salarial» y «perdido hoy» al complemento hasta el mínimo, lo ponía con signo menos y hablaba de «Recolectores Críticos».
- **Ahora:** Se llama «Complemento hasta el mínimo» en el panel, en Nómina y al cerrar el día, sale sin signo menos, y la lista de quienes lo necesitan se llama «Con complemento hoy».
- **Archivos:** `src/components/views/manager/WageShieldPanel.tsx`, `src/components/modals/DaySettingsModal.tsx`, `src/components/views/manager/orchard-map/RowCard.tsx`, `src/utils/weeklyReportSections.ts`, `src/i18n/locales/es/dashboard.ts`, `src/i18n/locales/es/payroll.ts`, `src/i18n/locales/es/insights.ts`, `src/i18n/locales/es/manager2.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/WageShieldPanel.test.tsx` «the top-up is shown as money to add: no minus sign, no "lost" or "bleeding"»; `src/i18n/meaning.test.ts` «%s: the top-up is not a loss nor a danger»; `src/pages/Payroll.test.tsx` «says how many people needed the top-up»; `src/utils/weeklyReportExport.test.ts` «a top-up is a top-up: nobody was paid below the minimum»
- **Al unir:** Las claves de los textos conservan su nombre (dashboard.wage_bleeding y demás): cambia lo que dicen, en los tres idiomas. En el informe semanal, que sale en inglés, es «Minimum wage top-up» (weeklyReportSections.ts). La clave dayset.bkt_per_hr ya no existe: las cubetas por hora son dashboard.kpi.bins_per_hour.
- **Cambios:** `2844326f`

### PAN-07

- **Fallaba:** Una pantalla abierta al pasar la medianoche sumaba las cubetas, las horas y la paga de ayer a las de hoy.
- **Ahora:** Los datos del huerto que comparten las pantallas (cubetas, fichajes, horas y paga de hoy) miran la fecha de Nueva Zelanda una vez por minuto y empiezan solos el día nuevo; sin señal se conserva lo que hay y se vuelve a intentar. Las cifras de hoy de administración y las inspecciones de calidad no: siguen siendo las de ayer hasta volver a abrir la página.
- **Archivos:** `src/stores/storeSync.ts`, `src/stores/useHarvestStore.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/stores/newDay.test.ts` «starts the new day by itself (%s)», «without signal at midnight it keeps trying until the new day is loaded», «a scan of yesterday that is still on the phone stays waiting to be sent»
- **Cambios:** `dc8e70bb`

### PAN-08

- **Fallaba:** Las cubetas de ayer que un móvil subía por la mañana se sumaban a las cubetas y la paga de hoy en las pantallas abiertas.
- **Ahora:** Solo cuentan en el día en que se recogieron.
- **Archivos:** `src/stores/storeSync.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/stores/newDay.test.ts` «scans of yesterday that another phone uploads this morning are not counted as today»
- **Cambios:** `a38f983c`

### PAN-09

- **Fallaba:** Las cubetas y los fichajes que entraban justo mientras se abría la pantalla no salían en ella, y la oficina podía pasar el día con cubetas de menos.
- **Ahora:** Al abrirse la conexión en vivo se lee lo que entró en ese rato, y lo que llega mientras se actualiza ya no se borra.
- **Archivos:** `src/stores/storeSync.ts`, `src/utils/liveAgain.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/stores/storeSync.liveGap.test.ts` «buckets and clock-ins of that gap come in once the channel is open», «what arrives live while the phone catches up is not erased by the answer»; `src/utils/liveAgain.test.ts` «the first opening only asks for what happened since the load, once»
- **Al unir:** src/utils/liveAgain.ts (creado en `7d4f5f11`, [ENV-13](04-sin-senal-y-envios.md#env-13)) también lo usan el chat y logística.
- **Cambios:** `636184d8`

### PAN-10

- **Fallaba:** Con la red lenta, todo el equipo salía con cero cubetas hasta que terminaba de cargar lo demás.
- **Ahora:** Las cubetas de cada persona salen en cuanto se lee el equipo.
- **Archivos:** `src/stores/storeSync.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/stores/storeSync.loadState.test.ts` «slow network: when the team counts as read, the buckets of each one are already there»
- **Cambios:** `3e89235e`

### PAN-11

- **Fallaba:** Cuando la carga normal fallaba, la de reserva volvía a contar las cubetas borradas.
- **Ahora:** La carga de reserva tampoco cuenta las cubetas borradas.
- **Archivos:** `src/stores/storeSync.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/stores/readStatus.test.ts` «the simple load used after a failure does not bring back deleted buckets»
- **Cambios:** `8e4c4602`

### PAN-12

- **Fallaba:** El registro de auditoría solo enseñaba los últimos 100, unas pocas horas en temporada, y el archivo exportado llevaba solo esos 100.
- **Ahora:** Se puede pedir cualquier fecha, cargar más y exportar todo lo que cumple los filtros, y se dice si queda algo fuera.
- **Archivos:** `src/components/AuditLogViewer.tsx`, `src/hooks/useAuditLogs.ts`, `src/repositories/audit.repository.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/AuditLogViewer.test.tsx` «says there are more, and loads them», «the file has every change of the filters, not only the ones on screen», «says when the file does not reach the oldest changes, and when it could not be made», «a year typed with six digits is not asked for: it is not a date»; `src/repositories/audit.paging.test.ts` «goes on after the last row without skipping or repeating the ones with the same time», «the days are New Zealand days, both included whole», «the export has every change of the filters, and asks only for the columns of the file», «a huge export stops at the maximum and says so»; `src/hooks/useAuditLogs.test.ts` «asks for the next page after the last row, and knows when there are no more», «exactly one page of changes: there are no more»
- **Al unir:** auditRepository.query desaparece: ahora son queryPage y queryAll. Hay textos nuevos audit.* en los tres idiomas.
- **Cambios:** `307df049`, `fc5dad8d`, `bddeaefe`

### PAN-13

- **Fallaba:** Si no se podía leer el registro de auditoría, la pantalla decía que no había cambios.
- **Ahora:** Dice que no se ha podido leer.
- **Archivos:** `src/components/AuditLogViewer.tsx`, `src/hooks/useAuditLogs.ts`, `src/repositories/audit.repository.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/AuditLogViewer.test.tsx` «a failed read is not shown as "no changes"»
- **Cambios:** `307df049`

### PAN-14

- **Fallaba:** En el registro de auditoría, el filtro de ajustes no encontraba nunca nada, y los precios y los cierres de día no se podían filtrar.
- **Ahora:** El filtro usa el nombre de verdad de cada tabla y tiene también los precios, los cierres de día y las cubetas, con nombres que se entienden.
- **Archivos:** `src/components/AuditLogViewer.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/AuditLogViewer.test.tsx` «can be asked for one day: from and to are plain calendar dates»
- **Al unir:** `33bdc8de` añadió después las cubetas (bucket_records), que dejan rastro desde `6a9844dd` ([BDD-12](10-permisos-y-servidor.md#bdd-12)). La prueba solo mira el filtro de ajustes.
- **Cambios:** `307df049`, `33bdc8de`

### PAN-15

- **Fallaba:** Un registro borrado, o un apunte de la app como la aprobación de unas horas, salía en el registro de auditoría pero no se podía abrir para ver qué era.
- **Ahora:** Se puede abrir cualquiera y ver lo que había.
- **Archivos:** `src/components/AuditLogViewer.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/AuditLogViewer.test.tsx` «a deleted record can be opened to see what it was»
- **Al unir:** La prueba solo mira el registro borrado.
- **Cambios:** `307df049`

### PAN-16

- **Fallaba:** Con el servidor caído, las pantallas de quien lleva un equipo enseñaban 0 cubetas, 0 dólares, el equipo vacío y ninguna fila.
- **Ahora:** Dicen que no se ha podido cargar y dejan reintentar, o enseñan lo último leído avisando de que lo es.
- **Archivos:** `src/stores/loadState.ts`, `src/hooks/useOrchardLoad.ts`, `src/components/common/LoadState.tsx`, `src/stores/storeSync.ts`, `src/stores/slices/orchardMapSlice.ts`, `src/components/views/team-leader/HomeView.tsx`, `src/components/views/team-leader/TasksView.tsx`, `src/components/views/team-leader/TeamView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/team-leader/team-leader.loadFailed.test.tsx` «nothing could be read: says so instead of zeros and the morning checks, and tries again with my orchard», «not read is not "no pickers"», «rows not read: does not invite to assign them again»; `src/stores/storeSync.loadState.test.ts` «nothing read yet: each part says it failed», «failing after a good read keeps the data, marked as the last one read»
- **Al unir:** loadState.ts, useOrchardLoad.ts y LoadState.tsx son archivos nuevos y los usan muchas otras pantallas: tienen que entrar primero. LoadState.tsx nació en `849038ff` ([CHA-04](11-chat-y-avisos.md#cha-04)), y el campo loadState está en src/stores/storeTypes.ts y src/stores/useHarvestStore.ts.
- **Cambios:** `5a9e5ee0`

### PAN-17

- **Fallaba:** Al abrir la app con poca señal, las pantallas del equipo enseñaban como de hoy las cifras que el móvil guardaba de otro día.
- **Ahora:** Hasta que se leen las de hoy sale un guion. Si no se pueden leer, en «Configurar equipo» el número de activos es el último que guardó el móvil, con el aviso de que son datos guardados; las cubetas siguen con guion.
- **Archivos:** `src/components/views/team-leader/HomeView.tsx`, `src/components/views/team-leader/TeamView.tsx`, `src/components/views/team-leader/TasksView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/team-leader/team-leader.loadFailed.test.tsx` «opening the app with a slow signal: the crew of the phone, but no figures of today yet», «still loading: no buckets of today yet for the people kept on the phone», «still loading with the rows of the phone: no map of 0 blocks and no progress of 0 % yet»
- **Cambios:** `ed48f982`

### PAN-18

- **Fallaba:** Si una lectura fallaba, administración veía ceros o «no hay huertos», y los totales cambiaban al buscar.
- **Ahora:** Dice que no se ha podido leer, con un botón para reintentar, y los totales no cambian.
- **Archivos:** `src/components/ui/LoadFailedNotice.tsx`, `src/hooks/useAdmin.ts`, `src/pages/Admin.tsx`, `src/pages/admin/AdminUsersTab.tsx`, `src/pages/admin/AdminOrchardsTab.tsx`, `src/services/admin.service.ts`, `src/repositories/admin.repository.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useAdmin.test.ts` «a failed read is said and can be retried; the numbers are unknown, not zero», «searching or filtering changes the list, not the totals»; `src/pages/Admin.test.tsx` «a failed read says so with retry, not «no orchards»»; `src/pages/admin/AdminComplianceTab.test.tsx` «a figure that could not be read is a dash with retry, not a zero»
- **Al unir:** LoadFailedNotice.tsx es una pieza nueva que usan ya otras pantallas.
- **Cambios:** `adb7d2ba`

### PAN-19

- **Fallaba:** La pestaña de cumplimiento de administración enseñaba siempre los mismos porcentajes inventados, y cada huerto salía con 0 personas y 0 cubetas.
- **Ahora:** Cuenta datos reales: a cuántas personas se les completó el mínimo, documentos caducados, turnos sin salida, días sin cerrar, y las personas y cubetas de hoy en cada huerto.
- **Archivos:** `src/pages/admin/AdminComplianceTab.tsx`, `src/pages/admin/AdminOrchardsTab.tsx`, `src/repositories/admin.repository.ts`, `src/services/admin.service.ts`, `src/hooks/useAdmin.ts`, `src/pages/Admin.tsx`, `src/config/navigation/admin.nav.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/pages/admin/AdminComplianceTab.test.tsx` «shows people topped up, expired documents and days not closed from real data», «never claims legal compliance nor shows a percentage»; `src/repositories/admin.repository.test.ts` «lists only orchards in use and invents no figure», «today per orchard: people (not shifts) checked in and buckets without rejects», «days not closed: worked days without a closed row, past the 1000-row page»; `src/pages/Admin.test.tsx` «shows real figures per orchard and no compliance percentage»
- **Cambios:** `adb7d2ba`

### PAN-20

- **Fallaba:** Si no se podían leer los datos, el panel, los equipos y el mapa decían cero cubetas, que no había gente o que el huerto no tenía bloques.
- **Ahora:** Dicen que no se ha podido leer, conservan lo último leído y dejan reintentar.
- **Archivos:** `src/components/common/OrchardReadNotice.tsx`, `src/components/ui/LoadFailedNotice.tsx`, `src/stores/storeSync.ts`, `src/stores/slices/orchardMapSlice.ts`, `src/stores/storeTypes.ts`, `src/components/views/manager/DashboardView.tsx`, `src/components/views/manager/TeamsView.tsx`, `src/components/views/manager/MapToggleView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/stores/readStatus.test.ts` «nothing answered: failed, and ok again when it works», «people came but not the buckets: failed (0 buckets would be false)», «%s fails: failed, and what was loaded stays»; `src/components/views/manager/DashboardView.test.tsx` «says so with retry, not "No Harvest Data Yet"», «people kept on the device but no buckets: no zeros as if they were today»; `src/components/views/manager/TeamsView.test.tsx` «people not read (%s): never "No Team Members Yet"»; `src/components/views/manager/MapToggleView.test.tsx` «blocks %s: says when they could not be read»; `src/pages/Manager.test.tsx` «"no blocks or rows" banner only when they were read (%s)»
- **Al unir:** dataStatus y blocksStatus son datos nuevos del store de la app (blocksLoading desaparece) y los leen panel, equipos, mapa, ajustes y análisis: este arreglo va antes que `93a0396b` ([PAN-53](12-panel-mapa-e-informes.md#pan-53)) y `5c11ae09` ([NOM-36](03-nomina-y-precios.md#nom-36)). OrchardReadNotice y LoadFailedNotice son compartidos. LoadFailedNotice.tsx lo creó `adb7d2ba` ([PAN-18](12-panel-mapa-e-informes.md#pan-18)): va antes.
- **Cambios:** `8e4c4602`

### PAN-21

- **Fallaba:** El panel y la cabecera decían «En directo», «Seguridad activa» y «Cumple» sin comprobarlo, también sin señal, y con cero cubetas ponían en su lugar el número de personas.
- **Ahora:** Enseñan el huerto y cuántas cubetas de hoy hay en el servidor, y ninguna cifra si no se han leído.
- **Archivos:** `src/components/common/TrustBadges.tsx`, `src/pages/Manager.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/TrustBadges.test.tsx` «claims nothing it has not checked: no security, compliance or live badge», «with no buckets says 0, not the number of people», «says no figure while the buckets are not read (%s)»; `src/pages/Manager.test.tsx` «the header names the orchard, without saying «Live» (it said so with no signal too)»
- **Cambios:** `8e4c4602`, `311098ae`

### PAN-22

- **Fallaba:** El mapa de calor contaba las cubetas rechazadas, usaba el mismo objetivo para todas las filas, sumaba un día de más en «7 días» y «30 días» y enseñaba ceros si no se podía leer.
- **Ahora:** Cuenta las cubetas buenas contra el objetivo de cada fila, en los días que dice, y avisa cuando no se ha podido leer.
- **Archivos:** `src/components/views/manager/HeatMapView.tsx`, `src/services/analytics-trends.service.ts`, `src/repositories/analytics-trends.repository.ts`, `src/services/harvestMetrics/buckets.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/HeatMapView.test.tsx` «could not be read: says so with retry, no zeros nor "No harvest data yet"»; `src/services/__tests__/analytics-trends.service.test.ts` «each row against its own target; rejects and buckets without a row do not count»
- **Al unir:** `18709880` ([PAN-23](12-panel-mapa-e-informes.md#pan-23)) hace después que el mapa no enseñe la respuesta tardía de otro periodo u otro huerto.
- **Cambios:** `38f2b284`

### PAN-23

- **Fallaba:** En el mapa de calor, la respuesta tardía de otro periodo o de otro huerto se quedaba puesta como si fuera la elegida.
- **Ahora:** Solo cuenta la respuesta de lo que está elegido.
- **Archivos:** `src/components/views/manager/HeatMapView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/HeatMapView.test.tsx` «a slow answer of the period chosen before does not replace the current one»
- **Cambios:** `18709880`

### PAN-24

- **Fallaba:** La lista de filas sumaba el día entero de quien estaba en la fila y lo comparaba con ciento cincuenta cubetas puestas a mano, con un «En directo» y unas coordenadas inventadas.
- **Ahora:** Cuenta las cubetas recogidas en cada fila contra el objetivo de esa fila y enseña el ritmo medido, o nada.
- **Archivos:** `src/components/views/manager/RowListView.tsx`, `src/hooks/useOrchardMap.ts`, `src/services/harvestMetrics/buckets.ts`, `src/components/views/manager/MapToggleView.tsx`, `src/components/views/manager/OrchardMapView.tsx`, `src/pages/Manager.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/RowListView.test.tsx` «counts the buckets of the row against its own target, without rejects or deleted», «shows the measured pace of the row, or nothing; no made-up ETA», «has no LIVE badge nor made-up coordinates or variety», «without blocks lists 1..totalRows with no target to compare against»; `src/services/harvestMetrics/buckets.test.ts` «counts by row and leaves out buckets without a row»
- **Al unir:** src/services/harvestMetrics/buckets.ts es nuevo y compartido (countsAsBucket, bucketsByRow, bucketsPerHour, bucketsToTons, tonsToBuckets, DEFAULT_ROW_TARGET). Cuánto pesa una cubeta se decide solo ahí, y qué cubeta cuenta en el mapa y en los paneles, también. La paga (pay.ts y su copia pay-rules.ts), timesheetLogic.ts, admin.repository.ts, la función api-v1 y dos funciones de la base (buckets_priced_today y buckets_keeping_variety, de `20261224121000`, [HUE-14](13-huertos-y-temporadas.md#hue-14), [NOM-44](03-nomina-y-precios.md#nom-44)) descartan las rechazadas por su cuenta: si cambia esa regla, hay que cambiarla en todos. `fe2bfa90` ([CUB-26](05-escaner-y-cubetas.md#cub-26), [NOM-53](03-nomina-y-precios.md#nom-53)) decide en qué fila se apunta cada cubeta.
- **Cambios:** `38f2b284`

### PAN-25

- **Fallaba:** El panel enseñaba cifras sin base: lo que faltaba para la meta no cuadraba con las toneladas, el ritmo usaba la hora de llegada de las cubetas, la comparación con ayer siempre era cero y avisaba de descansos que nadie apunta.
- **Ahora:** Una cubeta pesa 25 kg en todas partes, el ritmo usa la hora de cada escaneo sin contar las rechazadas, y lo que no se puede saber ya no sale.
- **Archivos:** `src/components/views/manager/DashboardView.tsx`, `src/components/views/manager/GoalProgress.tsx`, `src/components/views/manager/PerformanceFocus.tsx`, `src/components/views/manager/VelocityChart.tsx`, `src/services/harvestMetrics/drilldown.ts`, `src/stores/slices/intelligenceSlice.ts`, `src/services/analytics.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/generatedDay.test.tsx` «dashboard: buckets, pace, cost, people, tons and what is left»; `src/components/views/manager/DashboardView.test.tsx` «pace: by scan time, without rejects, over the time worked when the day has just started»; `src/services/__tests__/analytics.service.test.ts` «a goal that falls on another day has no time (before: a time without saying which day)»; `src/components/views/manager/WageShieldPanel.test.tsx` «nobody working: neither "100%" nor "everyone reaches the minimum"»; `src/services/harvestMetrics/buckets.test.ts` «one bucket weighs the same in both directions»
- **Al unir:** El peso de la cubeta y el ritmo salen de src/services/harvestMetrics/buckets.ts, creado en `38f2b284` ([PAN-22](12-panel-mapa-e-informes.md#pan-22), [PAN-24](12-panel-mapa-e-informes.md#pan-24)): va antes.
- **Cambios:** `44984d4a`

### PAN-26

- **Fallaba:** El informe del día que se descarga decía siempre que los datos eran de ese momento y que no quedaba nada por enviar.
- **Ahora:** Dice cuándo se leyeron los datos por última vez y, si se descarga sin señal, cuántas cubetas siguen sin enviar en ese aparato.
- **Archivos:** `src/components/views/manager/DashboardView.tsx`, `src/services/analytics.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/DashboardView.test.tsx` «the exported report says when the data was last read and what is still on this device»
- **Al unir:** El archivo tiene una columna más al final, «Holiday Premium ($)»: avisar a quien lo abra con una plantilla.
- **Cambios:** `44984d4a`

### PAN-27

- **Fallaba:** La meta por hora de la gráfica de ritmo era la mitad de la fijada en los ajustes y bajaba cuando alguien se iba a casa.
- **Ahora:** Es la de los ajustes por cada persona que ha venido hoy.
- **Archivos:** `src/components/views/manager/DashboardView.tsx`, `src/components/views/manager/VelocityChart.tsx`
- **Base de datos:** no cambia
- **La vigila:** sin prueba propia. Ninguna prueba mira la línea de la meta de esa gráfica.
- **Cambios:** `44984d4a`

### PAN-28

- **Fallaba:** El panel ponía por debajo de la media a gente que ese día no había venido, y esa gente bajaba la media.
- **Ahora:** Solo cuenta a quien ha venido hoy.
- **Archivos:** `src/components/views/manager/PerformanceFocus.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/PerformanceFocus.test.tsx` «people who did not come today are neither below average nor lower it»
- **Cambios:** `44984d4a`

### PAN-29

- **Fallaba:** En las gráficas de los últimos días, los turnos de noche se partían a medianoche y, si no se leían los precios, salían con el de hoy sin decirlo.
- **Ahora:** El turno entero cuenta en el día en que empezó y, si falta un dato, la gráfica lo dice y deja reintentar. Si las horas y las cubetas ya se habían leído y no se pueden poner al día, se quedan las últimas cifras sin decirlo.
- **Archivos:** `src/services/analytics-trends.service.ts`, `src/hooks/useCostAnalytics.ts`, `src/components/views/manager/CostAnalyticsView.tsx`, `src/components/views/manager/WageShieldPanel.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/services/analytics-trends.service.test.ts` «un turno de noche se paga entero el día en que empezó», «con los precios ya cargados no los vuelve a pedir; sin poder leerlos, falla (antes pagaba todo al precio general sin decirlo)»; `src/components/views/manager/CostAnalyticsView.test.tsx` «a trend that could not be read says so with retry, not an empty chart»; `src/components/views/manager/WageShieldPanel.test.tsx` «a trend that could not be read says so with retry»
- **Al unir:** Lo de quedarse con las últimas cifras sin decirlo viene de un cambio posterior, `fc0680dd` ([PAN-62](12-panel-mapa-e-informes.md#pan-62)), que guarda la semana en memoria (src/services/payInputs.ts).
- **Cambios:** `44984d4a`

### PAN-30

- **Fallaba:** En el panel de un equipo, las cifras de toda la semana salían bajo el título «Hoy».
- **Ahora:** Salen bajo «Esta semana».
- **Archivos:** `src/components/views/manager/TeamDrawer.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/TeamDrawer.test.tsx` «the figures of the week are not called "today", nor buckets "bins"»
- **Cambios:** `b8f35391`

### PAN-31

- **Fallaba:** La línea del objetivo diario en el gráfico del informe semanal salía mal calculada.
- **Ahora:** Es el objetivo diario que hay puesto en Ajustes.
- **Archivos:** `src/hooks/useWeeklyReport.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useWeeklyReport.load.test.ts` «the line of the chart is the daily target of the orchard (it was divided by 30)»
- **Al unir:** Va con el resto del informe semanal, que es un solo cambio (`b8f35391`).
- **Cambios:** `b8f35391`

### PAN-32

- **Fallaba:** En el informe semanal, dos equipos cuyos líderes se llaman igual se sumaban como uno, y dos personas con el mismo nombre podían salir en el equipo equivocado.
- **Ahora:** Cada equipo y cada persona se distinguen por su ficha, no por el nombre.
- **Archivos:** `src/hooks/useWeeklyReport.ts`, `src/components/views/manager/WeeklyReportView.tsx`, `src/utils/weeklyReportSections.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useWeeklyReport.real.test.ts` «two leaders with the same name are two teams»; `src/utils/weeklyReportExport.test.ts` «the team table finds its people by id, also with two people of the same name»; `src/utils/weeklyReportSections.test.ts` «someone else with the same name is not that person»
- **Al unir:** Va con el resto del informe semanal, que es un solo cambio (`b8f35391`).
- **Cambios:** `b8f35391`

### PAN-33

- **Fallaba:** Si no se podía leer el pago de la semana, el informe semanal enseñaba 0 horas y 0 $ y se podía exportar así.
- **Ahora:** Lo dice, deja reintentar y no deja exportar.
- **Archivos:** `src/hooks/useWeeklyReport.ts`, `src/components/views/manager/WeeklyReportView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/WeeklyReportView.test.tsx` «a week that could not be read is not a week of zeros, and is not exported», «only the charts failed: the paid figures stay»; `src/hooks/useWeeklyReport.load.test.ts` «the pay of the week could not be read by any means: says so, and retry reads it again», «the charts could not be read: the buckets are the paid ones, not 0»
- **Al unir:** Va con el resto del informe semanal, que es un solo cambio (`b8f35391`).
- **Cambios:** `b8f35391`

### PAN-34

- **Fallaba:** Al pasar a otro huerto, el informe semanal podía quedarse con las cifras o los gráficos del anterior.
- **Ahora:** Se vacía al cambiar de huerto y no mezcla datos de los dos.
- **Archivos:** `src/hooks/useWeeklyReport.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useWeeklyReport.load.test.ts` «a late answer of the previous orchard does not replace the one on screen», «moved to another orchard whose week cannot be read: nothing of the previous one stays», «nor its charts (they go into the exported report)»
- **Al unir:** Va con el resto del informe semanal, que es un solo cambio (`b8f35391`).
- **Cambios:** `b8f35391`, `b56ad900`

### PAN-35

- **Fallaba:** Cuando el servidor de nómina no respondía, el informe semanal calculaba sin la tarifa de los contratos y cortaba el turno de noche del domingo al lunes.
- **Ahora:** Usa las mismas reglas que la nómina: la tarifa de cada día y el turno de noche entero en el día en que empezó. Solo cuenta lo de ese huerto y su salario mínimo: a quien trabajó el mismo día en otro, o si otro huerto tiene un mínimo más alto, le puede salir distinto que en la nómina.
- **Archivos:** `src/hooks/useWeeklyReport.ts`, `src/repositories/pay-rates.repository.ts`, `src/stores/contractRates.ts`
- **Base de datos:** `20261224091000_keep_past_pay_rates.sql`: Hace falta: columnas contracts.hourly_rate_history y harvest_settings.min_wage_history, con las tarifas anteriores y hasta qué día valieron. El informe lee la primera cuando el servidor de nómina no responde: sin ella, ese cálculo da error y no sale la paga. Las crea `b0bf1ecd`.
- **La vigila:** `src/hooks/useWeeklyReport.calc.test.ts` «un turno de noche se paga entero el día en que empezó, y solo cuentan los días pedidos», «la tarifa del contrato de ese día es su mínimo, como en nómina», «cada día con el mínimo que valía: uno subido el 1 de abril no sube el 30 de marzo»
- **Al unir:** Va con el resto del informe semanal, que es un solo cambio (`b8f35391`).
- **Cambios:** `b8f35391`, `b0bf1ecd`

### PAN-36

- **Fallaba:** Al tocar un día del gráfico semanal, el complemento al mínimo salía siempre como 0 $, y las personas, las toneladas y el coste por cubeta no salían.
- **Ahora:** Salen los datos de verdad de ese día, o un guion si no se saben.
- **Archivos:** `src/hooks/useWeeklyReport.ts`, `src/components/views/manager/weekly-report/DayDetailPanel.tsx`, `src/services/analytics-trends.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useWeeklyReport.load.test.ts` «the detail of a day has its real cost per bucket and top-up»; `src/components/views/manager/weekly-report/DayDetailPanel.test.tsx` «renders dash for missing values»
- **Al unir:** Va con el resto del informe semanal, que es un solo cambio (`b8f35391`). `fc0680dd` ([PAN-62](12-panel-mapa-e-informes.md#pan-62)) cambió después de dónde se leen esas cifras (src/services/payInputs.ts, archivo nuevo).
- **Cambios:** `b8f35391`

### PAN-37

- **Fallaba:** El informe impreso juzgaba a la gente con un objetivo inventado de 2 cubetas por hora.
- **Ahora:** Usa el objetivo del huerto y, si no lo hay, no juzga a nadie.
- **Archivos:** `src/utils/weeklyReportCharts.ts`, `src/utils/weeklyReportSections.ts`, `src/utils/weeklyReportExport.ts`, `src/components/views/manager/WeeklyReportView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/utils/weeklyReportExport.test.ts` «the target is the one of the orchard, and nobody is judged against an invented one»; `src/utils/weeklyReportCharts.test.ts` «returns the 4 brackets without judging them»
- **Al unir:** Va con el resto del informe semanal, que es un solo cambio (`b8f35391`).
- **Cambios:** `b8f35391`

### PAN-38

- **Fallaba:** El informe semanal decía que cobraba por debajo del mínimo la gente que había necesitado el complemento.
- **Ahora:** Dice quién necesitó el complemento, porque con él ya cobra el mínimo.
- **Archivos:** `src/utils/weeklyReportCharts.ts`, `src/utils/weeklyReportSections.ts`, `src/utils/weeklyReportExport.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/utils/weeklyReportExport.test.ts` «a top-up is a top-up: nobody was paid below the minimum»; `src/utils/weeklyReportCharts.test.ts` «marks who needed a top-up; a rounded cent is not below the minimum»
- **Al unir:** Va con el resto del informe semanal, que es un solo cambio (`b8f35391`). Desde `e6ebcbf0` ([NOM-56](03-nomina-y-precios.md#nom-56)) no cuenta a quien cobra por horas (ver esa fila).
- **Cambios:** `b8f35391`

### PAN-39

- **Fallaba:** En el informe semanal, las horas de cada día, los días trabajados y el coste de cada día eran una estimación, con 8 horas por persona y el coste medio por cubeta.
- **Ahora:** Son las horas, los días y el dinero que se pagan de verdad.
- **Archivos:** `src/utils/weeklyReportDays.ts`, `src/utils/weeklyReportCharts.ts`, `src/utils/weeklyReportSections.ts`, `src/utils/weeklyReportExport.ts`, `src/hooks/useWeeklyReport.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/utils/weeklyReportExport.test.ts` «hours, days and cost of each day are the ones paid, not 8 hours per person»; `src/utils/weeklyReportCharts.test.ts` «adds up each day of everyone»
- **Al unir:** Todo el informe semanal es un solo cambio (`b8f35391`): weeklyReportDays.ts (nuevo), weeklyReportCharts.ts, weeklyReportSections.ts, weeklyReportExport.ts, useWeeklyReport.ts y WeeklyReportView.tsx van juntos. Los tocan después `1c39a270` ([ARR-02](15-arranque-y-android.md#arr-02), [NOM-38](03-nomina-y-precios.md#nom-38)) (guardar el archivo), `9bf0228a` ([NOM-02](03-nomina-y-precios.md#nom-02)) (tildes en Excel) y `e6ebcbf0` ([NOM-56](03-nomina-y-precios.md#nom-56)) (paga por horas): coger la última versión.
- **Cambios:** `b8f35391`

### PAN-40

- **Fallaba:** Los domingos, el informe impreso llevaba las fechas de la semana siguiente.
- **Ahora:** Lleva las fechas de la semana de pago, del lunes hasta hoy.
- **Archivos:** `src/utils/weeklyReportExport.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/utils/weeklyReportExport.test.ts` «the period is the pay week so far, also on a Sunday (it used to be the next week)»
- **Al unir:** Va con el resto del informe semanal, que es un solo cambio (`b8f35391`).
- **Cambios:** `b8f35391`

### PAN-41

- **Fallaba:** El informe semanal contaba cada cubeta como 13.5 kg cuando el resto de pantallas usa 25 kg.
- **Ahora:** Las toneladas salen con el mismo peso por cubeta en todas partes.
- **Archivos:** `src/utils/weeklyReportExport.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/utils/weeklyReportExport.test.ts` «tons use the same weight per bucket as every screen»
- **Al unir:** Va con el resto del informe semanal, que es un solo cambio (`b8f35391`). El peso sale de bucketsToTons, en src/services/harvestMetrics/buckets.ts. Ese archivo es nuevo, de `38f2b284` ([PAN-22](12-panel-mapa-e-informes.md#pan-22), [PAN-24](12-panel-mapa-e-informes.md#pan-24)).
- **Cambios:** `b8f35391`

### PAN-42

- **Fallaba:** En el archivo y en el informe semanal, la columna del código de cada persona llevaba un código interno.
- **Ahora:** Lleva el código de su etiqueta.
- **Archivos:** `src/utils/weeklyReportExport.ts`, `src/utils/weeklyReportSections.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/utils/weeklyReportExport.test.ts` «the sticker is the code of the person, and with the holiday premium the columns add up to the total»
- **Al unir:** Va con el resto del informe semanal, que es un solo cambio (`b8f35391`).
- **Cambios:** `b8f35391`

### PAN-43

- **Fallaba:** En una semana con festivo, las columnas del archivo del informe semanal no sumaban el total de cada persona.
- **Ahora:** El plus de festivo tiene su propia columna y la suma cuadra.
- **Archivos:** `src/utils/weeklyReportExport.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/utils/weeklyReportExport.test.ts` «the sticker is the code of the person, and with the holiday premium the columns add up to the total»
- **Al unir:** Cambian las columnas del archivo: «Bins/Hr» pasa a «Buckets/Hr», «Below Minimum» a «Needed Top-Up», y al final hay dos nuevas, «Holiday Premium ($)» y «Hourly Pay ($)» (esta la añade `e6ebcbf0`, [NOM-56](03-nomina-y-precios.md#nom-56)).
- **Cambios:** `b8f35391`

### PAN-44

- **Fallaba:** En festivo, las líneas del cierre del día no sumaban el total, y un porcentaje de horas se llamaba cumplimiento.
- **Ahora:** Sale el plus de festivo, las líneas suman el total y ese porcentaje ya no está.
- **Archivos:** `src/components/views/manager/DayClosureButton.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/DayClosureButton.test.tsx` «on a public holiday the lines add up to the total»
- **Al unir:** `e6ebcbf0` ([NOM-56](03-nomina-y-precios.md#nom-56)) puso después lo pagado por horas en su propia línea.
- **Cambios:** `e0cd7904`

### PAN-45

- **Fallaba:** La confirmación de cerrar el día salía sin formato, con «Cancelar» y «Confirmar» pegados como texto.
- **Ahora:** Es una ventana de verdad y el botón rojo espera un segundo, así un doble toque no cierra el día.
- **Archivos:** `src/components/views/manager/DayClosureButton.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/DayClosureButton.test.tsx` «the confirmation is a real dialog on the screen, with Cancel well apart from Confirm», «a second tap in the same place does not confirm: the red button wakes up after a moment»
- **Al unir:** DayClosureButton.module.css se ha borrado: no hay que recuperarlo. `62ab74c4` ([HOR-60](01-fichajes-y-horas.md#hor-60)) usa después el mismo botón para volver a cerrar un día reabierto: conservar la versión final de DayClosureButton.tsx.
- **Cambios:** `c06e480f`

### PAN-46

- **Fallaba:** La previsión mezclaba el día de hoy a medias y las cubetas rechazadas, suponía ochenta cubetas por persona y decía cero cuando no había datos.
- **Ahora:** Usa solo días completos de cosecha, tres como mínimo, y lo que se recogió de verdad, y dice cuándo faltan días o no se ha podido leer.
- **Archivos:** `src/services/predictions.service.ts`, `src/components/views/manager/PredictionsCard.tsx`, `src/repositories/analytics-trends.repository.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/__tests__/predictions.service.test.ts` «today is not over: its half day does not bring the forecast down», «rejected buckets are not harvest», «with fewer than three complete days there is no forecast (it said 0 buckets and 1 person)», «the crew needed comes from what each person really picked those days, not from 80 a day», «the quality trend looks only at graded buckets: ungraded is not rejected», «a failed read is a failure, not a forecast of zero»; `src/components/views/manager/PredictionsCard.test.tsx` «says it could not be read, and retry reads it (it disappeared)», «without enough days it says so, with no zeros and no "Stable"»
- **Cambios:** `e0cd7904`

### PAN-47

- **Fallaba:** Si no se podían revisar los escaneos del día, el escudo antifraude decía que no había anomalías, con la etiqueta «Demo».
- **Ahora:** Dice que no se ha podido leer, deja reintentar y enseña a qué hora se comprobó.
- **Archivos:** `src/components/views/manager/AnomalyDetectionView.tsx`, `src/services/fraud-detection.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/AnomalyDetectionView.dismiss.test.tsx` «%s that could not be read are not «no anomalies»», «a checked day without anomalies says when it was checked, not «Demo»»; `src/services/fraud-detection.service.test.ts` «falla cuando edge function devuelve error», «listing dismissals offline fails: with an empty list what was dismissed came back as open»
- **Cambios:** `74658982`

### PAN-48

- **Fallaba:** La pantalla de análisis llevaba siempre la etiqueta «Datos en vivo», también sin señal.
- **Ahora:** Esa etiqueta se ha quitado, porque nada comprobaba que fuera verdad.
- **Archivos:** `src/components/views/manager/InsightsView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/InsightsView.test.tsx` «has no «Live data» badge: nothing checks it, and offline it was false»
- **Cambios:** `74658982`

### PAN-49

- **Fallaba:** El escudo antifraude tenía un filtro que siempre estaba a 0, porque el servidor nunca da ese tipo de aviso.
- **Ahora:** Solo salen los filtros de los avisos que existen.
- **Archivos:** `src/components/views/manager/anomaly/anomaly.constants.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/anomaly/anomaly.constants.test.ts` «incluye "all" + las 4 types que el servidor produce (sin «Post-pickup», siempre a 0)»
- **Cambios:** `74658982`

### PAN-50

- **Fallaba:** Una alerta descartada en el escudo antifraude volvía a salir en la siguiente comprobación o con la siguiente cubeta de esa persona.
- **Ahora:** Sigue descartada todo el día. Las de velocidad y las de comparación con la fila vuelven a salir si cambia su gravedad, a más o a menos; las de escaneos repetidos y las de fuera de horario no vuelven.
- **Archivos:** `src/services/fraud-detection.service.ts`, `supabase/functions/detect-anomalies/index.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/fraud-detection.service.test.ts` «%s: the next bucket of that person does not bring back what was dismissed today»; `src/test/edge/detect-anomalies.peers.test.ts` «keeps the same time on every check, so a dismissed one does not come back»
- **Al unir:** La función detect-anomalies y la app van juntas. La clave de lo descartado cambió (día y gravedad): lo descartado ese mismo día antes de instalar la versión nueva puede volver a salir una vez.
- **Cambios:** `74658982`, `a9c97591`

### PAN-51

- **Fallaba:** En el escudo antifraude, la comparación de cada persona con el resto de su fila dejaba sin aviso casos que debía avisar.
- **Ahora:** Se compara con la media de las demás personas de la fila, también cuando son pocas.
- **Archivos:** `supabase/functions/detect-anomalies/index.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/test/edge/detect-anomalies.peers.test.ts` «the average is of the others: with oneself in it, 2 or 3 people in a row could never reach 3 times», «someone twice as fast is not flagged»
- **Cambios:** `74658982`

### PAN-52

- **Fallaba:** En Equipos, todo el personal que mueve cubetas salía activo aunque no hubiera fichado.
- **Ahora:** Cuenta quién ha fichado, quién está en descanso y quién de ausencia.
- **Archivos:** `src/components/views/manager/teams/RunnersSection.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/teams/RunnersSection.test.tsx` «counts who is here today, not who is on the roster»
- **Cambios:** `7f9cc4e1`

### PAN-53

- **Fallaba:** Con datos sin leer, la cabecera del mapa, los costes de hoy, el recuento de personal y las invitaciones enseñaban ceros.
- **Ahora:** Enseñan un guion o ninguna cifra, lo dicen y dejan reintentar.
- **Archivos:** `src/components/views/manager/OrchardMapView.tsx`, `src/components/views/manager/CostAnalyticsView.tsx`, `src/components/views/manager/InsightsView.tsx`, `src/components/views/manager/TeamsView.tsx`, `src/components/views/manager/teams/TeamsToolbar.tsx`, `src/components/common/invitations/InvitationsPanel.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/OrchardMapView.unread.test.tsx` «not read: a dash, never a zero», «only the blocks failed: people and buckets keep their figure»; `src/components/views/manager/CostAnalyticsView.test.tsx` «harvest of today not read: says so instead of $0 and 0 buckets»; `src/components/views/manager/InsightsView.test.tsx` «people not read: no «0 pickers» badge»; `src/components/views/manager/teams/TeamsToolbar.test.tsx` «people not read: no «0 staff loaded»»; `src/components/common/invitations/InvitationsPanel.test.tsx` «invitations not read: the tabs do not count zero»
- **Al unir:** Necesita dataStatus y blocksStatus del store de la app (`8e4c4602`, [PAN-20](12-panel-mapa-e-informes.md#pan-20)).
- **Cambios:** `93a0396b`

### PAN-54

- **Fallaba:** En el código quedaba un modo de prácticas que solo ponía el cartel «datos de prueba»: ningún botón lo encendía y los datos seguían siendo los de verdad.
- **Ahora:** Se ha quitado; para practicar se usa una base de demostración aparte.
- **Archivos:** `src/components/SimulationBanner.tsx`, `src/components/views/manager/DashboardEmptyState.tsx`, `src/components/views/manager/DashboardView.tsx`, `src/stores/storeTypes.ts`, `src/stores/useHarvestStore.ts`
- **Base de datos:** no cambia
- **La vigila:** sin prueba propia. Es una retirada: no queda código que vigilar.
- **Al unir:** Si la otra versión usa simulationMode del almacén, hay que quitarlo también allí.
- **Cambios:** `08ec28e1`

### PAN-55

- **Fallaba:** Para quien lleva un equipo, la lista de filas medía todas sobre 60 cubetas y contaba las rechazadas, y el mapa daba por terminada con unas pocas cubetas una fila sin objetivo propio.
- **Ahora:** La lista y el mapa miden cada fila con su propio objetivo, o con 100 cubetas si no tiene, y no cuentan las rechazadas.
- **Archivos:** `src/components/views/team-leader/TasksView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/team-leader/TasksView.test.tsx` «the target of a row is the one of the row, not the buckets per hour of a picker»
- **Al unir:** Usa DEFAULT_ROW_TARGET y bucketsByRow() de src/services/harvestMetrics/buckets.ts (`38f2b284`, [PAN-22](12-panel-mapa-e-informes.md#pan-22), [PAN-24](12-panel-mapa-e-informes.md#pan-24)), que hizo lo mismo en el mapa del manager.
- **Cambios:** `18709880`

### PAN-56

- **Fallaba:** En Ajustes, dejar vacío un número o escribir algo que no se entiende lo cambiaba a 0 o a otra cifra.
- **Ahora:** Vuelve el valor que había y, si lo escrito no se entiende, lo dice. En «Meta de Cubetas / Hora» vuelve sin decir nada.
- **Archivos:** `src/components/views/manager/settings/SettingsFormComponents.tsx`, `src/components/ui/InlineEdit.tsx`, `src/hooks/useSettings.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/settings/SettingsFormComponents.test.tsx` «text that is not a number changes nothing and goes back to the last value on leaving», «typed key by key, a text that ends up ambiguous goes back to the value there was, not to half of it»; `src/components/ui/ui-input.test.tsx` «number mode: leaving it empty cancels (a tap by mistake), nothing is saved»; `src/hooks/useSettings.save.test.ts` «un campo que vuelve a lo guardado no tiene nada que guardar»
- **Al unir:** Usa src/utils/bringIntoView.ts, archivo nuevo (`a274edc7`, [TXT-09](14-textos-e-idiomas.md#txt-09)).
- **Cambios:** `c67f899f`, `47a1e78e`, `35e42887`

### PAN-57

- **Fallaba:** Un objetivo de 12.5 toneladas se guardaba bien pero se veía como 13.
- **Ahora:** Se ve el número que está guardado.
- **Archivos:** `src/components/views/manager/settings/SettingsFormComponents.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/settings/SettingsFormComponents.test.tsx` «shows the number that is saved: a target of 12.5 t is not 13»
- **Cambios:** `ca5d5419`

### PAN-58

- **Fallaba:** Con los ajustes abiertos en dos ordenadores, guardar solo la hora de inicio devolvía la meta de toneladas y las cubetas por hora antiguas de esa pantalla.
- **Ahora:** Solo se guarda lo que se ha tocado, y las cubetas por hora que la pantalla sube sola nunca bajan un objetivo más alto.
- **Archivos:** `src/hooks/useSettings.ts`, `src/repositories/settings.repository.ts`, `src/services/settings.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useSettings.save.test.ts` «cambiar solo la hora no devuelve la meta ni el mínimo por hora que tenía la pantalla», «si otra persona ya puso un objetivo más alto, la subida automática no lo da por guardado»; `src/repositories/settings.repository.test.ts` «only raises: the database checks the stored value is lower»
- **Al unir:** useSettings.ts reúne varios arreglos de esta lista: guardar solo lo tocado, quién cambia el mínimo por hora y el motivo del interruptor de avisos. Vale la última versión: `35e42887` dejó de guardar un valor devuelto al que había, y `f3402f07` ([HUE-19](13-huertos-y-temporadas.md#hue-19)) cambió después cómo se reconocen las variedades sin nombre (isKnownVariety, de src/i18n/varietyLabel.ts, archivo nuevo).
- **Cambios:** `9353b026`, `47c4ce61`, `35e42887`

### PAN-59

- **Fallaba:** Lo que guardaba otra persona en los ajustes borraba lo que se estaba escribiendo en ese momento.
- **Ahora:** Lo de la otra persona se ve y lo que se está escribiendo no se pierde.
- **Archivos:** `src/hooks/useSettings.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useSettings.save.test.ts` «lo que guarda otra persona llega, y lo que se está escribiendo no se pierde», «lo escrito mientras se guarda sigue pendiente», «al cambiar de huerto, lo escrito para el anterior no se queda en el nuevo»
- **Cambios:** `9353b026`

### PAN-60

- **Fallaba:** El buscador de Equipos no encontraba a quien recolecta y respondía que el huerto no tenía equipos.
- **Ahora:** Busca por nombre o número de pegatina, enseña a la persona dentro de su equipo y, si nadie coincide, lo dice una vez. Si también coincide su team leader, el equipo sale entero y cerrado, y hay que abrirlo para ver a la persona.
- **Archivos:** `src/components/views/manager/TeamsView.tsx`, `src/components/views/manager/TeamLeaderCard.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/TeamsView.search.test.tsx` «"%s" finds the picker inside the open card of the leader», «a leader found by name keeps the whole team, closed», «also finds a picker without a leader», «nobody matches is not an orchard without teams»
- **Al unir:** Usa matchesSearch y searchWords de src/utils/searchText.ts, creado en `26ea8189` ([CTA-15](09-cuentas-e-invitaciones.md#cta-15), [CTA-17](09-cuentas-e-invitaciones.md#cta-17), [TXT-20](14-textos-e-idiomas.md#txt-20)).
- **Cambios:** `ee1240ba`, `9d85e029`

### PAN-61

- **Fallaba:** En Ajustes, al escribir el objetivo de cubetas por hora saltaba al mínimo con la primera tecla, y escribir 12 dejaba 42.
- **Ahora:** Se puede escribir entero, y el mínimo se comprueba al salir del campo.
- **Archivos:** `src/components/views/manager/settings/SettingsFields.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/settings/SettingsFormComponents.test.tsx` «writes 12 key by key without the minimum getting in between», «below the minimum goes up to it on leaving; emptied, back to what it was»
- **Al unir:** `6bd0bdb5` ([TXT-27](14-textos-e-idiomas.md#txt-27), [TXT-28](14-textos-e-idiomas.md#txt-28)) cambia después, en el mismo archivo, el aviso del candado.
- **Cambios:** `35e42887`

### PAN-62

- **Fallaba:** Cada vez que se entraba en el panel, en Análisis o en el informe semanal se descargaban otra vez las cubetas de toda la semana, unos 3 MB en un huerto grande.
- **Ahora:** Se descargan una vez y al volver solo se pide lo que ha cambiado; sin señal quedan a la vista las últimas cifras.
- **Archivos:** `src/services/payInputs.ts`, `src/services/analytics-trends.service.ts`, `src/repositories/analytics-trends.repository.ts`, `src/services/harvestMetrics/buckets.ts`, `src/stores/storeSyncLogic.ts`, `src/config/queryClient.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/weekOfPay.test.tsx` «is not downloaded again when going back to the dashboard within a minute», «is the same for Insights, and read once for the pay and for the totals», «later on only what changed is asked for, and the chart says what a full read would say», «a shift corrected on this phone is seen at once, not a minute later», «without signal the last figures stay; when there were none, it says so»
- **Al unir:** La base de datos no cambia: usa la hora del último cambio (updated_at) que cubetas y fichajes ya guardaban en la versión antigua. Va después de `44984d4a` ([PAN-29](12-panel-mapa-e-informes.md#pan-29)) y `2f7e3a0c` ([PAN-05](12-panel-mapa-e-informes.md#pan-05)).
- **Cambios:** `fc0680dd`
