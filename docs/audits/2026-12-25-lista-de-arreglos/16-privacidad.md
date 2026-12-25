# Privacidad y protección de la página

14 arreglos. Volver a la [lista general](../2026-12-25-lista-de-arreglos.md) o al [índice por archivo](por-archivo.md).

### PRI-01

- **Fallaba:** Las estadísticas de uso se encendían solas.
- **Ahora:** Solo se envían si se encienden a propósito en la configuración.
- **Archivos:** `src/config/analytics.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/config/analytics.test.ts` «con clave pero sin encenderla (VITE_ENABLE_ANALYTICS) no sale nada»
- **Al unir:** Se encienden con VITE_ENABLE_ANALYTICS=true.
- **Cambios:** `6a7000c6`

### PRI-02

- **Fallaba:** El aviso de una tarjeta que ya lleva otra persona mandaba el nombre de esa persona al servicio que recoge los errores.
- **Ahora:** El nombre solo se ve en la pantalla.
- **Archivos:** `src/utils/badgeTakenError.ts`, `src/stores/slices/crewSlice.ts`, `src/components/modals/AddPickerModal.tsx`, `src/services/picker.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/modals/AddPickerModal.test.tsx` «badge already in use: says whose on screen, and the name never reaches the error log»
- **Al unir:** badgeTakenError.ts es nuevo. Desde `df3573c3` el nombre puede faltar (la lleva alguien de otro huerto), y desde `1ff2bd8c` addPickersBulk devuelve { name, error } de cada persona que no entró, no un texto.
- **Cambios:** `6a7000c6`, `df3573c3`, `1ff2bd8c`

### PRI-03

- **Fallaba:** Los avisos de errores y las estadísticas podían llevar datos personales que iban en la dirección de la página.
- **Ahora:** Antes de enviarlos se quitan las claves de sesión, los correos, los teléfonos y los enlaces de invitación.
- **Archivos:** `src/utils/piiScrub.ts`, `src/config/sentry.ts`, `src/config/analytics.ts`, `src/components/auth/useInvitation.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/config/sentry.test.ts` «las trazas y las grabaciones salen sin la sesión ni el email de la dirección»; `src/config/analytics.test.ts` «limpia la dirección que PostHog añade solo, sin tocar la clave del proyecto»; `src/utils/piiScrub.test.ts` «quita claves de sesión aunque no vayan en una dirección completa», «quita teléfonos NZ», «quita el token de un enlace de invitación (sirve para darse de alta con ella)»
- **Al unir:** Si la otra versión cambia sentry.ts o analytics.ts, todo lo que se envía tiene que seguir pasando por piiScrub.ts. La invitación sale de la dirección en useInvitation.ts (`1506aa19`); antes lo hacía Login.tsx.
- **Cambios:** `6a7000c6`, `c12f8a4f`, `1506aa19`

### PRI-04

