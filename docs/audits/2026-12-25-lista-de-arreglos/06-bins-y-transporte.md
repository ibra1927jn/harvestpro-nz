# Bins, transporte y flota

23 arreglos. Volver a la [lista general](../2026-12-25-lista-de-arreglos.md) o al [índice por archivo](por-archivo.md).

### BIN-01

- **Fallaba:** Con más de mil bins, el móvil de runner no los tenía todos y volvía a dar de alta uno que ya existía, y los contadores de logística se quedaban cortos.
- **Ahora:** Se leen todos los bins del huerto, sea cual sea el número.
- **Archivos:** `src/repositories/bin.repository.ts`, `src/repositories/logistics.repository.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/repositories/moreThan1000.test.ts` «bins on the runner phone and the logistics counters»
- **Cambios:** `a6763639`

### BIN-02

- **Fallaba:** Un cambio de bin hecho sin señal llegaba tarde y pisaba lo que otra persona había puesto después.
- **Ahora:** Lleva su hora y solo vale si nadie lo cambió más tarde.
- **Archivos:** `src/repositories/bin.repository.ts`, `src/services/bin.service.ts`, `src/services/sync-processors/bin.processor.ts`, `src/services/sync-processors/types.ts`, `src/services/sync.schemas.ts`, `src/hooks/useRunnerData.ts`, `src/utils/phoneClock.ts`, `src/services/rollCall.service.ts`
- **Base de datos:** `20261224061000_bin_state_time.sql`: bins.status_at guarda la hora del último cambio de estado; la pone bins_state_time() (disparador trg_bins_state_time), nunca futura, y si no llega ninguna usa la del servidor.
- **La vigila:** `src/repositories/bin.repository.test.ts` «con la hora del móvil solo cambia el bin si nadie lo cambió después»; `src/services/sync-processors/bin.processor.test.ts` «sends the time of the change, so that a late one does not overwrite a newer one»; `supabase/tests/security/99_bin_state_time.sql` «keeps the time of the phone», «a change without its time takes the time of the server», «a phone with a clock ahead cannot block later changes»
- **Al unir:** phoneClock.ts es un ayudante nuevo que salió de rollCall.service.ts; lo usan también useAttendance.ts y useRunnerData.ts.
- **Cambios:** `982a826d`

### BIN-03

- **Fallaba:** Con más de 1.000 bins, los totales de logística solo contaban los primeros 1.000.
- **Ahora:** Cuentan todos los bins.
- **Archivos:** `src/repositories/logistics.repository.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/repositories/moreThan1000.test.ts` «bins on the runner phone and the logistics counters»
- **Al unir:** Es getBinStatuses() de logistics.repository.ts, que ahora lee por páginas con fetchAllRows().
- **Cambios:** `a6763639`, `fbe6269d`

### BIN-04

- **Fallaba:** En el historial de viajes, las solicitudes canceladas salían primero y tapaban los viajes hechos.
- **Ahora:** Enseña todos los viajes terminados hoy, y las canceladas no salen.
- **Archivos:** `src/repositories/logistics.repository.ts`, `src/services/logistics-dept.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/repositories/logistics.repository.test.ts` «reads only the trips finished today in New Zealand, all of them»
- **Cambios:** `fbe6269d`

### BIN-05

- **Fallaba:** En el historial de viajes salía como conductor quien había pedido la recogida.
- **Ahora:** Sale el vehículo con quien lo conduce.
- **Archivos:** `src/repositories/logistics.repository.ts`, `src/services/logistics-dept.service.ts`, `src/components/views/logistics/HistoryTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/repositories/logistics.repository.test.ts` «returns the name and the driver of each vehicle»; `src/services/__tests__/logistics-dept.service.test.ts` «computes duration and maps vehicle names»
- **Cambios:** `fbe6269d`

### BIN-06

- **Fallaba:** Una solicitud de transporte asignada enseñaba un código interno en lugar del vehículo.
- **Ahora:** Sale el nombre del vehículo.
- **Archivos:** `src/components/views/logistics/RequestsTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/logistics/RequestsTab.test.tsx` «names the assigned vehicle, not its internal id»
- **Cambios:** `fbe6269d`

### BIN-07

