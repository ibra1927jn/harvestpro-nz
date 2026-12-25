# Trabajo sin señal y envíos

38 arreglos. Volver a la [lista general](../2026-12-25-lista-de-arreglos.md) o al [índice por archivo](por-archivo.md).

### ENV-01

- **Fallaba:** Al cerrar sesión desde «Mi cuenta» o en el ordenador, o al caducar la sesión, se borraban sin avisar las cubetas que aún no se habían enviado.
- **Ahora:** Se cuentan las cubetas, los mensajes y los cambios sin enviar de quien sale y se pregunta antes de borrarlos, y si la sesión se pierde sola, lo que falta por enviar se queda en el móvil.
- **Archivos:** `src/services/pendingWork.service.ts`, `src/context/AuthContext.tsx`, `src/context/auth/authActions.ts`, `src/context/auth/useAuthLifecycle.ts`, `src/components/common/Header.tsx`, `src/components/common/DesktopLayout.tsx`, `src/components/common/account/AccountSheet.tsx`, `src/components/modals/ReAuthModal.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/integration/signout-unsent-work.integration.test.tsx` «asks first and keeps everything when the person cancels», «a session lost by itself keeps the scans and asks to sign in again»; `src/services/__tests__/pendingWork.service.test.ts` «counts buckets waiting to upload even when sync_queue is empty», «adds up buckets, messages, queued actions and failed ones», «on a shared phone: only what this person did, and what nobody is written down for»
- **Al unir:** signOut() devuelve false si la persona cancela: todas las pantallas que lo llaman tienen que mirarlo. pendingWork.service.ts es la única cuenta de lo que falta por enviar: `7fde75da` y `b3a80ea9` hicieron que cuente solo lo de quien sale, así que hay que quedarse con la última versión.
- **Cambios:** `399ad252`, `7fde75da`, `b3a80ea9`

### ENV-02