- **Fallaba:** El móvil guardaba copias de las respuestas del servidor sin separar de quién eran ni hasta cuándo valían.
- **Ahora:** De las respuestas del servidor solo guarda las listas que las pantallas de campo necesitan sin señal, separadas por persona y durante siete días; las de RR. HH., nómina, auditoría, invitaciones, archivos y contactos no dejan copia. Aparte, y también por persona, guarda las fotos ya vistas del chat y de calidad (30 MB como mucho) y quién está de permiso, sin el tipo ni el motivo. Todo se borra al cerrar sesión o al entrar otra persona.
- **Archivos:** `public/sw-api-cache.js`, `scripts/pwa/api-cache-route.ts`, `vite.config.ts`
- **Base de datos:** no cambia
- **La vigila:** `scripts/pwa/sw-api-cache.test.ts` «never stores %s», «two people asking for the same address get different entries», «does not serve an old answer, and deletes it», «HR and contact data, and copies that do not say whose they are, are deleted», «has one route for the API, with the rules above and an expiry»; `e2e/mobile/pwa.spec.ts` «the lists of the field screens are kept for working without signal, and nothing of HR»
- **Al unir:** vite.config.ts tiene que cargar sw-api-cache.js en importScripts. Si una pantalla de campo necesita sin señal una tabla nueva, se apunta en OFFLINE_TABLES de public/sw-api-cache.js. `85e446f4` y `8ae95b22` ([ENV-11](04-sin-senal-y-envios.md#env-11)) cambian después ese mismo archivo (sus dos fallos están en «Trabajo sin señal y envíos»): van detrás. Al actualizarse, la app pasa sola las listas guardadas por la versión antigua: no hay que vaciar nada a mano.
- **Cambios:** `d2acfb81`, `85e446f4`

### PRI-05

- **Fallaba:** En el pase de lista y en Equipos se veía el tipo de ausencia, y a los móviles llegaban también el motivo y la nota de RR. HH.
- **Ahora:** Solo se ve «De permiso» y si es medio día, y el tipo solo les llega a nómina, RR. HH., administración y quien pidió ese permiso.
- **Archivos:** `src/hooks/useLeave.ts`, `src/repositories/leave.repository.ts`, `src/services/leave.service.ts`, `src/schemas/zod.schemas.ts`, `src/components/common/PresenceBadge.tsx`, `src/components/views/manager/TeamLeaderCard.tsx`, `src/components/views/payroll/TimesheetsTab.tsx`, `src/components/common/rollcall/RollCallCard.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/repositories/leave.repository.test.ts` «asks only who is away and when: no type, reason or decision note reach the phone», «payroll also gets the type, never the reason or the note»; `src/components/views/manager/TeamLeaderCard.leave.test.tsx` «shows "On leave", without the type, for someone on approved leave who is not working»; `src/components/views/payroll/TimesheetsTab.leave.test.tsx` «the manager sees who is on leave today, without the type (nor asks for it)»; `src/hooks/useLeave.test.ts` «does not ask for the type unless told to»
- **Al unir:** Desde `50496187` el pase de lista usa piezas comunes (src/components/common/rollcall): el «De permiso» está ahí y no en AttendanceView.tsx.
- **Cambios:** `53c03dfb`, `50496187`

### PRI-06

- **Fallaba:** Al abrir el chat o elegir personal, el móvil descargaba los correos y teléfonos de todo el huerto.
- **Ahora:** Solo recibe el nombre y el rol, y en Mi cuenta se avisa de que la gente del huerto puede ver el teléfono.
- **Archivos:** `src/repositories/user.repository.ts`, `src/repositories/user-service.repository.ts`, `src/i18n/locales/es/account.ts`, `src/i18n/locales/en/account.ts`, `src/i18n/locales/fr/account.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/repositories/user.repository.test.ts` «asks only for name and role: emails and phones do not reach every phone»; `src/repositories/user-service.repository.test.ts` «asks only for what the staff picker shows (no email or phone)»
- **Cambios:** `bbf58f75`

### PRI-07

- **Fallaba:** El aviso de privacidad decía que todo lo guardado en el móvil iba cifrado, no nombraba a todas las empresas que reciben datos; la política de conservación prometía un borrado automático y una exportación que no existen.
- **Ahora:** Dice qué queda sin cifrar en el dispositivo, quién recibe datos y qué se hace a mano.
- **Archivos:** `src/i18n/locales/en/legal.ts`, `src/i18n/locales/es/legal.ts`, `src/i18n/locales/fr/legal.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/i18n/privacyNotice.test.ts` «names every company that receives data», «says what is not encrypted on the device and does not claim more»
- **Al unir:** Va con docs/legal/PRIVACY_POLICY.md: la versión del documento y la que se guarda al aceptar tienen que ser la misma.
- **Cambios:** `f043f240`

### PRI-08

- **Fallaba:** Las notas de voz no sonaban y, con un servidor propio, la app no podía conectarse o no enseñaba las fotos de calidad y del chat.
- **Ahora:** La página deja pasar las fotos, las notas de voz y el servidor de la propia empresa.
- **Archivos:** `scripts/csp.mjs`, `scripts/csp.d.mts`, `vite.config.ts`, `index.html`
- **Base de datos:** no cambia
- **La vigila:** `scripts/csp.test.ts` «photos and voice notes of the configured Supabase can be shown, also over http», «a phone on the same network can reach the Supabase of the computer»
- **Cambios:** `50850fd0`

### PRI-09

- **Fallaba:** La página no limitaba bien qué código podía ejecutarse en ella.
- **Ahora:** Solo se ejecuta el código de la propia app, y los datos solo van al servidor de la empresa y a los servicios configurados. Las imágenes sí pueden venir de cualquier dirección segura (https).
- **Archivos:** `scripts/csp.mjs`, `scripts/csp.d.mts`, `vite.config.ts`, `index.html`
- **Base de datos:** no cambia
- **La vigila:** `scripts/csp.test.ts` «inline scripts run by their hash in a build, and freely only in development», «a build only talks to its own Supabase, not to any project of the same provider», «Sentry and PostHog are allowed only when they are configured», «goes before any script of the real index.html, after the charset»
- **Al unir:** cspPlugin() tiene que ir el último en vite.config.ts; index.html ya no lleva escrita la lista de lo permitido, y un servicio externo nuevo se añade en scripts/csp.mjs.
- **Cambios:** `50850fd0`

### PRI-10

- **Fallaba:** El aviso de privacidad se daba por aceptado aunque no se guardara la prueba, y sin señal tapaba la app.
- **Ahora:** Primero se guarda la prueba y, si falla, se dice, se puede seguir trabajando y se pregunta más tarde.
- **Archivos:** `src/components/modals/PrivacyConsentModal.tsx`, `src/context/auth/AuthModals.tsx`, `src/context/AuthContext.tsx`, `supabase/seeds/seed_role_users.sql`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/consent.test.tsx` «is not taken as accepted if the consent record was refused, and does not lock the person out», «never blocks a person without signal, and comes back with it»
- **Al unir:** seed_role_users.sql deja el aviso aceptado en las cuentas de prueba: sin eso, las pruebas de navegador se paran en él.
- **Cambios:** `96a80acd`

### PRI-11

- **Fallaba:** El aviso de privacidad solo salía por un camino de entrada y podía no salir nunca.
- **Ahora:** Le sale a quien no lo ha aceptado, entre como entre.
- **Archivos:** `src/context/AuthContext.tsx`, `src/hooks/useAuthSession.ts`, `src/context/auth/AuthModals.tsx`, `src/repositories/auth-context.repository.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/consent.test.tsx` «is shown after signing in, with the role in the sign-in event», «is shown when the app is reopened without having accepted it», «once accepted it is recorded and does not come back, also from the copy on the phone», «is not decided from the copy on the phone»
- **Cambios:** `96a80acd`

### PRI-12

- **Fallaba:** En un móvil u ordenador compartido quedaban las copias de datos de la persona anterior.
- **Ahora:** Se borran antes de que entre otra persona, y lo que falta por enviar no se toca.
- **Archivos:** `src/services/deviceOwner.ts`, `src/context/AuthContext.tsx`, `src/context/auth/useAuthLifecycle.ts`, `src/context/auth/authActions.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/deviceOwner.test.tsx` «the server refused the session with the app closed: they are gone at the login page», «a different person signs in: they are gone (%o)», «the same person reopens without signal: everything stays», «the copies are of another person but mine is here too: I can open without signal»
- **Al unir:** deviceOwner.ts es nuevo.
- **Cambios:** `7337c4b4`, `eb58a8be`

### PRI-13

- **Fallaba:** Si la sesión se perdía sin cerrarla, los datos de los cambios que habían chocado con los de otra persona se quedaban en el móvil para quien entrara después.
- **Ahora:** Se borran al cerrar la sesión, al abrir la app sin sesión, al pulsar «Entrar con otra cuenta» o cuando entra otra persona. Si la sesión se pierde con algo sin enviar, se quedan mientras la app pide la contraseña a su dueño.
- **Archivos:** `src/services/deviceOwner.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/deviceOwner.test.tsx` «a different person signs in: they are gone (%o)»
- **Al unir:** Completa `7337c4b4` ([PRI-12](16-privacidad.md#pri-12)), que creó deviceOwner.ts. Lo demás que `3825832f` cambia ahí y en push.service.ts, que el móvil deje de recibir los avisos de quien salió, está en la fila de avisos (`80e0643b`, [CHA-14](11-chat-y-avisos.md#cha-14), `33740449`, [CHA-14](11-chat-y-avisos.md#cha-14) y `b219836d`, [CHA-14](11-chat-y-avisos.md#cha-14), [CHA-24](11-chat-y-avisos.md#cha-24)).
- **Cambios:** `3825832f`

### PRI-14

- **Fallaba:** Cuando no se podía añadir a una persona, su nombre iba dentro del error que se manda al servicio que recoge los errores.
- **Ahora:** El error se manda sin su nombre.
- **Archivos:** `src/stores/slices/crewSlice.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/stores/slices/crewSlice.real.test.ts` «addPicker sends only real pickers columns and reports DB errors»
- **Al unir:** Completa la fila de `6a7000c6` ([PRI-02](16-privacidad.md#pri-02)) (el nombre de quien ya tiene ese ID), en la misma función: quedarse con la última versión de crewSlice.ts.
- **Cambios:** `df3573c3`