- **Fallaba:** Logística decía que una solicitud estaba asignada, completada o cancelada antes de haber guardado el cambio.
- **Ahora:** Solo lo dice cuando el cambio está guardado en el móvil, y si no se puede guardar avisa.
- **Archivos:** `src/components/views/logistics/RequestsTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/logistics/RequestsTab.test.tsx` «says «completed» only when it was stored on the device»
- **Cambios:** `fbe6269d`

### BIN-08

- **Fallaba:** Un doble toque en completar, o una respuesta perdida por el camino, dejaba un aviso de conflicto permanente sobre un transporte ya completado.
- **Ahora:** Si ya está como se pidió cuenta como hecho, y completar o cancelar no se puede pedir dos veces seguidas.
- **Archivos:** `src/components/views/logistics/RequestsTab.tsx`, `src/services/optimistic-lock.service.ts`, `src/services/sync-processors/transport.processor.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/logistics/RequestsTab.test.tsx` «a double click completes it once; if it could not be stored, or it changes, it can be tapped again»; `src/services/sync-processors/transport.processor.test.ts` «completing or assigning again is done, and no conflict is recorded», «another vehicle, or cancelled meanwhile, is still a conflict»
- **Al unir:** withOptimisticLock() admite ahora isDone, que dice si la fila ya está como se pedía.
- **Cambios:** `e3ea4568`

### BIN-09

- **Fallaba:** La pantalla de logística del manager no se actualizaba sola: había que salir y volver a entrar para ver una recogida nueva.
- **Ahora:** Las recogidas, los bins y los vehículos cambian solos en la pantalla del manager.
- **Archivos:** `src/hooks/useLogistics.ts`, `src/hooks/useLogisticsHealth.ts`, `src/components/views/logistics/LogisticsWorkspace.tsx`, `src/components/views/manager/LogisticsView.tsx`, `src/pages/LogisticsDept.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/LogisticsView.live.test.tsx` «abre un solo canal y pide los datos una sola vez»; `e2e/mobile/logistics-live.spec.ts` «a pickup goes from the runner to the manager and back without reloading»
- **Al unir:** useLogisticsHealth y LogisticsWorkspace reciben ahora los datos de useLogistics: no deben abrir otro canal en vivo, porque dos con el mismo nombre se anulan y la pantalla deja de actualizarse sola.
- **Cambios:** `fbe6269d`

### BIN-10

- **Fallaba:** Si fallaba la lectura, la flota, los bins y las solicitudes se vaciaban o salían a cero, como si no hubiera ninguno.
- **Ahora:** Se queda lo último que se leyó con un aviso, y lo que nunca se pudo leer lo dice y deja volver a intentarlo.
- **Archivos:** `src/hooks/useLogistics.ts`, `src/hooks/useRunnerWarehouse.ts`, `src/services/logistics-dept.service.ts`, `src/repositories/logistics.repository.ts`, `src/components/views/logistics/LogisticsWorkspace.tsx`, `src/components/views/runner/WarehouseView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useLogistics.test.ts` «without signal keeps what was on screen and says so; it clears when it loads again»; `src/components/views/logistics/LogisticsWorkspace.loadFailed.test.tsx` «%s: could not load instead of empty and zeros»; `src/hooks/useRunnerWarehouse.test.ts` «sin cobertura se conservan los bins y mis solicitudes, y se avisa»; `src/components/views/runner/runner-views.loadFailed.test.tsx` «nothing read: no "critical", no "no requests", no "no inventory"»
- **Al unir:** Las lecturas de logística ahora fallan en vez de devolver una lista vacía: quien las llame tiene que tratar el fallo.
- **Cambios:** `fbe6269d`, `9ccf1e07`

### BIN-11