- **Fallaba:** Al cerrar sesión no se avisaba de los mensajes «No enviado», que solo estaban en ese móvil.
- **Ahora:** Cuentan como trabajo sin enviar y la app pregunta antes de salir.
- **Archivos:** `src/services/pendingWork.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/__tests__/pendingWork.service.test.ts` «a message that could not be sent is only on this phone»
- **Al unir:** pendingWork.service.ts lo creó `399ad252` ([ENV-01](04-sin-senal-y-envios.md#env-01), [ENV-04](04-sin-senal-y-envios.md#env-04)): va antes.
- **Cambios:** `6f8a16c2`

### ENV-03

- **Fallaba:** El fichaje de una persona añadida sin señal llegaba al servidor antes que su alta y se perdía.
- **Ahora:** Primero se envía el alta y después sus fichajes, en orden, y si el alta no sale los fichajes esperan.
- **Archivos:** `src/services/sync-queue/orderGroup.ts`, `src/services/sync-queue/runQueuePass.ts`, `src/services/rollCall.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/integration/queue-order-owner.integration.test.tsx` «is registered before their clock-in; if the first fails, the clock-in waits», «a clock-in made with signal also goes behind the pending registration»
- **Al unir:** El orden lo decide src/services/sync-queue/orderGroup.ts: si un cambio nuevo depende de otro, hay que añadirlo ahí.
- **Cambios:** `399ad252`

### ENV-04

- **Fallaba:** En un móvil compartido, los cambios sin enviar de una persona salían con la cuenta de la siguiente, y sin nadie dentro se enviaban sin cuenta y el servidor los rechazaba.
- **Ahora:** Esperan a que vuelva a entrar quien los hizo, el aviso dice de quién son, y sin nadie dentro no se envía nada.
- **Archivos:** `src/services/sync-queue/queueOwner.ts`, `src/services/sync-queue/ownerRules.ts`, `src/services/sync-queue/queueStore.ts`, `src/services/sync-queue/runQueuePass.ts`, `src/services/db.ts`, `src/services/pendingWork.service.ts`, `src/components/common/SyncStatusMonitor.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/integration/queue-order-owner.integration.test.tsx` «are not sent with the new account; they go out when their owner is back», «do not hold up what the new person does», «nothing is sent, not even what has no owner: the server would refuse it as anonymous»; `src/components/common/SyncStatusMonitor.test.tsx` «says whose it is instead of "syncing" for ever»
- **Al unir:** Cada cambio guardado en el móvil lleva ahora owner_id y owner_name. Las cubetas siguen otra regla y tienen sus propias filas (`b3a80ea9`): salen con la cuenta de quien esté dentro, a nombre de quien las escaneó, y necesitan también la función supabase/functions/record-bucket/index.ts.
- **Cambios:** `399ad252`, `3825832f`, `b3a80ea9`

### ENV-05

- **Fallaba:** Lo apuntado para el huerto anterior se rechazaba con un texto técnico.
- **Ahora:** Se queda en el móvil con su huerto, y dice por qué y a quién avisar.
- **Archivos:** `src/services/sync-queue/queueOwner.ts`, `src/services/sync-queue/failureReasons.ts`, `src/services/sync-queue/runQueuePass.ts`, `src/services/bucket-upload.service.ts`, `src/components/common/syncTypeLabel.ts`, `src/components/views/runner/LogisticsView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/profileRefresh.test.tsx` «work of the previous orchard: kept on the phone with its orchard and a clear reason», «scanned without signal and moved meanwhile: the upload that races with the profile read gives the clear reason»
- **Al unir:** failureReasons.ts es nuevo. El botón de volver a enviar lo rechazado (`aee43de5`, [ENV-33](04-sin-senal-y-envios.md#env-33)) deja fuera lo de otro huerto. Las cubetas tienen su propia frase desde `9d972a14` (syncTypeLabel.ts): quedarse con la última versión.
- **Cambios:** `9d7ae053`, `3b8150da`, `9d972a14`

### ENV-06

- **Fallaba:** Al bloquear y desbloquear el móvil sin señal, o al abrir la app sin cobertura, la lista de la cuadrilla se vaciaba y ya no se podían apuntar cubetas.
- **Ahora:** La app conserva la cuadrilla que tenía y se pone al día sola cuando vuelve la señal, aunque la primera carga haya fallado.
- **Archivos:** `src/stores/storeSync.ts`, `src/stores/useHarvestStore.ts`, `src/repositories/store-sync.repository.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/integration/field-no-signal.integration.test.tsx` «can still record buckets after locking and unlocking the phone», «keeps crew and orchard when the app is reopened without signal, and recovers alone», «first opening without signal: loads by itself when the signal comes back»
- **Al unir:** Muchos arreglos posteriores tocan src/stores/storeSync.ts: conviene llevar el fichero entero, no trozo a trozo. Esa versión también pregunta, desde `3b99b12f` ([CUB-10](05-escaner-y-cubetas.md#cub-10)), qué cubetas ha quitado de la paga el manager (función buckets_taken_out_today, migración 20261224120000_bucket_corrections.sql, que crea `6a9844dd`, [CUB-10](05-escaner-y-cubetas.md#cub-10)): si falta la migración, la carga sigue igual, pero esas cubetas siguen contando en los móviles de campo.
- **Cambios:** `399ad252`

### ENV-07

- **Fallaba:** Si el servidor fallaba un momento, el móvil daba por rechazado para siempre un fichaje hecho sin señal, y a veces una cubeta que ya estaba guardada.
- **Ahora:** El servidor contesta que el fallo es pasajero, y el móvil lo guarda y lo vuelve a enviar.
- **Archivos:** `supabase/functions/_shared/errors.ts`, `supabase/functions/_shared/security.ts`, `supabase/functions/_shared/attendance-access.ts`, `supabase/functions/_shared/payroll-calc.ts`, `supabase/functions/_shared/piece-rates.ts`, `supabase/functions/record-bucket/index.ts`, `supabase/functions/approve-timesheet/index.ts`, `supabase/functions/manage-admin/index.ts`
- **Base de datos:** no cambia
- **La vigila:** `supabase/functions/tests/unavailable_test.ts` «requireRole: an outage while checking the account answers 503, not a refusal», «attendance scope: a failed lookup is 503, a missing account or another team is 403», «errorResponse: database error objects by their code»; `supabase/functions/_shared/payroll-errors.test.ts` «fails as temporarily unavailable when %s cannot be read»
- **Al unir:** _shared/errors.ts es un ayudante nuevo que importan casi todas las funciones del servidor: va con ellas.
- **Cambios:** `fe48949a`, `72686ca7`

### ENV-08

- **Fallaba:** Si alguien de oficina tardaba en poner el código de dos pasos, la app daba por fallidos los fichajes guardados en el móvil.
- **Ahora:** Los envíos esperan al código sin gastar intentos y salen en cuanto se verifica.
- **Archivos:** `src/components/MFAGuard.tsx`, `src/services/sync-queue/queueOwner.ts`, `src/services/sync-queue/runQueuePass.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/sync-queue/queue2fa.test.ts` «a manager without the code sends nothing and loses nothing», «role not known yet: the 403 of the server also waits, without using up a retry»; `src/components/MFAGuard.test.tsx` «turns push notifications back on once the code is verified, not before»
- **Cambios:** `207ddd41`

### ENV-09

- **Fallaba:** Con el móvil sin espacio la app borraba la sesión, el idioma y los avisos, y sin señal ya no se podía entrar.
- **Ahora:** Solo libera estadísticas y marcas de ya visto y, si la copia nueva no cabe, se queda la anterior.
- **Archivos:** `src/stores/safeStorage.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/stores/safeStorage.test.ts` «storage full: frees only what can be rebuilt; the session and the settings stay», «still full after the clean-up: does not throw and keeps the previous copy»
- **Cambios:** `e33d6b9c`

### ENV-10

- **Fallaba:** En una versión intermedia de esta rama, al actualizar la app se borraban las listas guardadas para trabajar sin señal, y quien salía al huerto sin cobertura tenía el pase de lista vacío ese día.
- **Ahora:** Al actualizar, las listas de campo se conservan para quien las pidió, con su fecha real, y los datos de personal y de contacto se borran.
- **Archivos:** `public/sw-api-cache.js`
- **Base de datos:** no cambia
- **La vigila:** `scripts/pwa/sw-api-cache.test.ts` «what the field screens need passes to whoever asked for it, with its real age and without the token», «HR and contact data, and copies that do not say whose they are, are deleted», «does not replace a newer answer, and drops what is past the maximum age»
- **Al unir:** En main no pasa: lo causó `d2acfb81` ([PRI-04](16-privacidad.md#pri-04)), que separa esas copias por persona y les pone caducidad. Van juntos: public/sw-api-cache.js entero, con scripts/pwa/api-cache-route.ts y vite.config.ts, que son quienes lo cargan.
- **Cambios:** `85e446f4`

### ENV-11

- **Fallaba:** Las listas para trabajar sin señal solo se guardaban con un tipo de dirección del servidor, y con un servidor propio no se guardaba nada.
- **Ahora:** Se guardan sea cual sea la dirección del servidor de la app.
- **Archivos:** `public/sw-api-cache.js`
- **Base de datos:** no cambia
- **La vigila:** `scripts/pwa/sw-api-cache.test.ts` «a Supabase of our own is the same: %s», «ignores what is not asked with the key of our API»; `e2e/mobile/pwa.spec.ts` «the lists of the field screens are kept for working without signal, and nothing of HR»
- **Al unir:** Reconoce el servidor por la clave pública que manda la app (cabecera apikey) y no por su dirección. Va detrás de `d2acfb81` ([PRI-04](16-privacidad.md#pri-04)) y `85e446f4` ([ENV-10](04-sin-senal-y-envios.md#env-10), [PRI-04](16-privacidad.md#pri-04)), en el mismo fichero. A qué direcciones puede preguntar la app lo decide scripts/csp.mjs (`50850fd0`, [PRI-08](16-privacidad.md#pri-08), [PRI-09](16-privacidad.md#pri-09)).
- **Cambios:** `8ae95b22`

### ENV-12

- **Fallaba:** Lo que el servidor no aceptaba, por ejemplo un fichaje de un día ya cerrado, se quedaba en el móvil para siempre porque ninguna pantalla dejaba volver a enviarlo.
- **Ahora:** El aviso rojo dice de quién es cada cambio, de cuándo y por qué no entró, y quien lo hizo puede volver a enviarlo sin pisar datos más nuevos.
- **Archivos:** `src/components/common/FailedChangesBanner.tsx`, `src/components/common/SyncStatusMonitor.tsx`, `src/services/db.ts`, `src/services/sync-queue/queueStore.ts`, `src/services/sync-queue/runQueuePass.ts`, `src/services/sync.service.ts`, `src/components/views/manager/DeadLetterQueueView.tsx`, `src/components/views/manager/deadLetterQueue.types.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/sync-queue/retryFailed.test.ts` «is sent again as it was: same person, same moment, same version of the record», «only the person who made it can send it: another account sees whose it is», «a clash saved by the previous version of the app cannot overwrite the newer change»; `src/components/common/SyncStatusMonitor.test.tsx` «says who it was about and when, and sends that one again», «stays on screen while it is being sent, and says so when it is refused again», «on the sign-in screen (session lost) nobody's name is shown and nothing can be sent»
- **Al unir:** DeadLetterQueueView.tsx y deadLetterQueue.types.ts están borrados a propósito (ninguna pantalla los abría): si la otra versión los tiene, no hay que recuperarlos.
- **Cambios:** `e9c50d1d`, `a4e7d70d`, `93fbf289`, `2212219d`

### ENV-13

- **Fallaba:** Con señal débil se cortaba la conexión en vivo, y el panel, la cuadrilla, el chat y logística se quedaban atrasados hasta recargar.
- **Ahora:** Cuando vuelve la conexión se ponen al día solos, sin tocar nada.
- **Archivos:** `src/utils/liveAgain.ts`, `src/stores/storeSync.ts`, `src/stores/useHarvestStore.ts`, `src/hooks/useLogistics.ts`, `src/hooks/useConversationLive.ts`, `src/context/useMessagingRealtime.ts`, `src/repositories/messaging.repository.ts`, `src/components/common/UnifiedMessagingView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `e2e/mobile/live-recovery.spec.ts` «the manager sees the buckets scanned while the live channel was cut»; `src/integration/field-no-signal.integration.test.tsx` «catches up when the channel comes back, without a lock or an online event»; `src/utils/liveAgain.test.ts` «reloads once when the channel comes back after a cut»; `src/hooks/useConversationLive.test.tsx` «after a cut asks for the messages and the reactions again»; `src/components/common/UnifiedMessagingView.live.test.tsx` «shows what was written while the live channel was cut»
- **Al unir:** reloadWhenLiveAgain (src/utils/liveAgain.ts) es un ayudante compartido por el store, logística y el chat; `636184d8` ([PAN-09](12-panel-mapa-e-informes.md#pan-09)) le añadió después un segundo dato, afterOpening.
- **Cambios:** `7d4f5f11`

### ENV-14

- **Fallaba:** Con la sesión por renovar, lo enviado se rechazaba y las listas se vaciaban.
- **Ahora:** Nada sale hasta renovarla, después sale a nombre de esa persona, y mientras tanto las pantallas usan la copia guardada.
- **Archivos:** `src/services/sessionGate.ts`, `src/services/storedSession.ts`, `src/services/bucket-upload.service.ts`, `src/services/message-outbox.service.ts`, `src/services/sync-queue/queueOwner.ts`, `src/services/sync-queue/runQueuePass.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/reopenOffline.test.tsx` «nothing is sent until the token is renewed; then the queue goes out as that person»; `src/services/sessionGate.test.ts` «expired token: a write waits and never goes out as anonymous», «expired token: a read asks as that person, so the copy saved for them can answer», «expired token refused by the server: it is a wait, not «you have no access»»
- **Cambios:** `f2f176ff`, `3a691dee`

### ENV-15

- **Fallaba:** A quien cambiaban de huerto y de puesto no se le enseñaban en ninguna pantalla las cubetas del huerto anterior que el servidor ya no aceptaba, y al cerrar sesión se borraban sin avisar.
- **Ahora:** Salen en el aviso rojo con su motivo y cuentan como trabajo sin enviar antes de cerrar sesión.
- **Archivos:** `src/components/common/SyncStatusMonitor.tsx`, `src/services/offline.service.ts`, `src/services/pendingWork.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/SyncStatusMonitor.test.tsx` «moved to another orchard and role: the buckets of the previous orchard are shown, not "all synced"»; `src/services/__tests__/pendingWork.service.test.ts` «buckets refused for being of the previous orchard count, and can be listed»
- **Al unir:** Usa OTHER_ORCHARD de src/services/sync-queue/failureReasons.ts (`3b8150da`, [CHA-10](11-chat-y-avisos.md#cha-10), [ENT-14](08-entrada-y-sesion.md#ent-14), [ENV-05](04-sin-senal-y-envios.md#env-05)…).
- **Cambios:** `110a780e`

### ENV-16

- **Fallaba:** El aviso rojo de lo que no se pudo enviar se paraba en cincuenta aunque hubiera más.
- **Ahora:** Cuenta todo lo que falta por enviar.
- **Archivos:** `src/components/common/SyncStatusMonitor.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/SyncStatusMonitor.test.tsx` «what another person did cannot be sent from this account: it says whose it is»
- **Cambios:** `03f43b15`

### ENV-17

- **Fallaba:** El aviso de lo que falta por enviar solo contaba cubetas, y en un móvil compartido decía sin parar que enviaba lo de otra persona.
- **Ahora:** Cuenta también fichajes, inspecciones, bins y mensajes, dice de quién es lo que espera y sale una sola vez.
- **Archivos:** `src/components/common/SyncStatusMonitor.tsx`, `src/services/pendingWork.service.ts`, `src/services/sync-queue/ownerRules.ts`, `src/services/sync.service.ts`, `src/pages/Runner.tsx`, `src/hooks/useRunnerData.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/SyncStatusMonitor.test.tsx` «are counted without signal», «says whose it is instead of "syncing" for ever», «it does not say that it is sending: nothing goes out until somebody signs in», «starting to wait for its owner is not «all synced»»; `src/services/__tests__/pendingWork.service.test.ts` «counts the changes and messages of this person, and says whose the others are»; `src/pages/Runner.test.tsx` «does not paint the notice of what waits again: index.tsx has it above every page»
- **Al unir:** El aviso se pinta una sola vez, en src/index.tsx: ninguna pantalla debe volver a ponerlo.
- **Cambios:** `b3a80ea9`

### ENV-18

- **Fallaba:** Cuando no quedaba nada por enviar, la app decía «Sincronización antigua», como si algo fallara, y de los envíos que fallaban contaba los reintentos, no que el trabajo seguía en el móvil.
- **Ahora:** Dice «No hay cambios por enviar» o, si algo no sale, cuántos cambios faltan y que siguen en ese móvil, también con lector de pantalla.
- **Archivos:** `src/components/common/SyncStatusMonitor.tsx`, `src/i18n/locales/es/sync.ts`, `src/i18n/locales/en/sync.ts`, `src/i18n/locales/fr/sync.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/SyncStatusMonitor.test.tsx` «nothing sent for a while: says that nothing is waiting», «many failed attempts: says the work is still on the phone, on screen and to a screen reader»
- **Al unir:** sync.sr_error ya no existe: en pantalla y con lector de pantalla se usa sync.items_failed, que lleva solo {n}. SyncStatusMonitor.tsx lo cambian también otras filas (la última, `b3a80ea9`, [ENV-04](04-sin-senal-y-envios.md#env-04), [ENV-17](04-sin-senal-y-envios.md#env-17)): quedarse con la última versión.
- **Cambios:** `2844326f`, `d29b0d15`

### ENV-19

- **Fallaba:** Si al volver a la app el móvil no dejaba leer por un momento lo que tenía guardado, los fichajes pendientes se quedaban parados.
- **Ahora:** La app vuelve a intentar los envíos sola.
- **Archivos:** `src/services/sync.service.ts`, `src/services/sync-queue/sendLane.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/__tests__/sync.behaviour.test.ts` «counting what is left fails: no unhandled error, and the queue tries again by itself», «writing the result of a send fails: the queue tries again by itself»; `src/services/sync-queue/sendLane.test.ts` «a pass that breaks (phone database closed, no signal) is tried again too»
- **Al unir:** El reintento está ahora en src/services/sync-queue/sendLane.ts (`47694dda`), que sustituye a retryScheduler.ts: ese fichero está borrado a propósito y no hay que recuperarlo de la otra versión.
- **Cambios:** `a5f0330c`, `47694dda`

### ENV-20

- **Fallaba:** Una inspección cuya foto no acababa de subir retenía en el móvil los fichajes y todo lo que se apuntaba después.
- **Ahora:** Las inspecciones con foto van aparte, y lo demás sale sin esperarlas.
- **Archivos:** `src/services/sync.service.ts`, `src/services/sync-queue/sendLane.ts`, `src/services/sync-queue/runQueuePass.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/__tests__/sync.behaviour.test.ts` «a photo that does not finish uploading does not hold back the check-ins made after it»
- **Al unir:** Ayudante nuevo createSendLane() en src/services/sync-queue/sendLane.ts: lo usan los cambios, los mensajes y las cubetas. Sustituye a retryScheduler.ts, que está borrado a propósito.
- **Cambios:** `47694dda`

### ENV-21

- **Fallaba:** Si otra pestaña actualizaba o borraba los datos guardados en el móvil, lo que se escaneaba en esta no se guardaba.
- **Ahora:** La pestaña se recarga sola, también en la pantalla de entrar.
- **Archivos:** `src/services/db.ts`, `src/context/auth/useAuthLifecycle.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/severalTabs.test.tsx` «another tab updates or deletes the local database: reloads, instead of losing what is scanned here», «waiting at the sign-in page: reloads when the local database was deleted, or the next person could not save anything»
- **Cambios:** `7fde75da`, `fe001528`

### ENV-22

- **Fallaba:** Cerrar sesión en un móvil compartido borraba también lo que otra persona tenía sin enviar y cerraba su sesión en otra pestaña.
- **Ahora:** Solo se quita lo de quien sale, y el aviso cuenta solo su trabajo. Lo que dejó sin enviar la versión anterior de la app no lleva apuntado de quién es: cuenta como de quien sale y se borra con lo suyo.
- **Archivos:** `src/services/sharedDevice.ts`, `src/services/pendingWork.service.ts`, `src/services/deviceOwner.ts`, `src/context/auth/authActions.ts`, `src/context/auth/AuthModals.tsx`, `src/components/modals/ReAuthModal.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/severalTabs.test.tsx` «the work another person left unsent on the phone stays, and only mine is announced as lost», «this tab goes to the sign-in page, not into the account open in another tab», «does nothing when the one who leaves is another person»
- **Al unir:** sharedDevice.ts es nuevo. pendingWork.service.ts lo cambian también `399ad252` ([ENV-01](04-sin-senal-y-envios.md#env-01), [ENV-04](04-sin-senal-y-envios.md#env-04)), `fe001528` ([ENT-17](08-entrada-y-sesion.md#ent-17), [ENT-21](08-entrada-y-sesion.md#ent-21)) y `b3a80ea9` ([ENV-01](04-sin-senal-y-envios.md#env-01), [ENV-04](04-sin-senal-y-envios.md#env-04), [ENV-17](04-sin-senal-y-envios.md#env-17)…): quedarse con la última versión.
- **Cambios:** `7fde75da`

### ENV-23

- **Fallaba:** Cuando un número de ID ya era de otra persona, el aviso solo pedía repetir el alta con otro número.
- **Ahora:** También dice qué hacer con lo que se registró con ese alta: añadir el turno en la hoja de horas y decirle al manager qué día fue y cuántas cubetas, para que las pase en «Corregir cubetas».
- **Archivos:** `src/i18n/locales/en/sync.ts`, `src/i18n/locales/es/sync.ts`, `src/i18n/locales/fr/sync.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/SyncStatusMonitor.test.tsx` «a person who could not be added: says where to put their shift and who takes their buckets»
- **Al unir:** El aviso lo creó `399ad252` ([CUB-01](05-escaner-y-cubetas.md#cub-01), [ENV-01](04-sin-senal-y-envios.md#env-01), [ENV-03](04-sin-senal-y-envios.md#env-03)…): esto va después. La frase (sync.reason.badge_taken) cambió luego dos veces: `5859b904` quitó lo de apuntar las cubetas a mano y `54dfc2c4` ([CUB-33](05-escaner-y-cubetas.md#cub-33), [ENV-24](04-sin-senal-y-envios.md#env-24)) quitó lo de darlas a nómina. Vale la última.
- **Cambios:** `03f43b15`, `5859b904`

### ENV-24

- **Fallaba:** Con dos personas con el mismo ID, la app mandaba dar las cubetas a nómina para pagarlas a mano. Ya estaban contadas a la otra persona, y se pagaban dos veces.
- **Ahora:** Manda decirle al manager el día y cuántas son, para que las pase en «Corregir cubetas».
- **Archivos:** `src/i18n/locales/en/sync.ts`, `src/i18n/locales/es/sync.ts`, `src/i18n/locales/fr/sync.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/i18n/meaning.test.ts` «%s sends to %s by the name it has on screen»; `src/components/common/SyncStatusMonitor.test.tsx` «a person who could not be added: says where to put their shift and who takes their buckets»
- **Al unir:** El texto es sync.reason.badge_taken, en los tres idiomas.
- **Cambios:** `54dfc2c4`

### ENV-25

- **Fallaba:** Si se instalaba una versión nueva con la app abierta, lo pendiente no se enviaba hasta cerrarla y volver a abrirla.
- **Ahora:** Los envíos siguen aunque la app se actualice mientras está abierta.
- **Archivos:** `src/services/sync-queue/runQueuePass.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/sync-queue/schemasReady.test.ts` «leaves the validation rules loaded even with nothing to send»
- **Cambios:** `d4101b84`

### ENV-26

- **Fallaba:** En un móvil u ordenador con el reloj adelantado no llegaban los cambios que hacían otras personas mientras estaba bloqueado.
- **Ahora:** La app pide los cambios con la hora del servidor, así que llegan aunque el reloj del aparato vaya mal.
- **Archivos:** `src/services/storedSession.ts`, `src/stores/storeSync.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/stores/storeSync.liveGap.test.ts` «asks from the time of the server: from its own, what the others sent never came in»
- **Cambios:** `67b78c0c`

### ENV-27

- **Fallaba:** Sin señal, o con una muy lenta, la app enseñaba la copia guardada en el móvil como si estuviera recién leída.
- **Ahora:** El pase de lista, los runners, el almacén de bins, mis horas, logística, calidad, el historial de filas, el chat y las hojas de horas dicen que se ve lo último cargado y dejan volver a intentarlo.
- **Archivos:** `src/services/savedCopy.ts`, `src/services/supabase.ts`, `src/services/fetchTimeout.ts`, `src/hooks/useAttendance.ts`, `src/hooks/useLogistics.ts`, `src/hooks/useQC.ts`, `src/hooks/useQcAlerts.ts`, `src/context/MessagingContext.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/services/savedCopy.test.ts` «is known by table, with the time of the copy, until the server answers», «writing something, or a request that fails, does not make the copy recent»; `src/hooks/useAttendance.loadFailed.test.tsx` «answered with the copy of the service worker: the list is there, as the last one loaded»; `src/hooks/useLogistics.test.ts` «answered with the copy of the service worker: that part is the last one loaded»; `src/pages/QualityControl.loadFailed.test.tsx` «answered with the copy of the service worker: shown as the last ones loaded»; `src/components/common/row-history/RowHistory.test.tsx` «answered with the copy the phone keeps: said, with a retry»; `src/components/views/qc/TrendsTab.test.tsx` «any day answered with the copy the phone keeps: says they are the last ones loaded»; `src/hooks/useQcAlerts.loadFailed.test.tsx` «the bell says so too, and does not say "all set" when empty»
- **Al unir:** Tres piezas van juntas: public/sw-api-cache.js marca la copia con la cabecera x-hp-stored-at, src/services/supabase.ts la lee en cada respuesta y savedCopyAt() de src/services/savedCopy.ts la dice a las pantallas. También lo usan useRunnerWarehouse.ts, useRowHistory.ts, RunnersView.tsx, MyTimesheetView.tsx, TrendsTab.tsx y TimesheetsTab.tsx.
- **Cambios:** `9813c687`, `4214897b`, `18709880`

### ENV-28

- **Fallaba:** Si la app cargaba con la copia guardada, al volver la señal se perdían los cambios hechos entre esa copia y ese momento.
- **Ahora:** La siguiente lectura empieza en la hora de la copia, así que no falta nada.
- **Archivos:** `src/stores/loadState.ts`, `src/stores/storeSync.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/stores/storeSync.loadState.test.ts` «answered with the copy of the service worker: it is the last one read, and what came after it is asked for»
- **Al unir:** Necesita src/services/savedCopy.ts (`9813c687`, [ENV-27](04-sin-senal-y-envios.md#env-27)).
- **Cambios:** `3e89235e`

### ENV-29

- **Fallaba:** Una desvinculación hecha sin señal se perdía sin avisar si quien la pidió cambiaba de huerto antes de que se enviara.
- **Ahora:** Pasa a la lista de cambios rechazados con su motivo.
- **Archivos:** `src/services/sync-processors/unlink.processor.ts`, `src/services/sync-queue/queueOwner.ts`, `src/services/user.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/__tests__/user.unlink.test.ts` «an unlink queued without signal is not dropped when it is the manager who changed orchard»
- **Al unir:** queueOwner.ts viene del cambio `399ad252` ([ENV-04](04-sin-senal-y-envios.md#env-04)), en «Trabajo sin señal y envíos»: tiene que estar antes.
- **Cambios:** `b4356777`

### ENV-30

- **Fallaba:** En un móvil compartido, desvincular a alguien sin señal salía a nombre de la siguiente persona que entraba, o se perdía.
- **Ahora:** Queda a nombre de quien lo pidió y solo sale con su cuenta.
- **Archivos:** `src/hooks/useManagerActions.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useManagerActions.unlink-offline.test.ts` «is queued as asked by this person, after what was already waiting, and leaves the list at once»
- **Al unir:** Usa enqueueItem de src/services/sync-queue/queueStore.ts, que apunta de quién es cada envío desde `399ad252` ([CUB-01](05-escaner-y-cubetas.md#cub-01), [ENV-01](04-sin-senal-y-envios.md#env-01), [ENV-03](04-sin-senal-y-envios.md#env-03)…): va después. `92a6d8b7` ([HOR-64](01-fichajes-y-horas.md#hor-64)) cambió luego handleRemoveUser, en src/hooks/useManagerActions.ts, para pedir antes la salida de quien sigue fichado.
- **Cambios:** `6ad56192`

### ENV-31

- **Fallaba:** En un móvil compartido, las cubetas sin enviar salían a nombre de la siguiente persona que entraba.
- **Ahora:** Salen con la cuenta de quien esté dentro y a nombre de quien las escaneó, y solo esperan si esa cuenta no puede enviarlas.
- **Archivos:** `src/services/sync-queue/ownerRules.ts`, `src/services/bucket-upload.service.ts`, `src/services/offline.service.ts`, `src/stores/slices/bucketSlice.ts`, `src/stores/storeTypes.ts`, `src/services/db.ts`, `src/services/dbCrypto.ts`, `src/services/sync-queue/queueOwner.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/integration/shared-phone-buckets.integration.test.ts` «go out with the account in use, under the name of who scanned them», «wait for their owner when the person in use %s, and are not refused», «stay waiting if the server says that the person in use is no longer in that orchard»; `e2e/mobile/shared-phone.spec.ts` «the app is opened again and somebody else signs in: the bucket goes out under the name of who scanned it», «the next person works in another orchard: the unsent bucket waits for its owner»
- **Al unir:** ownerRules.ts es nuevo: lo usan la cola, el aviso de pendientes y las pantallas. Cada cubeta guardada en el móvil lleva ahora quién la escaneó. Qué cuenta envía cada cubeta queda en bucket_records.uploaded_by, que pone la base (`20261224021000`, [CUB-02](05-escaner-y-cubetas.md#cub-02), [CUB-03](05-escaner-y-cubetas.md#cub-03), `d64a8661`, [CUB-02](05-escaner-y-cubetas.md#cub-02), [CUB-03](05-escaner-y-cubetas.md#cub-03)): esa migración va también.
- **Cambios:** `b3a80ea9`

### ENV-32

- **Fallaba:** Si un móvil volvía a enviar una cubeta ya quitada de la paga y su semana estaba cerrada, salía como escaneo rechazado, como si alguien tuviera que añadirla a mano.
- **Ahora:** El servidor la reconoce como ya recibida: sigue fuera de la paga y no sale ningún aviso.
- **Archivos:** `supabase/functions/record-bucket/index.ts`
- **Base de datos:** `20261224123000_released_badges.sql`: Hace falta y es de otro arreglo (`46aa4b25`, [CUB-23](05-escaner-y-cubetas.md#cub-23), [PER-37](02-personas-y-contratos.md#per-37), [PER-38](02-personas-y-contratos.md#per-38)): la función record-bucket de ahora lee la tabla picker_released_codes, y sin ella las cubetas que llegan con el código de la pegatina se quedan esperando en el móvil.
- **La vigila:** `supabase/functions/tests/record_bucket_test.ts` «a bucket taken out of the pay stays out when the phone sends it again, also once its week is closed»
- **Al unir:** En el mismo archivo están también el arreglo de los ID que cambian de persona (`46aa4b25`, [CUB-23](05-escaner-y-cubetas.md#cub-23), [PER-37](02-personas-y-contratos.md#per-37), [PER-38](02-personas-y-contratos.md#per-38)), el del móvil compartido (`b3a80ea9`, [CUB-22](05-escaner-y-cubetas.md#cub-22)) y los de los errores del servidor (`fe48949a`, [ENV-07](04-sin-senal-y-envios.md#env-07) y `72686ca7`, [BDD-08](10-permisos-y-servidor.md#bdd-08), [ENV-07](04-sin-senal-y-envios.md#env-07)): coger la versión que los reúne todos. Va con «Corregir cubetas»: en la versión antigua la app no podía quitar cubetas de la paga.
- **Cambios:** `bbc1e098`

### ENV-33

- **Fallaba:** Las cubetas rechazadas porque el día se había cerrado antes de tiempo se quedaban en el móvil para siempre, aunque el día se reabriera.
- **Ahora:** El aviso tiene un botón para volver a enviarlas, menos las que son de un huerto anterior de esa cuenta.
- **Archivos:** `src/components/views/runner/LogisticsView.tsx`, `src/services/offline.service.ts`, `src/stores/slices/bucketSlice.ts`, `src/stores/storeTypes.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/stores/retryRefusedScans.test.ts` «they are pending again, in memory and on the phone, also after reopening the app», «those of the orchard the person had before stay: this account can never send them»; `src/components/views/runner/runner-views-smoke.test.tsx` «they can be sent again (an admin reopened the day), but not those of another orchard»
- **Al unir:** Sirve cuando administración reabre el día (reopen_day, `20261224111000`, [CUB-32](05-escaner-y-cubetas.md#cub-32)).
- **Cambios:** `aee43de5`

### ENV-34

- **Fallaba:** La app no ponía tiempo máximo a la subida de una foto o de otro archivo: si se quedaba sin respuesta, los archivos siguientes esperaban, a veces hasta cerrar la app.
- **Ahora:** Cada subida tiene un tiempo máximo según el tamaño del archivo: si se pasa se corta, y los archivos del chat y las fotos de calidad se vuelven a intentar solos.
- **Archivos:** `src/services/fetchTimeout.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/fetchTimeout.test.ts` «a photo upload that hangs is cut too, but it is given time for its size», «a link or a download from the file store is a small request like any other»
- **Al unir:** El archivo lo creó `399ad252` ([HOR-02](01-fichajes-y-horas.md#hor-02)), que también hizo que src/services/supabase.ts lo use: sin eso no hay ningún límite, y ninguna prueba lo vería. También lo usa src/services/savedCopy.ts: quedarse con el archivo entero de esta versión.
- **Cambios:** `f064b355`

### ENV-35

- **Fallaba:** Lo que se apuntaba mientras se estaba enviando otro cambio esperaba al siguiente intento, entre 15 segundos y 5 minutos.
- **Ahora:** Sale justo detrás del que se está enviando.
- **Archivos:** `src/services/sync-queue/sendLane.ts`, `src/services/sync.service.ts`, `src/services/sync-queue/runQueuePass.ts`, `src/services/message-outbox.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/__tests__/sync.behaviour.test.ts` «what is recorded while something is being sent goes right after it, not minutes later», «no signal: what is recorded meanwhile does not make one attempt after another, without a rest»; `src/services/sync-queue/sendLane.test.ts` «one pass at a time; whatever is asked meanwhile goes in a single pass right after it», «after a failed attempt there is always a pause, whatever was asked meanwhile (%s)»; `src/services/sync-queue/retryFailed.test.ts` «is not lost when it is tried again while the rest of the queue is still being sent: it goes right after»; `src/services/message-outbox.service.test.ts` «no signal: one written meanwhile does not make one attempt after another, without a rest»
- **Al unir:** `b53b3550` añadió una pausa obligada después de un intento fallido, para que sin señal no salga un intento detrás de otro: quedarse con la última versión de los cuatro archivos juntos, porque si uno deja de avisar de que algo no pasó, esa pausa se pierde.
- **Cambios:** `47694dda`, `b53b3550`

### ENV-36

- **Fallaba:** Después de un rato de mala señal, las cubetas esperaban hasta 5 minutos aunque la señal ya fuera buena, y el botón «Enviar ahora» no las enviaba.
- **Ahora:** Salen al pulsar «Enviar ahora», al desbloquear el móvil, con la cubeta siguiente y al volver a iniciar sesión.
- **Archivos:** `src/services/sendNow.ts`, `src/services/bucket-upload.service.ts`, `src/components/common/HarvestSyncBridge.tsx`, `src/components/common/SyncStatusMonitor.tsx`, `src/context/auth/AuthModals.tsx`, `src/context/auth/useAuthLifecycle.ts`, `src/services/sync-queue/sendLane.ts`, `src/services/sync.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/sendNow.integration.test.tsx` ««Sync Now» sends them», «unlocking the phone sends them», «a new scan sends them with it, even in the middle of a long wait», «scans left on the phone go as soon as they are read back», «nobody signed in: nothing is uploaded, whoever asks for it»; `src/context/auth/sessionLost.test.tsx` «buckets that did not go leave as soon as %s, without the wait between tries»; `src/integration/shared-phone-buckets.integration.test.ts` «go out as soon as the app knows who has signed in, without waiting for a new scan»
- **Al unir:** Ayudante nuevo sendEverything() en src/services/sendNow.ts: envía cubetas, cambios y mensajes. Las cubetas solo salen con alguien dentro, porque HarvestSyncBridge arranca y para su envío, y ya no se mira cada 5 segundos. Quedarse con HarvestSyncBridge.tsx y bucket-upload.service.ts de `e53b40c7`: los une con el móvil compartido (`b3a80ea9`, [ENV-01](04-sin-senal-y-envios.md#env-01), [ENV-04](04-sin-senal-y-envios.md#env-04), [ENV-17](04-sin-senal-y-envios.md#env-17)…) y hace que lo que dejó otra persona salga en cuanto se sabe quién ha entrado.
- **Cambios:** `b53b3550`, `e53b40c7`

### ENV-37

- **Fallaba:** Si un cambio llegaba con el día ya cerrado, el aviso mandaba pedir al manager o a un admin que lo añadiera en la hoja de horas, y a la cuenta de manager también se le rechazaba.
- **Ahora:** Manda a quien puede arreglarlo: a un admin, para que reabra el día, o a nómina, si lo que está cerrado es la semana de pago.
- **Archivos:** `src/i18n/locales/es/sync.ts`, `src/i18n/locales/en/sync.ts`, `src/i18n/locales/fr/sync.ts`
- **Base de datos:** `20261224111000_reopen_day.sql`: La necesita aunque la creó `29484e9f` ([BDD-03](10-permisos-y-servidor.md#bdd-03), [HOR-60](01-fichajes-y-horas.md#hor-60)) (zona Fichajes y horas): función nueva reopen_day(huerto, día, motivo), con la que un admin reabre un día cerrado.
- **La vigila:** `src/i18n/serverErrorText.test.tsx` «sends to somebody who can do it, in %s»
- **Al unir:** Va con poder reabrir un día cerrado (`29484e9f`, [BDD-03](10-permisos-y-servidor.md#bdd-03), [HOR-60](01-fichajes-y-horas.md#hor-60) y `62ab74c4`, [HOR-60](01-fichajes-y-horas.md#hor-60)): sin eso, el aviso pide algo que ninguna pantalla hace. El mismo cambio corrige la frase del ID que ya es de otra persona, que también tiene su fila.
- **Cambios:** `5859b904`

### ENV-38

- **Fallaba:** Sin señal, o con demasiados intentos seguidos, la app decía que el servidor no había aceptado el cambio, y a un envío que se quedaba sin respuesta le daba menos intentos que a los demás cortes.
- **Ahora:** Dice que no hay conexión y que hay que revisar la señal, o que hay que esperar un minuto, y lo que se queda sin respuesta se reintenta igual que en cualquier otro corte.
- **Archivos:** `src/services/gateway/classifyGatewayError.ts`, `src/i18n/serverErrorText.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/gateway/classifyGatewayError.test.ts` «la cola reconoce sus mensajes»; `src/i18n/serverErrorText.test.tsx` «a call that did not get through: %s»
- **Al unir:** Los mensajes de classifyGatewayError.ts se leen por sus palabras en serverErrorText.ts y en src/services/sync-queue/categorizeError.ts: tienen que seguir en inglés, con «network», «timeout» o «429». serverErrorText.ts no está en main: lo crea `122b411d` ([HOR-57](01-fichajes-y-horas.md#hor-57), [PER-01](02-personas-y-contratos.md#per-01), [TXT-07](14-textos-e-idiomas.md#txt-07)…).
- **Cambios:** `f3402f07`
