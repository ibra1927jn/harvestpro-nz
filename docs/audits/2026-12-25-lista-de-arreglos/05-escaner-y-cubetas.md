# Escáner, cubetas y pantalla del runner

33 arreglos. Volver a la [lista general](../2026-12-25-lista-de-arreglos.md) o al [índice por archivo](por-archivo.md).

### CUB-01

- **Fallaba:** El cierre del día de ayer seguía puesto por la mañana en un móvil sin señal y no dejaba escanear.
- **Ahora:** El cierre solo vale para su día, así que por la mañana se puede escanear aunque no haya señal.
- **Archivos:** `src/stores/dayClosed.ts`, `src/stores/storeSync.ts`, `src/stores/useHarvestStore.ts`, `src/stores/storeTypes.ts`, `src/hooks/useRunnerData.ts`, `src/components/common/DayClosedBanner.tsx`, `src/components/views/manager/DayClosureButton.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/integration/field-no-signal.integration.test.tsx` «nor with the app left open overnight, without a single unlock», «yesterday's closure does not block the first scans of today without signal»
- **Al unir:** Ayudante nuevo isDayClosed() en src/stores/dayClosed.ts: quien mire si el día está cerrado debe usarlo, no el dato suelto del store.
- **Cambios:** `399ad252`

### CUB-02

- **Fallaba:** Una cubeta podía quedar guardada en un día futuro.
- **Ahora:** La base de datos no acepta cubetas con más de 10 minutos de adelanto.
- **Archivos:** ninguno de la app
- **Base de datos:** `20261224021000_bucket_uploader.sql`: Tabla bucket_records: la función set_bucket_uploader(), con el disparador trg_set_bucket_uploader, rechaza una hora scanned_at con más de 10 minutos de adelanto (error SCAN_IN_FUTURE).
- **La vigila:** `supabase/tests/security/99_bucket_uploader.sql` «cannot record a bucket dated 5 days ahead»
- **Al unir:** El arreglo está solo en la base de datos y en la misma migración que la fila de la cuenta que envía la cubeta: se pone una vez.
- **Cambios:** `d64a8661`

### CUB-03

- **Fallaba:** No quedaba apuntado qué cuenta había enviado cada cubeta.
- **Ahora:** La base de datos apunta siempre la cuenta que la envía, sin cambiar quién la escaneó.
- **Archivos:** `src/types/database.types.ts`
- **Base de datos:** `20261224021000_bucket_uploader.sql`: Tabla bucket_records: columna nueva uploaded_by (la cuenta que envía la fila; vacía en las filas anteriores). La función set_bucket_uploader() y el disparador trg_set_bucket_uploader la ponen al insertar y no dejan cambiarla después.
- **La vigila:** `supabase/tests/security/99_bucket_uploader.sql` «cannot choose the uploader», «correcting a bucket does not change who uploaded it»
- **Al unir:** uploaded_by lo pone la base de datos y la app no lo manda. src/types/database.types.ts tiene que traer la columna: si se vuelve a generar, después de poner la migración.
- **Cambios:** `d64a8661`

### CUB-04