- **Fallaba:** El semáforo, el tiempo de recogida y la lista de runners de logística se calculaban con las horas trabajadas y no con las recogidas, y el semáforo se ponía en rojo con el primer bin.
- **Ahora:** Salen de las recogidas: las que siguen sin terminar, sean del día que sean, y las terminadas hoy.
- **Archivos:** `src/hooks/useLogisticsHealth.ts`, `src/services/logisticsMetrics/backlog.ts`, `src/services/logisticsMetrics/cycleTime.ts`, `src/services/logisticsMetrics/health.ts`, `src/services/logisticsMetrics/index.ts`, `src/components/views/manager/logistics/PickupSlaCard.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useLogisticsHealth.test.ts` «el tiempo medio va de pedir la recogida a completarla», «el ranking cuenta los bins de los viajes hechos hoy por quien los pidió»; `src/services/logisticsMetrics/health.test.ts` «la primera solicitud del día no enciende el rojo»; `src/services/logisticsMetrics/backlog.test.ts` «cada bin cuenta desde que se pide hasta que se recoge»
- **Al unir:** `7f9cc4e1` ([BIN-18](06-bins-y-transporte.md#bin-18)) añadió después que sin recogidas hoy no hay semáforo (tiene su propia fila) y toca los mismos ficheros: quedarse con la última versión y llevar src/services/logisticsMetrics/ entero.
- **Cambios:** `fbe6269d`

### BIN-12

- **Fallaba:** En un huerto sin nadie de logística, la petición de recogida de un runner no avisaba a nadie.
- **Ahora:** Al pedir una recogida se avisa a logística, y si el huerto no tiene a nadie de logística se avisa a los managers.
- **Archivos:** `src/hooks/useRunnerWarehouse.ts`
- **Base de datos:** `20261224060000_transport_request_reaches_someone.sql`: Función push_on_transport_request(), la que usan los disparadores trg_push_transport_insert y trg_push_transport_status de transport_requests: una solicitud nueva pone el aviso transport_new para logística y, si el huerto no tiene logística activa, para los managers, menos para quien la pidió. Los avisos de asignada y completada siguen igual.
- **La vigila:** `supabase/tests/security/98_push_outbox.sql` «event: without logistics staff → manager», «event: with logistics staff the manager is not notified»
- **Al unir:** El aviso lo pone la base de datos: la app del runner ya no manda un mensaje aparte, que siempre se rechazaba.
- **Cambios:** `55d277e4`

### BIN-13

- **Fallaba:** Un bin vaciado y usado otra vez el mismo día contaba también las cubetas de la primera vuelta y salía lleno enseguida.
- **Ahora:** Cuenta desde que se empieza a llenar de nuevo.
- **Archivos:** `src/services/bin.service.ts`, `src/hooks/useRunnerData.ts`, `src/components/views/runner/LogisticsView.tsx`, `src/types/app.types.ts`, `src/repositories/bin.repository.ts`
- **Base de datos:** `20261224061000_bin_state_time.sql`: bins.fill_started_at guarda cuándo empezó el llenado en curso; bins_state_time() lo pone cuando un bin vacío vuelve a usarse.
- **La vigila:** `src/hooks/useRunnerData.bins.test.ts` «starts again from zero after it was emptied», «still fills up with the buckets of this round»; `src/services/__tests__/bin.offline.test.ts` «an emptied bin counts only what went in since it was used again»; `supabase/tests/security/99_bin_state_time.sql` «an emptied bin starts a new fill when it is used again»
- **Cambios:** `982a826d`

### BIN-14

- **Fallaba:** Dos móviles sin señal que escaneaban la misma pegatina nueva creaban dos bins.
- **Ahora:** Sale uno solo, la oficina no puede repetir un código y el de un bin retirado lo recupera.
- **Archivos:** `src/utils/binId.ts`, `src/services/bin.service.ts`, `src/services/sync-processors/bin.processor.ts`, `src/repositories/bin.repository.ts`, `src/repositories/logistics.repository.ts`
- **Base de datos:** `20261224061000_bin_state_time.sql`: Tabla bins: columnas nuevas status_at y fill_started_at. Función bins_state_time() y disparador trg_bins_state_time: un bin retirado que vuelve a usarse empieza un llenado nuevo.
- **La vigila:** `src/services/__tests__/bin.offline.test.ts` «two phones without signal that scan the same new sticker register one bin»; `src/services/sync-processors/bin.processor.test.ts` «a bin that the office had retired is used again when its sticker is scanned»; `src/utils/binId.test.ts` «is the standard UUID v5 of the orchard and the sticker»; `src/services/logistics-fleet.test.ts` «does not add a second bin with a code already in use», «adding the code of a retired bin brings that bin back, empty»
- **Al unir:** La migración antes que la app. binId.ts es nuevo: la oficina y el móvil sacan de ahí el mismo identificador.
- **Cambios:** `982a826d`

### BIN-15

- **Fallaba:** Sin señal, el segundo cambio de una misma solicitud de transporte se rechazaba como si lo hubiera hecho otra persona.
- **Ahora:** Los cambios del mismo móvil llegan en orden y no chocan entre sí, y los de otra persona siguen sin pisarse.
- **Archivos:** `src/services/sync-processors/transport.processor.ts`, `src/services/sync-queue/orderGroup.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/integration/queue-same-record.integration.test.tsx` «assign and complete both arrive», «the change somebody else made in between is not overwritten»
- **Cambios:** `6da3d69b`, `e3ea4568`

### BIN-16

- **Fallaba:** Un cambio de transporte guardado sin señal que no decía de qué petición era se daba por enviado y se perdía.
- **Ahora:** Sale en la lista de lo que no se pudo enviar.
- **Archivos:** `src/services/sync-processors/transport.processor.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/sync-processors/transport.processor.test.ts` «a change without its request is refused, not lost in silence»
- **Cambios:** `6ad56192`

### BIN-17

- **Fallaba:** Sin señal, el estado de un bin nuevo podía llegar al servidor antes que el propio bin y perderse.
- **Ahora:** Primero se envía el bin y después su estado, con la hora en que se cambió.
- **Archivos:** `src/services/sync-queue/dispatchItem.ts`, `src/services/sync-queue/orderGroup.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/integration/queue-same-record.integration.test.tsx` «its status waits for its registration: on a bin that does not exist yet it would be lost», «a status saved by an older version (without its time) carries the time it was made»
- **Al unir:** El envío manda siempre la hora en la columna status_at de bins, que crea la migración 20261224061000_bin_state_time.sql (`982a826d`, [BIN-02](06-bins-y-transporte.md#bin-02), [BIN-13](06-bins-y-transporte.md#bin-13), [BIN-14](06-bins-y-transporte.md#bin-14)): va antes, porque sin esa columna el servidor no acepta el bin.
- **Cambios:** `6da3d69b`

### BIN-18

- **Fallaba:** Sin ninguna petición de recogida, o sin poder leerlas, logística decía que todo iba al día.
- **Ahora:** Sin peticiones no da ningún estado y, si no se han podido leer, lo dice y deja reintentar.
- **Archivos:** `src/components/views/manager/LogisticsView.tsx`, `src/components/views/manager/logistics/LogisticsHealthBanner.tsx`, `src/components/views/manager/logistics/PickupSlaCard.tsx`, `src/hooks/useLogistics.ts`, `src/hooks/useLogisticsHealth.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/logistics/LogisticsHealthBanner.test.tsx` «sin datos de hoy lo dice, sin «On Track»»; `src/hooks/useLogisticsHealth.test.ts` «sin solicitudes ni viajes hoy no hay semáforo: no se puede decir que va al día»; `src/components/views/manager/LogisticsView.live.test.tsx` «sin cobertura avisa de que lo que se ve no está al día»; `src/hooks/useLogistics.test.ts` «without signal keeps what was on screen and says so; it clears when it loads again»; `src/components/views/manager/logistics/PickupSlaCard.test.tsx` «no compara con una media de 7 días que nadie calcula»
- **Cambios:** `7f9cc4e1`

### BIN-19

- **Fallaba:** Al editar un vehículo se enviaba el formulario entero y se borraba, por ejemplo, la fecha de revisión que otra persona acababa de guardar.
- **Ahora:** El formulario solo envía lo que se ha cambiado, y si otra persona cambió el mismo dato se avisa en vez de pisarlo. El conductor y el estado, que se cambian en la propia tarjeta sin abrir el formulario, se guardan sin esa comprobación.
- **Archivos:** `src/components/views/logistics/FleetTab.tsx`, `src/components/views/logistics/LogisticsWorkspace.tsx`, `src/repositories/logistics.repository.ts`, `src/services/logistics-dept.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/logistics/fleetBins.test.tsx` «what somebody else saved while the form was open is not sent back», «the same field changed by somebody else: says so and closes the old form»; `src/services/logistics-fleet.test.ts` «from the edit form: only if the field is still as it was shown»
- **Al unir:** Usa ChangedMeanwhileError de src/utils/changedMeanwhileError.ts (`190f623b`, [PER-10](02-personas-y-contratos.md#per-10), [PER-12](02-personas-y-contratos.md#per-12), [PER-24](02-personas-y-contratos.md#per-24)…). `86497b85` ([BIN-20](06-bins-y-transporte.md#bin-20)), evita que repetir tras perder la respuesta cuente como un choque: van juntos.
- **Cambios:** `093e3180`

### BIN-20

- **Fallaba:** Desde que la app avisa cuando dos personas cambian el mismo vehículo, si se perdía la respuesta al guardar, al repetir decía que otra persona lo había cambiado.
- **Ahora:** Reconoce que el cambio ya está guardado.
- **Archivos:** `src/services/logistics-dept.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/logistics-fleet.test.ts` «from the edit form: saving again after a lost answer is not a clash»
- **Al unir:** Va después de `093e3180` ([BIN-19](06-bins-y-transporte.md#bin-19)), que creó ese aviso. En la versión antigua este fallo no existe.
- **Cambios:** `86497b85`

### BIN-21

- **Fallaba:** La casilla del conductor de un vehículo sin conductor se abría con «No driver» ya escrito, en inglés y como si fuera el nombre de alguien.
- **Ahora:** Se abre vacía, y un vehículo que lo tenga guardado así sale como si no tuviera conductor. En el historial de viajes todavía se lee «No driver».
- **Archivos:** `src/services/logistics-dept.service.ts`, `src/components/views/logistics/FleetTab.tsx`, `src/components/views/runner/RunnersView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/logistics/zones.language.test.tsx` «a vehicle without driver or zone says so, and its driver box opens empty»; `src/services/__tests__/logistics-dept.service.test.ts` «without driver or zone they are empty, also when the old text was saved as a name»
- **Al unir:** El servicio da ahora el conductor y la zona vacíos, no «No driver» ni «Unassigned»: una pantalla de la otra versión que los enseñe tal cual, o que compare con esos textos, dejaría un hueco.
- **Cambios:** `ffca6a66`

### BIN-22

- **Fallaba:** Un bin que nadie había colocado salía en la zona A1.
- **Ahora:** Dice «Sin zona».
- **Archivos:** `src/services/logistics-dept.service.ts`, `src/components/views/logistics/BinsTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/services/__tests__/logistics-dept.service.test.ts` «maps repository bins with status mapping»; `src/components/views/logistics/zones.language.test.tsx` «a bin nobody has placed has no zone (it said A1)»
- **Al unir:** La zona A1 la inventaba logistics-dept.service.ts: la primera prueba es la que lo vigila.
- **Cambios:** `ffca6a66`

### BIN-23

- **Fallaba:** En Logística, en los pedidos del runner y en los avisos del móvil, las filas, el almacén y las notas que pone la app salían en inglés, como «Zona Row 12».
- **Ahora:** Salen en el idioma de quien mira, como «Fila 12» y «Almacén», y lo que escribió una persona se queda como estaba.
- **Archivos:** `src/i18n/zoneLabel.ts`, `src/components/views/logistics/BinsTab.tsx`, `src/components/views/logistics/FleetTab.tsx`, `src/components/views/logistics/HistoryTab.tsx`, `src/components/views/logistics/RequestsTab.tsx`, `src/components/views/runner/RunnersView.tsx`, `src/components/views/runner/WarehouseView.tsx`, `supabase/functions/_shared/push-messages.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/logistics/zones.language.test.tsx` «requests: the row, the warehouse and the notes of the app; what a person wrote stays as it is», «history: from the row to the warehouse, and a vehicle that no longer exists»; `src/components/views/runner/runner-views-smoke.test.tsx` «mis solicitudes dicen el sitio en el idioma del runner»; `supabase/functions/_shared/push-outbox.test.ts` «says the row and the warehouse in the language of the phone (they are stored in English)»
- **Al unir:** La base sigue guardando «Row 12», «Warehouse» y las dos notas de la app en inglés, y tienen que seguir igual letra por letra. En la app lo traduce todo zoneLabel.ts (nuevo). En los avisos del móvil, push-messages.ts (función send-push) traduce solo la fila y el almacén, porque el aviso no lleva la nota, y tiene que usar las mismas palabras que la app.
- **Cambios:** `ffca6a66`
