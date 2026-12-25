# Chat, avisos y notificaciones

31 arreglos. Volver a la [lista general](../2026-12-25-lista-de-arreglos.md) o al [índice por archivo](por-archivo.md).

Sin prueba propia, hay que mirarlos a mano al unir: CHA-06, CHA-08.

### CHA-01

- **Fallaba:** Desde que el servidor pide el código de dos pasos para apuntar un móvil, quien perdía la sesión y volvía a entrar con los avisos encendidos se quedaba sin ellos hasta recargar la app.
- **Ahora:** En cuanto se comprueba el código, el móvil vuelve a apuntarse sin que nadie haga nada. Quien cierra sesión a propósito empieza, como antes, con los avisos apagados.
- **Archivos:** `src/components/MFAGuard.tsx`
- **Base de datos:** `20261224015000_rpc_requires_2fa.sql`: La necesita aunque la creó `197ecbf0` ([ENT-01](08-entrada-y-sesion.md#ent-01)): función register_push_subscription; ya no apunta un móvil si la cuenta no está activa o si su puesto pide código de dos pasos y aún no se ha comprobado.
- **La vigila:** `src/components/MFAGuard.test.tsx` «turns push notifications back on once the code is verified, not before»
- **Al unir:** El fallo solo aparece con esa migración: en la versión antigua no existe y las dos cosas van juntas. Al comprobar el código también se reanudan los envíos pendientes y los mensajes (otros arreglos): conservar entera la función onVerified de MFAGuard.tsx.
- **Cambios:** `b21fe9ba`

### CHA-02

- **Fallaba:** La hora de un mensaje, si estaba leído y quién creó un grupo no eran datos de fiar.
- **Ahora:** Esos datos los pone siempre el servidor: la hora nunca es futura y lo escrito sin señal conserva la suya.
- **Archivos:** ninguno de la app
- **Base de datos:** `20261224017000_chat_server_fields.sql`: Tabla chat_messages: función set_chat_message_server_fields y disparador trg_chat_message_server_fields; al insertar con una sesión de usuario, read_by empieza vacío y created_at nunca es posterior a la hora del servidor. Tabla conversations: función set_conversation_server_fields y disparador trg_conversation_server_fields; al insertar, created_by es quien llama, muted_by empieza vacío y created_at y updated_at son la hora del servidor.
- **La vigila:** `supabase/tests/security/30_messaging.sql` «cannot send a message already marked as read by the other person», «cannot date a message in the future», «a message written offline keeps the time it was written», «cannot create or mute a conversation in someone else''s name»
- **Al unir:** Todo está en la migración: no toca ningún archivo de la app.
- **Cambios:** `afe225b2`

### CHA-03

- **Fallaba:** Un solo móvil que no contestaba retrasaba los avisos de todos los demás.
- **Ahora:** Los avisos salen a la vez, cada uno espera diez segundos como mucho y el móvil que no contesta no frena a nadie.
- **Archivos:** `supabase/functions/_shared/web-push.ts`, `supabase/functions/_shared/push-outbox.ts`
- **Base de datos:** no cambia
- **La vigila:** `supabase/functions/_shared/push-outbox.test.ts` «one device that never answers does not delay anybody else, and is tried once per flush»; `supabase/functions/_shared/web-push.test.ts` «gives up on a push service that never answers», «a device that does not answer does not hold the others»
- **Cambios:** `5d8f75b6`

### CHA-04

- **Fallaba:** Si el chat no se podía leer, decía que no había conversaciones, mensajes ni personas, y sin señal la conversación abierta podía quedarse vacía.
- **Ahora:** Dice que no se ha podido cargar, conserva lo último leído y deja reintentar.
- **Archivos:** `src/components/common/LoadState.tsx`, `src/context/MessagingContext.tsx`, `src/context/messagingLogic.ts`, `src/repositories/messaging.repository.ts`, `src/components/common/UnifiedMessagingView.tsx`, `src/components/common/messaging/MessagingSidebar.tsx`, `src/components/common/messaging/ChatWindow.tsx`, `src/components/common/messaging/NewChatModal.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/messaging/MessagingSidebar.test.tsx` «conversations that could not be read are not "no conversations": it says so and tries again»; `src/context/MessagingContext.loadFailed.test.tsx` «knows the difference between not loaded yet, loaded and could not load», «unread counts, names and last messages that cannot be read keep the previous ones»; `src/components/common/messaging/ChatWindow.test.tsx` «says they could not be loaded and tries again», «the messages already seen stay, marked as the last ones read»; `src/components/common/UnifiedMessagingView.loadFailed.test.tsx` «a conversation that could not be read is failed, not empty»; `src/components/common/messaging/NewChatModal.test.tsx` «people that could not be loaded: says so and tries again, instead of an empty list»; `src/components/common/LoadState.test.tsx` «says it could not be loaded, that it may not be empty, and tries again»
- **Al unir:** src/components/common/LoadState.tsx (CouldNotLoad, SavedCopyNotice, NotReadYet) es compartido: lo usan muchas otras pantallas.
- **Cambios:** `849038ff`, `7d4f5f11`

### CHA-05

- **Fallaba:** Al cambiar rápido de conversación podían verse los mensajes de una dentro de otra.
- **Ahora:** La respuesta que llega tarde se descarta y la conversación nueva empieza vacía hasta que llegan sus mensajes.
- **Archivos:** `src/components/common/UnifiedMessagingView.tsx`, `src/context/MessagingContext.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/UnifiedMessagingView.live.test.tsx` «a slow answer of the previous chat is not shown inside the new one»; `src/components/common/UnifiedMessagingView.loadFailed.test.tsx` «while a conversation loads it is loading, and the previous one is not shown under its name»
- **Cambios:** `7d4f5f11`, `849038ff`

### CHA-06

- **Fallaba:** En un móvil pequeño, el botón de enviar del chat quedaba fuera de la pantalla.
- **Ahora:** La conversación cabe entera y el botón se ve siempre.
- **Archivos:** `src/components/common/UnifiedMessagingView.tsx`, `src/components/common/messaging/ChatWindow.tsx`
- **Base de datos:** no cambia
- **La vigila:** sin prueba propia. Ninguna prueba mira el chat en una pantalla de 360 px. El flujo 8 de `e2e/mobile/role-flows.spec.ts` abre una conversación en un Pixel 7 y pulsa el botón de enviar.
- **Al unir:** Al unir, abrir una conversación en un móvil de 360 px y comprobar a ojo que se ve el botón de enviar.
- **Cambios:** `1e8141a8`

### CHA-07

- **Fallaba:** Un mensaje enviado o recibido mientras la conversación se estaba cargando desaparecía de la pantalla al terminar la carga.
- **Ahora:** Se queda a la vista, en su sitio.
- **Archivos:** `src/components/common/UnifiedMessagingView.tsx`, `src/context/messagingOutbox.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/UnifiedMessagingView.sending.test.tsx` «delivered while the conversation was still on its way: it stays on screen»; `src/context/messagingOutbox.test.ts` «keeps what was written or arrived while the list was on its way, in order»
- **Al unir:** keepNewer() es nuevo en src/context/messagingOutbox.ts y lo usa UnifiedMessagingView.tsx: los dos archivos juntos.
- **Cambios:** `e9f57521`

### CHA-08

- **Fallaba:** Si se abría otra conversación mientras un mensaje propio aún estaba saliendo, ese mensaje se veía dentro de la otra, aunque se enviaba a la correcta.
- **Ahora:** Solo se ve en la conversación en la que se escribió.
- **Archivos:** `src/components/common/UnifiedMessagingView.tsx`
- **Base de datos:** no cambia
- **La vigila:** sin prueba propia. Ninguna prueba cambia de conversación mientras un mensaje está saliendo: al unir, mirar que handleSend y handleSendAttachment usan showMine().
- **Al unir:** Completa el arreglo de `7d4f5f11` ([CHA-04](11-chat-y-avisos.md#cha-04), [CHA-05](11-chat-y-avisos.md#cha-05), [ENV-13](04-sin-senal-y-envios.md#env-13)), que descartaba lo que se cargaba tarde pero no miraba lo que envía uno mismo: lo hace showMine(), que necesita el openChatIdRef de ese otro arreglo.
- **Cambios:** `e9f57521`

### CHA-09

- **Fallaba:** Al pulsar Intro o una respuesta rápida mientras el mensaje anterior aún estaba saliendo, el nuevo se perdía.
- **Ahora:** Se guarda y sale detrás del anterior.
- **Archivos:** `src/components/common/UnifiedMessagingView.tsx`, `src/context/MessagingContext.tsx`, `src/services/message-outbox.service.ts`, `src/services/sync-queue/sendLane.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/UnifiedMessagingView.sending.test.tsx` «a second message is not lost while the first one hangs»; `src/services/message-outbox.service.test.ts` «one written while another is on its way goes out right after it, not at the next retry»
- **Cambios:** `e9f57521`, `47694dda`

### CHA-10

- **Fallaba:** Los mensajes en espera salían sin mirar quién estaba dentro y acababan como no enviados.
- **Ahora:** Esperan a que entre quien los escribió y ponga su código, y salen en cuanto vuelve a entrar.
- **Archivos:** `src/services/message-outbox.service.ts`, `src/components/MFAGuard.tsx`, `src/services/sync-queue/queueOwner.ts`, `src/context/auth/AuthModals.tsx`, `src/services/sendNow.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/message-outbox.owner.test.ts` «waits when %s», «goes out when its author is signed in»; `src/context/auth/sessionLost.test.tsx` «buckets that did not go leave as soon as %s, without the wait between tries»
- **Al unir:** Al volver a poner la contraseña, AuthModals.tsx envía todo lo que espera con sendEverything (sendNow.ts, ayudante nuevo: cubetas, cambios y mensajes). La prueba de sessionLost.test.tsx vigila esa llamada mirando las cubetas; ninguna mira ahí los mensajes.
- **Cambios:** `5c8aef49`, `3b8150da`, `b53b3550`

### CHA-11

- **Fallaba:** Un fallo pasajero del servidor dejaba un mensaje, una foto o una nota de voz en «No enviado» hasta que la persona lo reintentaba a mano.
- **Ahora:** Espera y sale solo; lo que el servidor rechaza de verdad queda en «No enviado» y se puede reintentar o borrar.
- **Archivos:** `src/services/message-outbox.service.ts`, `src/services/sync-queue/sendLane.ts`, `src/services/db.ts`, `src/repositories/messaging.repository.ts`, `src/context/MessagingContext.tsx`, `src/context/messaging.types.ts`, `src/components/common/messaging/ChatWindow.tsx`, `src/components/common/UnifiedMessagingView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/services/message-outbox.service.test.ts` «a passing server error keeps the message waiting and it goes out next time (%o)», «tries again by itself, with good signal and nobody touching anything», «one message the server cannot take does not hold the others, and in the end it is shown as not sent», «a message refused for good can be deleted by who wrote it»; `src/services/message-outbox.attachments.test.ts` «a busy server while uploading: the voice note waits and goes out next time», «an expired session while uploading: the photo waits for the new token»; `src/components/common/messaging/ChatWindow.test.tsx` «a message that could not be sent can be deleted, after asking»; `src/repositories/messaging.repository.test.ts` «the error says the HTTP status: the outbox needs it to know whether to try again»
- **Al unir:** El reloj de los reintentos es ahora src/services/sync-queue/sendLane.ts, compartido con las cubetas y la cola de cambios (`47694dda` y `b53b3550`, [CHA-10](11-chat-y-avisos.md#cha-10), [ENV-35](04-sin-senal-y-envios.md#env-35), [ENV-36](04-sin-senal-y-envios.md#env-36)); retryScheduler.ts, que lo hacía antes, ya no existe. message-outbox.service.ts usa src/services/sync-queue/queueOwner.ts, creado por `399ad252` ([ENV-04](04-sin-senal-y-envios.md#env-04)): va después.
- **Cambios:** `6f8a16c2`, `946d0624`, `47694dda`

### CHA-12

- **Fallaba:** Si Android cerraba la app mientras salía un mensaje, una foto o una nota de voz, se perdía.
- **Ahora:** Se guarda en el móvil antes de enviarlo y sale al volver a abrir la app; si no se puede ni guardar ni enviar, lo dice y el texto vuelve a la caja.
- **Archivos:** `src/services/message-outbox.service.ts`, `src/context/MessagingContext.tsx`, `src/context/messagingOutbox.ts`, `src/services/pending-uploads.service.ts`, `src/components/common/UnifiedMessagingView.tsx`, `src/components/common/messaging/ChatWindow.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/UnifiedMessagingView.sending.test.tsx` «what I write is on the phone and on screen while the server has not answered», «no room on the phone: it goes straight to the server; without signal the text comes back to the box»; `src/context/MessagingContext.test.tsx` «stores the message on the phone and only then sends it, without waiting for the server»; `src/context/MessagingContext.attachments.test.tsx` «the photo and its message are on the phone before the upload starts», «a photo is never left on the phone without its message»
- **Al unir:** Cambia el orden: antes se enviaba y solo se guardaba si fallaba. Las pruebas antiguas que esperaban ese orden se cambiaron: al unir valen las nuevas. La conversación abierta sigue a la bandeja con followOutbox y keepNewer, sin volver a descargarse.
- **Cambios:** `e9f57521`

### CHA-13

- **Fallaba:** Una foto que no acababa de subir retenía los mensajes que esperaban señal, a veces hasta cerrar la app.
- **Ahora:** Las fotos y los demás archivos van aparte y los mensajes salen sin esperarlos.
- **Archivos:** `src/services/message-outbox.service.ts`, `src/services/sync-queue/sendLane.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/message-outbox.attachments.test.ts` «a photo that never finishes uploading does not hold the texts»; `src/components/common/UnifiedMessagingView.sending.test.tsx` «a photo that hangs is already on the phone, and the next message does not wait for it»
- **Al unir:** `f064b355` ([ENV-34](04-sin-senal-y-envios.md#env-34)) pone además un tiempo máximo a cada subida.
- **Cambios:** `e9f57521`, `47694dda`

### CHA-14

- **Fallaba:** En un móvil compartido seguían llegando los avisos de quien lo usó antes.
- **Ahora:** Al cerrar sesión, pasar el móvil o perder la sesión se dan de baja, aunque el servidor no conteste, y también cuando quien entra tiene los avisos apagados. Si la sesión se pierde con algo sin enviar, siguen puestos hasta que se pulsa «Entrar con otra cuenta» o se vuelve a abrir la app.
- **Archivos:** `src/services/push.service.ts`, `src/services/deviceOwner.ts`, `src/services/notification.service.ts`, `src/context/auth/authActions.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/__tests__/push.service.test.ts` «disable() drops the subscription in the browser even if the server never answers», «forgetDevice() also when the phone no longer remembers it had a subscription», «forgetDevice() with the session refused: the server says nothing and deletes nothing, the browser drops it», «forgetDevice() does not wait for a server that never answers»; `src/services/__tests__/notification.push.test.ts` «entering with alerts off: a subscription left by whoever used the phone before is dropped»; `src/context/auth/authActions.test.ts` «the phone stops getting the notices of who leaves, also with somebody else signed in in another tab»; `src/context/auth/deviceOwner.test.tsx` «the server refused the session with the app closed: the phone stops getting the notices of that account (remembered: %s)»
- **Al unir:** Los cuatro archivos van juntos: mayHavePush, de deviceOwner.ts, lo usan push.service.ts y notification.service.ts, y la clave de los avisos se llama ahora ALERT_PREFS_KEY (la cambió `56b61d19`, [CHA-24](11-chat-y-avisos.md#cha-24), [CHA-26](11-chat-y-avisos.md#cha-26)). deviceOwner.ts lo creó `7337c4b4` ([ENT-13](08-entrada-y-sesion.md#ent-13), [PRI-12](16-privacidad.md#pri-12)): va antes.
- **Cambios:** `80e0643b`, `33740449`, `b219836d`, `3825832f`

### CHA-15

- **Fallaba:** El aviso de cambio de huerto se perdía si a la vez cambiaba el puesto de la persona.
- **Ahora:** Sigue en la pantalla nueva hasta que se cierra, y no le sale a la siguiente persona que use el móvil.
- **Archivos:** `src/components/common/OrchardDataBootstrap.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/OrchardDataBootstrap.test.tsx` «orchard and role changed at once: the new page (another route) still says where the person works now»
- **Al unir:** El aviso de cambio de huerto no existe en la versión antigua: lo creó `9d7ae053` ([ENT-14](08-entrada-y-sesion.md#ent-14), [HUE-04](13-huertos-y-temporadas.md#hue-04)) y esto va después.
- **Cambios:** `03f43b15`

### CHA-16

- **Fallaba:** Si no se podía comprobar si dos personas ya tenían un chat, se creaba otro repetido, y si no se abría no se decía nada.
- **Ahora:** No crea ninguno hasta poder comprobarlo y, si no se abre, lo dice. Con la señal muy lenta puede contestar la copia guardada en el móvil: si es de antes de que existiera el chat, se crea otro.
- **Archivos:** `src/repositories/messaging.repository.ts`, `src/context/MessagingContext.tsx`, `src/components/common/UnifiedMessagingView.tsx`, `src/components/common/messaging/NewChatModal.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/context/MessagingContext.loadFailed.test.tsx` «does not open a second conversation when it cannot tell whether there is one»; `src/repositories/messaging.repository.test.ts` «a failed read is not "they never talked": it would open a second conversation»; `src/components/common/UnifiedMessagingView.loadFailed.test.tsx` «a chat that could not be opened says so instead of doing nothing»
- **Al unir:** El mismo cambio hace que un grupo que no se ha podido crear se diga dentro de la ventana (NewChatModal.tsx).
- **Cambios:** `849038ff`

### CHA-17

- **Fallaba:** En una versión intermedia de esta rama, al cambiar deprisa de conversación, la respuesta tardía de la anterior tapaba el aviso de que la abierta no se había podido leer.
- **Ahora:** El aviso sigue hasta que se lee la conversación abierta.
- **Archivos:** `src/context/MessagingContext.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/context/MessagingContext.loadFailed.test.tsx` «a conversation left behind that arrives late does not hide that the open one failed»
- **Al unir:** En main no existe ese aviso: lo trajo `849038ff` ([CHA-04](11-chat-y-avisos.md#cha-04), [CHA-05](11-chat-y-avisos.md#cha-05), [CHA-16](11-chat-y-avisos.md#cha-16)). Van juntos en MessagingContext.tsx, que también usa src/services/savedCopy.ts (`9813c687`, [ENV-27](04-sin-senal-y-envios.md#env-27)).
- **Cambios:** `4214897b`

### CHA-18

- **Fallaba:** Un aviso al equipo que daba error y se mandaba otra vez podía llegar repetido.
- **Ahora:** Mandado otra vez sin cambios en los diez minutos siguientes cuenta como el mismo y llega una sola vez.
- **Archivos:** `src/context/MessagingContext.tsx`, `src/repositories/messaging.repository.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/context/MessagingContext.test.tsx` «is the same notice while nothing in it changes; a corrected one is new», «once sent, the same text is another notice; and so is one sent long after the error»; `src/repositories/messaging.repository.test.ts` «already there with that id (the answer was lost): sent; any other error is not»
- **Cambios:** `2c2eced1`

### CHA-19

- **Fallaba:** Un PDF del chat abierto pasada una hora enseñaba una página con un código de error.
- **Ahora:** Se abre con un enlace pedido al tocarlo y, si no se puede, lo dice.
- **Archivos:** `src/components/common/messaging/ChatAttachmentView.tsx`, `src/components/common/messaging/ChatInfoPanel.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/messaging/ChatAttachmentView.test.tsx` «opened an hour later: with a link asked for on the touch», «says it when there is no signal, and when the browser blocks the tab»
- **Al unir:** Usa src/utils/openWhenReady.ts, que llegó con `190f623b` ([PER-10](02-personas-y-contratos.md#per-10), [PER-12](02-personas-y-contratos.md#per-12), [PER-24](02-personas-y-contratos.md#per-24)…).
- **Cambios:** `1a5eb553`

### CHA-20

- **Fallaba:** Una foto o una nota de voz del chat que no cargaba por mala señal se quedaba en gris hasta salir y entrar.
- **Ahora:** Se pide otra vez sola cuando vuelve la señal y, si lo que llegó no se puede abrir, se baja de nuevo.
- **Archivos:** `src/hooks/useSignedUrl.ts`, `src/components/common/messaging/ChatAttachmentView.tsx`, `src/components/common/messaging/ChatInfoPanel.tsx`, `src/services/chat-attachments.service.ts`, `src/services/photoCache.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/messaging/ChatAttachmentView.test.tsx` «a photo that was cut appears when the signal is back», «a photo that cannot be drawn is downloaded again, not taken from the phone», «with a signal that never says it was lost, it asks again by itself, and not for ever», «a voice note, the same»
- **Al unir:** useSignedUrl.ts es un ayudante nuevo que usan el chat y las fotos de calidad. La versión que vale de useSignedUrl.ts y ChatAttachmentView.tsx es la de `9f3b7c15`, que además guarda la foto en el móvil (photoCache.ts).
- **Cambios:** `1a5eb553`, `9f3b7c15`

### CHA-21

- **Fallaba:** Con la app abierta, el aviso de un mensaje enseñaba su texto en la pantalla bloqueada y salía aunque los avisos estuvieran apagados.
- **Ahora:** Solo sale si los avisos están encendidos, y no se repite. El de un mensaje dice quién escribe, o el nombre del grupo, pero nunca el texto; si la conversación es nueva y la app aún no la ha cargado, solo dice que hay un mensaje. Los avisos generales al equipo sí enseñan su título y su texto.
- **Archivos:** `src/context/useMessagingRealtime.ts`, `src/context/MessagingContext.tsx`, `src/services/notification.service.ts`, `src/utils/systemNotification.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/context/useMessagingRealtime.test.tsx` «alerts switched off (or never switched on): nothing, neither for messages nor for announcements», «alerts on: says who writes, never what», «a muted conversation says nothing», «an announcement is shown once: with push on this phone, only the one of the server»
- **Al unir:** El icono de los avisos que pone la app abierta (APP_ICON) está ahora en src/utils/systemNotification.ts. Los que llegan con la app cerrada usan el suyo, DEFAULT_ICON en public/sw-push.js, con la misma imagen: si se cambia uno, cambiar los dos.
- **Cambios:** `42bafe9c`

### CHA-22

- **Fallaba:** El chat abría su conexión en vivo ya en la pantalla de entrada y la dejaba abierta al cerrar sesión.
- **Ahora:** Se abre cuando alguien entra y se cierra cuando sale, y lo que quedó sin enviar sale al entrar.
- **Archivos:** `src/context/useMessagingRealtime.ts`, `src/context/MessagingContext.tsx`, `src/context/index.tsx`, `src/context/messaging.types.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/context/MessagingContext.test.tsx` «nobody signed in: no live channel. It opens with the person and closes when they leave», «what was left unsent goes on signing in, however long the entry screen was open»
- **Al unir:** useMessagingRealtime recibe ahora userId (null si no hay nadie dentro) en lugar de userIdRef: los cuatro archivos van juntos. Quien dice si hay alguien dentro es src/context/index.tsx. Si dejara de decirlo, solo fallaría el chat de e2e/mobile/role-flows.spec.ts, y ninguna prueba mira qué pasa al cerrar sesión: al unir, mirar que sigue llamando a setUserId(appUser?.id ?? null).
- **Cambios:** `42c18788`

### CHA-23

- **Fallaba:** El chat marcaba a todo el mundo «En línea» sin saberlo.
- **Ahora:** Ya no dice si alguien está en línea, porque la app no lo sabe.
- **Archivos:** `src/components/common/messaging/ChatWindow.tsx`, `src/components/common/messaging/MessagingSidebar.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/messaging/ChatWindow.test.tsx` «does not say that a person is online: the app does not know it»; `src/components/common/messaging/MessagingSidebar.test.tsx` «does not mark a person as online: the app does not know it»
- **Cambios:** `6f8a16c2`

### CHA-24

- **Fallaba:** En un móvil compartido, la siguiente persona heredaba los avisos que había activado otra.
- **Ahora:** Cada persona empieza con ellos apagados y, si solo caducó la sesión y vuelve la misma persona, siguen como los dejó.
- **Archivos:** `src/services/deviceOwner.ts`, `src/context/auth/authActions.ts`, `src/services/notification.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/deviceOwner.test.tsx` «the alert settings belong to who chose them: not to the next person, and back for the same one»
- **Cambios:** `56b61d19`, `b219836d`

### CHA-25

- **Fallaba:** Al tocar un aviso con la app abierta, la app se recargaba y se perdía lo que estaba escrito a medias.
- **Ahora:** Cambia de pantalla sin recargar y, si ya está en ella, lo deja todo como estaba.
- **Archivos:** `public/sw-push.js`, `src/utils/notificationOpen.ts`, `src/index.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/utils/notificationOpen.test.ts` «with the app open: focuses it and tells it where to go, without reloading», «goes to another screen with the router and answers», «target %s: stays where the person is, with what is half written»
- **Al unir:** public/sw-push.js y src/utils/notificationOpen.ts se mandan mensajes entre ellos: van juntos. Queda sin hacer que al tocar un aviso de chat se abra esa conversación.
- **Cambios:** `1eb2d395`

### CHA-26

- **Fallaba:** Los avisos de visados, de cubetas rechazadas y de transporte salían cada cinco minutos y en inglés.
- **Ahora:** Salen una vez al día en el idioma de la app. El de cubetas rechazadas vuelve solo al pasar otro escalón de cinco puntos (20 %, 25 %, 30 %…), y una segunda petición de transporte que espera también avisa.
- **Archivos:** `src/services/notification.service.ts`, `src/services/deviceOwner.ts`
- **Base de datos:** `20261224081000_qc_inspected_at.sql`: La necesita aunque la creó `33cc6303` ([CAL-03](07-calidad.md#cal-03)) (zona Calidad): columna qc_inspections.inspected_at, la hora en que se hizo la inspección; el aviso de cubetas rechazadas la lee, y sin ella no sale.
- **La vigila:** `src/services/__tests__/notification.alerts.test.ts` «a visa that ends this week is said once a day», «the reject rate comes back only if it gets worse», «a second transport request that waits is said, the first one is not repeated», «speaks the language of the app»
- **Al unir:** El aviso de cubetas rechazadas lee qc_inspections.inspected_at desde `33cc6303` ([CAL-03](07-calidad.md#cal-03)) (zona Calidad): sin esa migración la lectura falla.
- **Cambios:** `56b61d19`

### CHA-27

- **Fallaba:** Con las notificaciones bloqueadas, o en la app de Android, el interruptor de avisos no se encendía y no decía por qué.
- **Ahora:** Debajo del interruptor sale el motivo.
- **Archivos:** `src/components/common/PushStatusHint.tsx`, `src/components/common/account/AccountSheet.tsx`, `src/components/views/manager/SettingsView.tsx`, `src/hooks/useSettings.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/PushStatusHint.test.tsx` «says why the switch stayed off (%s)», «says nothing when the question was only closed: the next tap asks again»; `src/components/common/account/AccountSheet.test.tsx` «notifications blocked: the switch stays off and says why»
- **Al unir:** El texto para la app de Android (settings.push.none) lo trae `56b61d19` ([CHA-24](11-chat-y-avisos.md#cha-24), [CHA-26](11-chat-y-avisos.md#cha-26)): sin él se vería la clave y no el motivo.
- **Cambios:** `7101910d`

### CHA-28

- **Fallaba:** Si los nombres no se podían leer, el chat llamaba Unknown a la gente sin avisar.
- **Ahora:** La lista de conversaciones avisa de que no se ha podido leer todo y deja reintentar, y se conservan los nombres que ya se habían leído.
- **Archivos:** `src/repositories/user.repository.ts`, `src/context/MessagingContext.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/context/MessagingContext.loadFailed.test.tsx` «names that cannot be read: the list says it is not complete»; `src/repositories/user.repository.test.ts` «fails when a name could not be read, not when the other list has them all»
- **Al unir:** La parte de recursos humanos de este cambio ya no está: `190f623b` ([PER-12](02-personas-y-contratos.md#per-12), [PER-36](02-personas-y-contratos.md#per-36)) toma los nombres de la plantilla ya leída.
- **Cambios:** `115242c5`

### CHA-29

- **Fallaba:** En un móvil pequeño, el panel de avisos se salía de la pantalla y no se podía leer.
- **Ahora:** Cabe entero.
- **Archivos:** `src/components/common/NotificationPanel.tsx`, `src/components/common/Header.tsx`, `src/components/common/DesktopLayout.tsx`
- **Base de datos:** no cambia
- **La vigila:** `e2e/mobile/field-roles.spec.ts` «${role}: the notices panel fits on a small phone»
- **Cambios:** `6ad56192`

### CHA-30

- **Fallaba:** Las fotos del chat y del historial de calidad se descargaban otra vez cada vez que se abría la app, y gastaban datos.
- **Ahora:** Cada foto se descarga una sola vez, cuando alguien la mira, y después se ve también sin señal; al cerrar sesión o pasar el móvil a otra persona se borra.
- **Archivos:** `src/services/photoCache.ts`, `src/services/photoCopies.ts`, `src/hooks/useSignedUrl.ts`, `src/hooks/useQcPhotoUrl.ts`, `src/components/common/messaging/ChatAttachmentView.tsx`, `src/components/common/messaging/ChatInfoPanel.tsx`, `src/services/deviceOwner.ts`, `src/services/sharedDevice.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/messaging/ChatAttachmentView.test.tsx` «is not downloaded again when the app is opened again», «is downloaded when somebody stops to look at it, not while the list runs past it»; `src/hooks/useQcPhotoUrl.test.ts` «a photo already seen is not downloaded again each time the history is opened»; `src/services/photoCache.test.ts` «what one person downloaded is not given to the next one», «the photos make room for a check-in, a bucket and a message that do not fit»; `src/context/auth/severalTabs.test.tsx` «the photos I saw do not stay on the phone, even if somebody else is signed in in another tab»
- **Al unir:** Las fotos ocupan 30 MB como mucho y ceden el sitio al trabajo sin enviar: por eso cambian también queueStore.ts, offline.service.ts, message-outbox.service.ts y pending-uploads.service.ts (keepWork y dropPhotos, de photoCopies.ts). useSignedUrl.ts lo creó `1a5eb553` ([CAL-12](07-calidad.md#cal-12), [CHA-19](11-chat-y-avisos.md#cha-19), [CHA-20](11-chat-y-avisos.md#cha-20)): va antes.
- **Cambios:** `9f3b7c15`

### CHA-31

- **Fallaba:** Al mandar un aviso urgente, la app prometía notificaciones y sonido en todos los dispositivos.
- **Ahora:** Dice que sale en rojo y que un móvil sin señal o con los avisos apagados no lo ve al momento.
- **Archivos:** `src/i18n/locales/es/chat.ts`, `src/i18n/locales/en/chat.ts`, `src/i18n/locales/fr/chat.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/modals/BroadcastModal.test.tsx` «shows urgent warning when Urgent priority selected»; `src/i18n/meaning.test.ts` «broadcast.urgent_warning»
- **Cambios:** `4ecd8311`