- **Fallaba:** La lista de runners cortaba los minutos desde el último escaneo.
- **Ahora:** El texto pasa a otra línea y se lee entero.
- **Archivos:** `src/components/views/runner/RunnersView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `e2e/mobile/i18n.spec.ts` «runner screens in ${locale}»
- **Cambios:** `e33d6b9c`

### CUB-05

- **Fallaba:** Al guardar una tanda de pegatinas pasaban segundos sin nada guardado, y si el móvil cerraba la app se perdía la tanda.
- **Ahora:** Cada pegatina se guarda en cuanto se lee, y si alguna no se puede guardar se dice cuántas hay que volver a escanear.
- **Archivos:** `src/services/offline.service.ts`, `src/stores/slices/bucketSlice.ts`, `src/stores/storeTypes.ts`, `src/hooks/useRunnerData.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/stores/batchScan.test.ts` «saves the whole batch in one write, and only then recalculates, once», «one sticker that cannot be stored does not take the others with it»; `src/pages/Runner.scan.test.tsx` «each bucket is on the phone, with its own time, as soon as it is read (the app may be killed)»; `src/hooks/useRunnerData.test.ts` «saves each sticker as it is read, and says at the end how many were not saved»
- **Al unir:** queueBuckets() y addBuckets() son nuevos, y queueBucket() pasa por ellos: offline.service.ts y bucketSlice.ts van juntos.
- **Cambios:** `a22cb736`, `9a16f941`

### CUB-06

- **Fallaba:** Las pegatinas que nadie tenía en ese móvil, por ejemplo la de alguien que empezaba ese día, se dejaban fuera sin decirlo y esas cubetas no se pagaban.
- **Ahora:** Se guardan para revisar, se marcan al escanear y salen en la pantalla del runner hasta que el servidor dice de quién son, y un número escrito a mano que nadie tiene se pregunta antes de guardarlo.
- **Archivos:** `src/hooks/useRunnerData.ts`, `src/components/modals/ScannerModal.tsx`, `src/components/views/runner/LogisticsView.tsx`, `src/services/scanLookup.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/pages/Runner.scan.test.tsx` «are marked while scanning, kept with their time, and all still on screen later», «is asked about before it is kept: a slip of the finger is not a bucket the manager has to chase», «can still be kept with one tap (somebody taken on today)»; `src/hooks/useRunnerData.test.ts` «keeps the stickers that belong to nobody on this phone, and names them»
- **Al unir:** El motivo de una pegatina que tampoco conoce el servidor (UNKNOWN_BADGE) se dice ahora con src/i18n/serverErrorText.ts (`122b411d`, [HOR-57](01-fichajes-y-horas.md#hor-57), [PER-01](02-personas-y-contratos.md#per-01), [TXT-07](14-textos-e-idiomas.md#txt-07)…).
- **Cambios:** `32bad997`, `9a16f941`, `0c2ec067`

### CUB-07

- **Fallaba:** Leer la pegatina de una persona o un cartel con una dirección web en «Escanear bin» creaba un bin falso.
- **Ahora:** No crea nada: dice de quién es la pegatina y deja apuntarle una cubeta, y pregunta antes de dar de alta un código que parece de una persona.
- **Archivos:** `src/hooks/useRunnerData.ts`, `src/services/scanLookup.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/pages/Runner.scan.test.tsx` «a picker's sticker does not become a bin; the bucket can be recorded in one tap», «a web address does not become a bin», «a code that looks like a picker ID and like no bin is asked about first»
- **Cambios:** `9a16f941`

### CUB-08

- **Fallaba:** Si una cubeta rechazada se enviaba otra vez y se rechazaba por otro motivo, el móvil del runner seguía enseñando el primero.
- **Ahora:** Enseña el último.
- **Archivos:** `src/hooks/useRunnerData.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useRunnerData.test.ts` «a bucket sent again and refused for something else shows the new reason»
- **Cambios:** `54dfc2c4`

### CUB-09

- **Fallaba:** Si entraban escaneos mientras se leía el día por primera vez, alguna cubeta salía dos veces en pantalla.
- **Ahora:** Cada cubeta cuenta una sola vez.
- **Archivos:** `src/stores/storeSync.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/stores/storeSync.paging.test.ts` «no bucket is counted twice»
- **Cambios:** `d99690b5`

### CUB-10

- **Fallaba:** Los demás móviles solo se enteraban de las cubetas nuevas, así que una ya corregida seguía contando en ellos como antes.
- **Ahora:** Con señal, la que pasa a otra persona o se devuelve cambia al momento, y la que se quita de la paga deja de contar en un minuto.
- **Archivos:** `src/stores/storeSync.ts`, `src/repositories/store-sync.repository.ts`, `src/types/database.types.ts`
- **Base de datos:** `20261224120000_bucket_corrections.sql`: Función nueva buckets_taken_out_today: dice qué cubetas de hoy se han quitado de la paga en un huerto, solo su identificador, a las cuentas de ese huerto y a administración, nómina y RR. HH. Índice nuevo idx_bucket_records_taken_out en bucket_records para que sea rápida.
- **La vigila:** `src/stores/storeSync.bucketCorrections.test.ts` «moved to another person: it changes owner, it is not added twice», «taken out of the pay, for whoever may read it: it leaves; put back: it returns», «leaves the counts and the bin of the runner within a minute; what has not been sent yet stays»; `supabase/tests/security/99_bucket_corrections.sql` «learns that it was taken out today», «cannot ask what was taken out in another orchard»
- **Al unir:** Sin la migración no falla nada, pero esos móviles siguen contando las cubetas quitadas. Va con «Corregir cubetas»: en la versión antigua ninguna pantalla cambiaba una cubeta ya guardada.
- **Cambios:** `3b99b12f`, `6a9844dd`

### CUB-11

- **Fallaba:** Cuando no se podían leer los datos, la pantalla del runner decía que había cero bins vacíos, nivel bajo y ningún runner en el huerto.
- **Ahora:** En la pantalla principal sale una raya, y en runners y almacén dice que no se ha podido leer y deja volver a intentarlo.
- **Archivos:** `src/components/views/runner/LogisticsView.tsx`, `src/components/views/runner/RunnersView.tsx`, `src/components/views/runner/WarehouseView.tsx`, `src/hooks/useRunnerWarehouse.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/runner/runner-views.loadFailed.test.tsx` «bins not read (%o): no zeros, no "low", no "safe"», «people not read: could not load, not "No runners"», «people read but not the vehicles: says so (a driver would look idle)»
- **Al unir:** Usa las piezas comunes src/components/common/LoadState.tsx (`849038ff`, [CHA-04](11-chat-y-avisos.md#cha-04), [CHA-05](11-chat-y-avisos.md#cha-05), [CHA-16](11-chat-y-avisos.md#cha-16)) y src/hooks/useOrchardLoad.ts (`5a9e5ee0`, [PAN-16](12-panel-mapa-e-informes.md#pan-16)).
- **Cambios:** `9ccf1e07`

### CUB-12

- **Fallaba:** La pantalla del runner decía «nivel seguro» de sol y daba un número de cubetas vacías que nadie había contado.
- **Ahora:** Solo enseña lo que se mide: los bins vacíos y el tiempo al sol del bin lleno que más lleva.
- **Archivos:** `src/components/views/runner/LogisticsView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/runner/runner-views-smoke.test.tsx` «claims nothing that is not measured: no "safe level" and no invented empty buckets»
- **Cambios:** `9a16f941`

### CUB-13

- **Fallaba:** En un móvil compartido, la lista de cubetas rechazadas no decía de quién eran.
- **Ahora:** Dice quién escaneó cada una.
- **Archivos:** `src/components/views/runner/LogisticsView.tsx`, `src/hooks/useRunnerData.ts`, `src/services/offline.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/runner/runner-views-smoke.test.tsx` «on a shared phone it says who scanned the ones of another person»; `src/integration/shared-phone-buckets.integration.test.ts` «the runner screen says who scanned each refused bucket, and counts only what this account sends»
- **Cambios:** `b3a80ea9`

### CUB-14

- **Fallaba:** Cerrar el escáner con la X, con Atrás o con Escape tiraba las pegatinas leídas en la tanda sin decir nada.
- **Ahora:** Se cierre como se cierre, todas quedan guardadas y sale cuántas son.
- **Archivos:** `src/components/modals/ScannerModal.tsx`, `src/hooks/useBackCloses.ts`, `src/hooks/useRunnerData.ts`, `src/hooks/useScanRateLimit.ts`, `src/pages/Runner.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/pages/Runner.scan.test.tsx` «closing with %s keeps every bucket, and says how many were saved», «a sticker read just before closing is saved too»
- **Al unir:** ScannerModal ya no tiene batchMode ni onBatchScan: recibe batch y onAddOne, y onScan devuelve qué ha pasado con cada código. Ayudante nuevo useBackCloses(). Después cambian ScannerModal.tsx `8511647c` ([CUB-16](05-escaner-y-cubetas.md#cub-16)), `419c8b8a` ([CUB-30](05-escaner-y-cubetas.md#cub-30)), `40fe4bca` ([CUB-17](05-escaner-y-cubetas.md#cub-17)) y `74f801d4` ([CUB-17](05-escaner-y-cubetas.md#cub-17)), y useScanRateLimit.ts `657f6ae6` ([CUB-29](05-escaner-y-cubetas.md#cub-29)): conviene llevar los dos enteros.
- **Cambios:** `9a16f941`

### CUB-15

- **Fallaba:** La segunda cubeta de una misma persona en una tanda no se contaba y nadie lo decía.
- **Ahora:** Sale que ya está en el lote, con un botón para sumar otra cubeta que no apunta nada si el día está cerrado, y la cámara nunca suma sola una repetida.
- **Archivos:** `src/components/modals/ScannerModal.tsx`, `src/hooks/useRunnerData.ts`, `src/hooks/useScanRateLimit.ts`, `src/services/scanLookup.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/pages/Runner.scan.test.tsx` «the second bucket of the same person is announced as repeated, with one tap to add it», «a sticker held in front of the camera, or two at once, is one bucket each», «+1 bucket does not save a bucket the server will refuse», «nor does the +1 bucket of Scan Bin»
- **Cambios:** `9a16f941`, `0c2ec067`

### CUB-16

- **Fallaba:** Si el bin se llenaba a mitad de una tanda, el resto de las cubetas se guardaba sin bin y solo lo decía un mensaje de tres segundos.
- **Ahora:** El aviso, que pide escanear el siguiente bin, se queda a la vista hasta cerrar el escáner; lo que se lea mientras tanto sigue guardándose sin bin, pero se paga igual.
- **Archivos:** `src/components/modals/ScannerModal.tsx`, `src/hooks/useRunnerData.ts`, `src/pages/Runner.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/pages/Runner.scan.test.tsx` «keeps saying so while the scanner is open: what is read now goes without a bin»
- **Al unir:** El aviso pasa de useRunnerData.ts (binFilled) a ScannerModal.tsx (notice) por Runner.tsx: los tres archivos van juntos, encima de `9a16f941` ([CUB-06](05-escaner-y-cubetas.md#cub-06), [CUB-14](05-escaner-y-cubetas.md#cub-14), [CUB-15](05-escaner-y-cubetas.md#cub-15)…), que guarda cada cubeta en cuanto se lee. En la versión antigua la tanda entera quedaba en el mismo bin.
- **Cambios:** `8511647c`

### CUB-17

- **Fallaba:** El marco amarillo del escáner seguía moviéndose por dentro después de cerrarlo, aunque ya no se viera, y gastaba batería hasta cerrar la app.
- **Ahora:** El marco se para al cerrar el escáner.
- **Archivos:** `src/components/modals/ScannerModal.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/modals/ScannerModal.camera.test.tsx` «nothing keeps moving once the scanner is closed»
- **Al unir:** `40fe4bca` buscaba el marco al cerrar, cuando ya no estaba en la página, y no paraba nada: vale lo que dejó `74f801d4`, que lo guarda al abrir la cámara.
- **Cambios:** `40fe4bca`, `74f801d4`

### CUB-18

- **Fallaba:** Los dos botones de escanear quedaban al final de la página y había que bajar cada vez.
- **Ahora:** Están siempre a la vista encima del menú.
- **Archivos:** `src/components/views/runner/ScanBar.tsx`, `src/pages/Runner.tsx`, `src/components/views/runner/LogisticsView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/pages/Runner.scan.test.tsx` «are fixed above the menu, outside the animated tab, and hide while scanning»
- **Cambios:** `9a16f941`

### CUB-19

- **Fallaba:** En la app de Android el escáner no enseñaba ni la cámara ni un error, y no se sabía si faltaba el permiso.
- **Ahora:** Usa la cámara de la página cuando no está el lector del sistema, y dice si no hay cámara, si el permiso está denegado o si se ha cancelado.
- **Archivos:** `src/services/native-scanner.service.ts`, `src/components/modals/ScannerModal.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/modals/ScannerModal.native.test.tsx` «without the native reader it opens the web camera (%s)», «permission denied is said once, and it does not ask again by itself»; `src/services/__tests__/native-scanner.service.test.ts` «no camera, permission denied, question dismissed, or in use», «the Android app without the plugin in the project uses the web camera»
- **Al unir:** Cuidado: isNativePlatform() de native-scanner.service.ts ya no significa «es la app de Android», sino «tiene el lector de códigos». src/utils/saveFile.ts y src/utils/openWhenReady.ts la siguen usando para lo primero.
- **Cambios:** `9a16f941`

### CUB-20

- **Fallaba:** Un número de pegatina escrito a mano se pasaba a mayúsculas, y la cubeta podía ir a otra persona o a nadie.
- **Ahora:** Se busca tal como se ha escrito y, si no lo tiene nadie, sin mirar mayúsculas, y si hay varias personas posibles no se elige ninguna.
- **Archivos:** `src/services/scanLookup.ts`, `src/hooks/useRunnerData.ts`, `src/components/modals/ScannerModal.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/pages/Runner.scan.test.tsx` «a sticker in lower case belongs to its owner, and capitals do not matter», «two people whose IDs differ only in capitals: the exact one wins; if there is none, nobody is chosen»
- **Al unir:** Ayudante nuevo matchCode() en src/services/scanLookup.ts: también lo usa el alta de personas (src/stores/slices/crewSlice.ts).
- **Cambios:** `9a16f941`

### CUB-21

- **Fallaba:** Una cubeta rechazada por el servidor seguía contando en las cifras de ese móvil.
- **Ahora:** Deja de contar en cuanto se rechaza.
- **Archivos:** `src/stores/slices/intelligenceSlice.ts`, `src/components/views/manager/DashboardView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/stores/liveRecalculation.test.ts` «a bucket of this phone counts while it waits, and no longer once the server refuses it»; `src/components/views/manager/DashboardView.test.tsx` «the exported report says when the data was last read and what is still on this device»
- **Cambios:** `b3a80ea9`

### CUB-22

- **Fallaba:** Si la cuenta de quien escaneó una cubeta ya no existía, el servidor la rechazaba y no se pagaba.
- **Ahora:** Se guarda a nombre de quien la envía y se paga igual.
- **Archivos:** `supabase/functions/record-bucket/index.ts`
- **Base de datos:** no cambia
- **La vigila:** `supabase/functions/tests/record_bucket_test.ts` «shared phone: the bucket keeps who scanned it; if that account no longer exists it is still paid»
- **Al unir:** Qué cuenta envía cada cubeta queda en bucket_records.uploaded_by, que pone la base (`20261224021000`, [CUB-02](05-escaner-y-cubetas.md#cub-02), [CUB-03](05-escaner-y-cubetas.md#cub-03), `d64a8661`, [CUB-02](05-escaner-y-cubetas.md#cub-02), [CUB-03](05-escaner-y-cubetas.md#cub-03)): esa migración va también.
- **Cambios:** `b3a80ea9`

### CUB-23

- **Fallaba:** Si un código de pegatina se corregía o pasaba a otra persona, las cubetas que aún esperaban en un móvil se apuntaban a quien lo tiene ahora, o se rechazaban.
- **Ahora:** Cada cubeta va a quien tenía ese código a la hora en que se escaneó.
- **Archivos:** `supabase/functions/record-bucket/index.ts`
- **Base de datos:** `20261224123000_released_badges.sql`: Tabla nueva picker_released_codes, función keep_released_code y disparador trg_keep_released_code en pickers: guardan de quién era cada código y hasta cuándo, se cambie por donde se cambie.
- **La vigila:** `supabase/functions/tests/record_bucket_test.ts` «an ID given to somebody else: each bucket goes to who had it when it was scanned»; `supabase/tests/security/99_released_badges.sql` «the ID a person leaves is kept with the person», «cannot change who had an ID»
- **Al unir:** La migración va antes que la función record-bucket: sin esa tabla, las cubetas que llegan con el código de la pegatina se quedan esperando en el móvil.
- **Cambios:** `46aa4b25`

### CUB-24

- **Fallaba:** Una cubeta apuntada a otra persona, o escaneada dos veces, no se podía corregir en ninguna pantalla, y a alguien se le pagaba de más o de menos.
- **Ahora:** En «Corregir cubetas», administración y las cuentas de manager del huerto las pasan a quien las recogió, las quitan de la paga o las devuelven, siempre con un motivo; si el día o la semana de pago están cerrados, dice quién tiene que reabrirlos.
- **Archivos:** `src/components/views/bucket-fix/BucketFixView.tsx`, `src/components/views/bucket-fix/BucketFixDialog.tsx`, `src/repositories/bucket-corrections.repository.ts`, `src/pages/Manager.tsx`, `src/pages/Admin.tsx`, `src/components/views/manager/MoreMenuView.tsx`, `src/config/navigation/manager.nav.ts`, `src/config/navigation/admin.nav.ts`
- **Base de datos:** `20261224120000_bucket_corrections.sql`: Función nueva correct_buckets: pasa cubetas a otra persona, las quita de la paga (deleted_at) o las devuelve, de 1 a 1000 de una vez, todas o ninguna y con motivo. Solo administración, o manager en su huerto, con el código de dos pasos. No toca un día cerrado, ni una semana de pago cerrada (la para el disparador que bucket_records ya tenía, trg_block_closed_pay_week_buckets), y solo las pasa a gente de ese huerto o que trabajó allí ese día. La fila, la variedad y el precio no cambian; la hora tampoco, salvo una millonésima de segundo si la otra persona ya tenía una en ese mismo instante. Funciones nuevas bucket_people_of_day y buckets_of_person: lo que enseña la pantalla; `20261224030000_pay_week_closing.sql`: Hace falta y es de otro arreglo (`cce9b50b`, [NOM-16](03-nomina-y-precios.md#nom-16), [NOM-17](03-nomina-y-precios.md#nom-17), en «Nómina, precios y exportaciones»): la versión nueva de block_closed_pay_week_buckets impide también corregir cubetas mientras nómina está cerrando esa semana. La prueba 99_bucket_corrections.sql la usa y sin ella no arranca.
- **La vigila:** `src/components/views/bucket-fix/BucketFixView.test.tsx` «moves the chosen ones to who picked them, with a reason», ««Select all» leaves out what is already out or was moved here, and follows the times», «puts back one that was taken out by mistake», «on a closed day it says who reopens it, and changes nothing», «the server says no (%s): the dialog stays with the reason why»; `src/components/views/manager/MoreMenuView.test.tsx` «the manager on a phone reaches «Fix buckets»»; `src/pages/Admin.test.tsx` «corrects the buckets of the orchard it chooses»; `supabase/tests/security/99_bucket_corrections.sql` «moves a bucket to another person», «cannot correct buckets», «cannot correct without a reason», «a closed day says so», «a closed pay week says so», «all or nothing: one of a closed day stops the rest», «taken out of the pay», «put back in the pay»
- **Al unir:** Primero la migración: sin ella la pantalla no puede leer ni cambiar nada. Una cubeta quitada sigue en la tabla con deleted_at: todo lo que cuente cubetas tiene que dejarla fuera. Los textos son nuevos (bucketFix.ts en cada idioma) y se cargan desde su index.ts, y la pestaña nueva ('buckets') está en src/types/app.types.ts: sin ella no compila.
- **Cambios:** `6a9844dd`, `33bdc8de`, `910ef843`

### CUB-25

- **Fallaba:** «Corregir cubetas» y la nota que sale al cambiar la variedad de una fila escribían «Unknown» en las filas antiguas sin variedad.
- **Ahora:** La primera no pone nada, y la segunda dice «sin variedad».
- **Archivos:** `src/components/views/bucket-fix/BucketFixView.tsx`, `src/components/views/orchard-structure/OrchardStructureView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/bucket-fix/BucketFixView.test.tsx` «a row nobody gave a variety to does not show the word of the database»; `src/components/views/orchard-structure/OrchardStructureView.test.tsx` «one row: says how many keep it, next to the row»
- **Al unir:** Usa isKnownVariety, de src/i18n/varietyLabel.ts.
- **Cambios:** `54dfc2c4`

### CUB-26

- **Fallaba:** Con un equipo en dos filas, cada cubeta se apuntaba en la primera fila asignada aunque la persona estuviera en la otra, y si eran de distinta variedad salía a otro precio.
- **Ahora:** Se apunta en la fila donde está ahora esa persona, y un cambio de fila llega al móvil de runner en un minuto.
- **Archivos:** `src/services/harvestMetrics/rowTeams.ts`, `src/hooks/useRunnerData.ts`, `src/stores/storeSync.ts`, `src/repositories/store-sync.repository.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/pages/Runner.scan.test.tsx` «each bucket goes on the row where the team leader has that person now, not on the first one»; `src/services/harvestMetrics/rowTeams.test.ts` «the row the team leader moved them to, when it is one of theirs», «an old row that is no longer theirs does not count: the first assigned one»; `src/stores/storeSync.presence.test.ts` «reaches the runner's phone within a minute: the next buckets go on that row»; `src/stores/storeSync.loadState.test.ts` «the rows come in the same order on every phone: who has several takes the first one»
- **Al unir:** La regla es rowOfPerson, en rowTeams.ts: la usan la fila que se apunta, el precio de la persona y el del equipo.
- **Cambios:** `fe2bfa90`

### CUB-27

- **Fallaba:** Una cubeta rechazada primero y guardada después seguía saliendo en el panel del manager como no contada, y se podía pagar dos veces.
- **Ahora:** Deja de salir como rechazada en cuanto está guardada, y si no se puede comprobar se enseñan todas.
- **Archivos:** `src/repositories/rejected-scans.repository.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/repositories/rejected-scans.repository.test.ts` «a bucket refused first and saved later (day reopened) is no longer called rejected», «if that cannot be checked, all of them are shown»
- **Cambios:** `aee43de5`

### CUB-28

- **Fallaba:** Una cubeta con la hora dudosa seguía 7 días en el aviso como «Cuenta», con el nombre de antes, aunque ya se hubiera quitado de la paga o pasado a otra persona.
- **Ahora:** Se va del aviso si se quitó, y sale con el nombre de quien la tiene ahora.
- **Archivos:** `src/repositories/rejected-scans.repository.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/repositories/rejected-scans.repository.test.ts` «one with a doubtful time, corrected since: gone if it was taken out of the pay, with its new name if it was moved»
- **Al unir:** Es de una pantalla que solo existe en esta rama: va con «Corregir cubetas».
- **Cambios:** `54dfc2c4`

### CUB-29

- **Fallaba:** Si el móvil corregía su hora unos minutos hacia atrás con el escáner abierto, no se aceptaba ninguna pegatina nueva hasta que pasaba ese rato.
- **Ahora:** La pausa entre dos pegatinas ya no depende de la hora del móvil, y se sigue escaneando aunque la hora cambie.
- **Archivos:** `src/hooks/useScanRateLimit.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useScanRateLimit.real.test.ts` «keeps reading stickers when the phone clock is corrected %s»
- **Al unir:** Va encima de `9a16f941` ([CUB-14](05-escaner-y-cubetas.md#cub-14), [CUB-15](05-escaner-y-cubetas.md#cub-15)), que rehízo este archivo para las tandas de pegatinas. Las pruebas que paran el reloj tienen que parar también «performance».
- **Cambios:** `657f6ae6`

### CUB-30

- **Fallaba:** Cada pegatina leída abría en la app un reproductor de sonido nuevo que no se cerraba nunca, y tras unos cientos gastaba mucha memoria y batería aunque nadie tocara el móvil.
- **Ahora:** Un solo reproductor hace todos los pitidos y se para entre pegatina y pegatina; suenan igual que antes.
- **Archivos:** `src/services/feedback.service.ts`, `src/components/modals/ScannerModal.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/modals/ScannerModal.sound.test.tsx` «uses one sound engine for the whole shift, with the same beep for every sticker», «stops the engine between stickers and once the scanner is closed»
- **Al unir:** Los dos archivos juntos: el escáner ya no crea el sonido, llama a feedbackService.beep('scan').
- **Cambios:** `419c8b8a`

### CUB-31

- **Fallaba:** Una cubeta que no cabía en el móvil podía llegar al servidor aunque la pantalla dijera «Cubetas NO guardadas», y al escanearla otra vez contaba dos veces.
- **Ahora:** Una cubeta solo se envía cuando ya está guardada en el móvil, así que escanearla otra vez no la repite.
- **Archivos:** `src/services/bucket-upload.service.ts`, `src/services/offline.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/sendNow.integration.test.tsx` «a scan that does not fit on the phone («not saved») is not uploaded: it will be scanned again»
- **Al unir:** whenAllWritten() es nuevo en src/services/offline.service.ts y la subida de cubetas lo espera: los dos archivos juntos.
- **Cambios:** `b53b3550`

### CUB-32

- **Fallaba:** Cuando una cubeta no se aceptaba, el panel del manager enseñaba el texto del servidor, en inglés y con códigos, y con algunos motivos también la pantalla de quien la escaneó.
- **Ahora:** Las dos pantallas dicen por qué en el idioma de la app, como «se escaneó después de cerrar el día», y el panel añade si cuenta para la paga y qué hacer.
- **Archivos:** `src/components/common/syncTypeLabel.ts`, `src/components/common/RejectedScansAlert.tsx`, `src/components/common/FailedChangesBanner.tsx`, `src/components/common/messaging/ChatWindow.tsx`, `src/components/views/runner/LogisticsView.tsx`, `src/hooks/useRunnerData.ts`, `src/i18n/serverErrorText.ts`
- **Base de datos:** `20261224111000_reopen_day.sql`: La necesita aunque la creó `29484e9f` ([BDD-03](10-permisos-y-servidor.md#bdd-03), [HOR-60](01-fichajes-y-horas.md#hor-60)) (zona Fichajes y horas): función nueva reopen_day(huerto, día, motivo), con la que un admin reabre un día cerrado.
- **La vigila:** `src/components/common/syncTypeLabel.test.ts` «why a bucket was not accepted», «an unknown reason is one plain sentence»; `src/components/common/RejectedScansAlert.test.tsx` «counts rejected and flagged scans and lists who, when, by whom and why», «no server codes in %s»; `src/components/views/runner/runner-views-smoke.test.tsx` «says why in the language of the runner, without server codes»
- **Al unir:** syncTypeLabel.ts y RejectedScansAlert.tsx reconocen cada motivo por los códigos del servidor: si cambia uno, cambia aquí también. Desde `c1b84381` el panel dice que la cubeta se puede volver a enviar: va con el botón «Reintentar» (`aee43de5`, [ENV-33](04-sin-senal-y-envios.md#env-33)) y con poder reabrir un día (`29484e9f`, [BDD-03](10-permisos-y-servidor.md#bdd-03), [HOR-60](01-fichajes-y-horas.md#hor-60) y `62ab74c4`, [HOR-60](01-fichajes-y-horas.md#hor-60)). El mismo cambio quita los códigos del aviso de cambios sin enviar (FailedChangesBanner.tsx, de `e9c50d1d`, [ENV-12](04-sin-senal-y-envios.md#env-12)) y del «No enviado» del chat (ChatWindow.tsx).
- **Cambios:** `9d972a14`, `c1b84381`

### CUB-33

- **Fallaba:** El aviso de cubetas rechazadas prometía que el móvil que las escaneó podía enviarlas otra vez. Si alguien ha cerrado sesión en él, ya no las tiene.
- **Ahora:** Lo dicen el aviso y el manual: no cerrar sesión en ese móvil hasta arreglarlo.
- **Archivos:** `src/i18n/locales/en/sync.ts`, `src/i18n/locales/es/sync.ts`, `src/i18n/locales/fr/sync.ts`, `docs/MANUAL_OPERACIONES.md`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/RejectedScansAlert.test.tsx` «counts rejected and flagged scans and lists who, when, by whom and why»
- **Cambios:** `54dfc2c4`
