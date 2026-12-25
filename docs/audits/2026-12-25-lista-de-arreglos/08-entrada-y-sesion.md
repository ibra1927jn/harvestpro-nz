# Entrada, sesión y código de dos pasos

25 arreglos. Volver a la [lista general](../2026-12-25-lista-de-arreglos.md) o al [índice por archivo](por-archivo.md).

### ENT-01

- **Fallaba:** Algunas acciones del chat y de los avisos no pedían todas las comprobaciones en las cuentas que entran con código de dos pasos.
- **Ahora:** Exigen una cuenta activa y, en esas cuentas, el código puesto.
- **Archivos:** ninguno de la app
- **Base de datos:** `20261224015000_rpc_requires_2fa.sql`: Funciones register_push_subscription(), set_conversation_muted() y update_conversation(): exigen cuenta activa (is_active_member) y código de dos pasos (mfa_satisfied).
- **La vigila:** `supabase/tests/security/70_mfa.sql` «aal1 or deactivated: cannot register a device for push notifications», «aal1: cannot add people to a group it created», «aal1 or deactivated: cannot mute a conversation», «catalog: every SECURITY DEFINER function users can call checks 2FA»
- **Al unir:** Con esta migración, el móvil de quien usa código solo se puede apuntar a los avisos después de ponerlo: hace falta también el cambio de MFAGuard.tsx de `b21fe9ba` ([CHA-01](11-chat-y-avisos.md#cha-01)), o esas cuentas se quedan sin avisos al volver a entrar. La última prueba mira todas las funciones con permisos propios que puede llamar una cuenta: si la otra versión añade alguna sin esa comprobación, falla.
- **Cambios:** `197ecbf0`

### ENT-02

- **Fallaba:** Quien perdía el móvil del código de dos pasos se quedaba fuera, y nadie podía ayudar desde la app.
- **Ahora:** Administración lo restablece en Usuarios, y la persona entra con su contraseña y lo configura de nuevo.
- **Archivos:** `src/pages/admin/AdminUsersTab.tsx`, `src/pages/Admin.tsx`, `src/services/admin.service.ts`, `supabase/functions/manage-admin/index.ts`, `supabase/functions/_shared/security.ts`, `src/types/database.types.ts`
- **Base de datos:** `20261224040000_admin_reset_2fa.sql`: Función nueva admin_reset_2fa(p_user_id): solo una cuenta de administración activa, con su código puesto y nunca sobre sí misma; quita el autenticador, cierra las sesiones de esa persona y lo apunta en audit_logs.
- **La vigila:** `supabase/tests/security/99_reset_2fa.sql` «an admin with 2FA resets a manager: factor gone, sessions closed, audited with the author», «an admin with only the password cannot reset anybody», «an admin cannot reset their own 2FA», «cannot reset the 2FA of anybody»; `src/test/edge/manage-admin.reset-2fa.test.ts` «an admin with 2FA removes the authenticator of another person»; `src/pages/admin/AdminUsersTab.test.tsx` «only for roles that sign in with 2FA, and never for oneself»; `supabase/functions/tests/manage_admin_test.ts` «reset_2fa: only an admin with 2FA, never on oneself»
- **Al unir:** La migración antes que la función manage-admin, y esta antes que la app.
- **Cambios:** `555d88c6`

### ENT-03

- **Fallaba:** En una versión intermedia de esta rama, con una conexión que ni contesta ni falla la app tardaba minuto y medio en abrirse.
- **Ahora:** A los 5 segundos se abre con el perfil guardado en el móvil.
- **Archivos:** `src/repositories/auth-context.repository.ts`, `src/repositories/savedProfile.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/repositories/auth-context.slowSignal.test.ts` «opens with the saved profile after a few seconds, and a late answer is kept for next time»
- **Al unir:** En main se abría a los 5 segundos con la copia del navegador: dejó de poder cuando `d2acfb81` ([PRI-04](16-privacidad.md#pri-04)) sacó de esa copia el correo y el teléfono, y `399ad252` ([CUB-01](05-escaner-y-cubetas.md#cub-01), [ENV-01](04-sin-senal-y-envios.md#env-01), [ENV-03](04-sin-senal-y-envios.md#env-03)…) puso el plazo de 30 segundos. Los tres van juntos. Sin perfil guardado actúa el límite de 20 segundos de `44299bba` ([ENT-04](08-entrada-y-sesion.md#ent-04)), y después cambian los mismos ficheros `09b2411e` ([ENT-20](08-entrada-y-sesion.md#ent-20), [HUE-05](13-huertos-y-temporadas.md#hue-05)) y, en auth-context.repository.ts, `49fc1efc` ([HUE-07](13-huertos-y-temporadas.md#hue-07)): quedarse con la última versión.
- **Cambios:** `b85e5822`

### ENT-04

- **Fallaba:** Sin copia en el móvil y con un servidor que no contesta, la app tardaba minuto y medio en decir algo.
- **Ahora:** En 20 segundos abre o dice que no hay conexión.
- **Archivos:** `src/repositories/auth-context.repository.ts`, `src/repositories/savedProfile.ts`, `src/hooks/useAuthSession.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/repositories/auth-context.slowSignal.test.ts` «nothing saved and no answer: gives up after 20 s instead of a minute and a half, and a late answer is kept»; `src/context/auth/reopenOffline.test.tsx` «a copy older than 7 days does not open the app, and the signal lets the person in»
- **Al unir:** Con copia en el móvil abre a los 5 segundos (`b85e5822`, [ENT-03](08-entrada-y-sesion.md#ent-03)). `09b2411e` ([ENT-20](08-entrada-y-sesion.md#ent-20), [HUE-05](13-huertos-y-temporadas.md#hue-05)) cambia después los mismos tres archivos, y `49fc1efc` ([HUE-07](13-huertos-y-temporadas.md#hue-07)) vuelve a cambiar auth-context.repository.ts: quedarse con la última versión.
- **Cambios:** `44299bba`

### ENT-05

- **Fallaba:** Al recuperar una sesión perdida, lo que quedaba sin enviar se daba por rechazado.
- **Ahora:** Se pide también el código de dos pasos antes de enseñar la app, y lo pendiente espera hasta entonces.
- **Archivos:** `src/components/MFAGuard.tsx`, `src/context/AuthContext.tsx`, `src/context/auth.types.ts`, `src/services/sync-queue/queueOwner.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/sessionLost.test.tsx` «a manager who signs in again must type the 2FA code, and nothing is sent before it», «unlocking the phone with the same session does not hide the app»
- **Cambios:** `5c8aef49`

### ENT-06

- **Fallaba:** Si el servidor cerraba la sesión con la app abierta, la app se quedaba congelada hasta recargarla.
- **Ahora:** La sesión se cierra bien o, si queda algo sin enviar, la app pide la contraseña sin borrar nada.
- **Archivos:** `src/context/auth/useAuthLifecycle.ts`, `src/context/AuthContext.tsx`, `src/services/storedSession.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/sessionLost.test.tsx` «server refuses the token, nothing unsent: signs out, wipes and keeps answering», «server refuses the token with unsent work: asks for the password and nothing is wiped», «person signs out with unsent work and says yes: signs out once»
- **Al unir:** storedSession.ts es nuevo y lo usan casi todos los arreglos de sesión. En useAuthLifecycle.ts no se puede esperar a cerrar o renovar la sesión dentro del aviso de supabase-js: es lo que congelaba la app.
- **Cambios:** `5c8aef49`

### ENT-07

- **Fallaba:** Si el servidor rechazaba la sesión justo mientras la app abría, se quedaba a medio abrir.
- **Ahora:** Termina de cerrarla y lleva a la pantalla de entrar.
- **Archivos:** `src/context/auth/useAuthLifecycle.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/reopenOffline.test.tsx` «the server refuses the session just while the app opens with what is on the phone: it does not stay half open»
- **Al unir:** El fallo lo trajo `f2f176ff` ([ENT-10](08-entrada-y-sesion.md#ent-10)), que abre la app con lo guardado en el móvil, y nunca estuvo en main: van juntos.
- **Cambios:** `eb58a8be`

### ENT-08

- **Fallaba:** Dos pestañas duplicadas podían enseñar a una persona mientras se usaba la sesión de otra.
- **Ahora:** Si otra persona entra en una, la otra se recarga y deja de enseñar a la anterior.
- **Archivos:** `src/context/auth/useAuthLifecycle.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/severalTabs.test.tsx` «two tabs with one session key: another person signs in, and this one stops showing the previous one»
- **Cambios:** `7fde75da`

### ENT-09

- **Fallaba:** Cambiar la contraseña en una pestaña echaba a la misma persona de las demás y borraba lo guardado en el móvil.
- **Ahora:** Las demás pestañas siguen con la sesión buena, sin borrar nada ni pedir la contraseña.
- **Archivos:** `src/context/auth/useAuthLifecycle.ts`, `src/services/storedSession.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/severalTabs.test.tsx` «its session was refused but another tab of the same person has a good one: carries on with it»
- **Cambios:** `7fde75da`

### ENT-10

- **Fallaba:** Al abrir la app sin señal pasada una hora, se quedaba cargando o pedía una contraseña que sin señal no sirve.
- **Ahora:** Abre con lo guardado en el móvil, hasta 7 días, y renueva la sesión al volver la señal.
- **Archivos:** `src/services/sessionGate.ts`, `src/services/supabase.ts`, `src/services/storedSession.ts`, `src/context/auth/useAuthLifecycle.ts`, `src/components/MFAGuard.tsx`, `src/context/auth/authLogic.ts`, `src/context/auth/useSessionKeepAlive.ts`, `src/context/auth/authActions.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/reopenOffline.test.tsx` «no signal: opens with what is on the phone, without waiting», «no signal, a manager with the 2FA already done: opens too», «no signal, a manager who had not typed the 2FA code: stays out until there is signal», «a signal that never answers: opens in a few seconds», «a copy older than 7 days does not open the app, and the signal lets the person in»
- **Al unir:** sessionGate.ts es nuevo y envuelve el fetch y el getSession del cliente en src/services/supabase.ts: van juntos.
- **Cambios:** `f2f176ff`, `3a691dee`

### ENT-11

- **Fallaba:** Con el servidor de sesiones saturado, la app lo tomaba por una sesión cerrada, echaba a la persona y borraba lo guardado en el móvil.
- **Ahora:** Espera y lo vuelve a intentar.
- **Archivos:** `src/services/sessionGate.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/sessionGate.test.ts` «renewing answered %i: it is a wait, supabase-js must not drop the session»
- **Cambios:** `eb58a8be`

### ENT-12

- **Fallaba:** Con el reloj del móvil mal puesto por horas, la sesión se pedía otra vez en cada consulta o se usaba caducada, y los cambios de rol o de huerto no llegaban.
- **Ahora:** La caducidad se cuenta con la hora del propio móvil, y se renueva cuando toca.
- **Archivos:** `src/services/sessionGate.ts`, `src/services/storedSession.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/wrongClock.test.tsx` «ahead: reads do not ask for a new token each time, and a change made by an admin arrives», «behind: the token is renewed when it really expires», «it was ahead and somebody puts it right: asks for a new token instead of using a dead one for hours»
- **Al unir:** `67b78c0c` ([ENV-26](04-sin-senal-y-envios.md#env-26)) añade después phoneAheadBy en storedSession.ts: quedarse con la última versión.
- **Cambios:** `226d58da`

### ENT-13

- **Fallaba:** Con la sesión perdida y algo sin enviar, nadie más podía usar ese móvil.
- **Ahora:** Hay un botón «Entrar con otra cuenta»: lo que falta por enviar se queda esperando a su dueño, y las copias de datos y los avisos de la persona anterior se quitan de ese móvil.
- **Archivos:** `src/components/modals/ReAuthModal.tsx`, `src/context/auth/AuthModals.tsx`, `src/context/auth/authActions.ts`, `src/context/AuthContext.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/sessionLost.test.tsx` «shared phone: another person can carry on, and the unsent work stays with its owner»
- **Cambios:** `7337c4b4`

### ENT-14

- **Fallaba:** Si administración cambiaba a alguien de huerto o de rol, su app seguía con lo anterior hasta cerrarla y sus cubetas se rechazaban.
- **Ahora:** La app se entera al desbloquear el móvil, al volver la señal o al volver a entrar. Si cambió el huerto, lo dice; si solo cambió el puesto, pasa a las pantallas nuevas sin aviso.
- **Archivos:** `src/context/auth/useProfileRefresh.ts`, `src/components/common/OrchardDataBootstrap.tsx`, `src/repositories/auth-context.repository.ts`, `src/context/AuthContext.tsx`, `src/context/auth/useAuthLifecycle.ts`, `src/stores/storeSync.ts`, `src/stores/storeTypes.ts`, `src/context/auth/AuthModals.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/profileRefresh.test.tsx` «%s: new role and orchard, and the next scan goes to the new one», «a read that fails changes nothing: nobody is thrown out with bad signal», «moved while the session was lost: signing in again reads it», «nothing changed: the screens do not reload, and unlocking many times asks once a minute»
- **Al unir:** useProfileRefresh.ts es nuevo.
- **Cambios:** `9d7ae053`, `3b8150da`

### ENT-15

- **Fallaba:** El enlace de contraseña olvidada abría la app sin pedir una contraseña nueva.
- **Ahora:** Se elige la contraseña nueva antes que nada, y los demás dispositivos tienen que entrar con ella.
- **Archivos:** `src/components/auth/NewPasswordGate.tsx`, `src/components/auth/NewPasswordScreen.tsx`, `src/services/passwordRecovery.ts`, `src/services/account.service.ts`, `src/repositories/account.repository.ts`, `src/index.tsx`, `src/context/AuthContext.tsx`, `src/services/supabase.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/passwordRecovery.test.tsx` «asks for a new password before anything else, with the rules of My account», «closing the app halfway does not skip it», «a manager types the 2FA code first», «halfway and then without signal: the person can work, and is asked when the signal returns», «a normal sign-in is not asked»
- **Al unir:** NewPasswordGate va dentro de MFAGuard en src/index.tsx: primero el código de dos pasos y después la contraseña.
- **Cambios:** `63ab7e57`

### ENT-16

- **Fallaba:** Al cerrar sesión, las otras pestañas de la misma persona seguían abiertas sin sesión, y una que estuviera renovándola volvía a entrar.
- **Ahora:** Todas las pestañas de esa persona van a la pantalla de entrar, también sin señal.
- **Archivos:** `src/context/auth/authActions.ts`, `src/context/auth/useAuthLifecycle.ts`, `src/services/storedSession.ts`, `src/services/authStorageKey.ts`, `src/context/AuthContext.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/severalTabs.test.tsx` «closes the other sessions of this person on this device, here and on the server», «without signal they are gone from the device too», «goes to the sign-in page when the sign-out ends, without wiping or asking for the password», «still renewing the session when the person leaves in another tab: does not end up inside»
- **Cambios:** `7fde75da`, `87a898eb`

### ENT-17

- **Fallaba:** Si el móvil cerraba la app a mitad de un cierre de sesión, al abrirla se volvía a la cuenta.
- **Ahora:** Al abrirla se termina el cierre sin enseñar la cuenta y, si no se puede, la app abre y lo intenta la próxima vez.
- **Archivos:** `src/context/auth/authActions.ts`, `src/context/auth/useAuthLifecycle.ts`, `src/context/AuthContext.tsx`, `src/services/storedSession.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/severalTabs.test.tsx` «opening it again finishes the sign-out instead of going back in», «and the account does not open meanwhile, however long the server takes», «the sign-out cannot be finished now: the app still opens, and the next opening tries again»
- **Cambios:** `7fde75da`, `fe001528`

### ENT-18

- **Fallaba:** Si se perdía la respuesta al cambiar la contraseña, al repetir la app decía que debía ser distinta o que la actual no valía.
- **Ahora:** Reconoce que ya se guardó y sigue adelante.
- **Archivos:** `src/services/account.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/account.service.test.ts` «the first attempt was saved but its answer was lost: trying again is not «wrong password»»; `src/context/auth/passwordRecovery.test.tsx` «the answer to the first attempt was lost but the password was saved: trying again goes on»
- **Cambios:** `8ca5a7cd`

### ENT-19

- **Fallaba:** Un enlace de correo caducado o ya usado llevaba a la pantalla de entrar sin explicar nada.
- **Ahora:** La pantalla de entrar dice que el enlace ha caducado y cómo pedir otro.
- **Archivos:** `src/services/passwordRecovery.ts`, `src/pages/Login.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/passwordRecovery.test.tsx` «an expired or already used link says so on the sign-in page»
- **Cambios:** `8ca5a7cd`

### ENT-20

- **Fallaba:** Si el servidor tardaba y otra pestaña tenía bloqueados los datos guardados en el móvil, la app se quedaba esperando sin fin al entrar.
- **Ahora:** Espera tres segundos, sigue con el servidor y, si tampoco contesta, lo dice.
- **Archivos:** `src/repositories/savedProfile.ts`, `src/repositories/auth-context.repository.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/repositories/auth-context.slowSignal.test.ts` «the server is enough to come in, and with neither it gives up»
- **Al unir:** savedProfile.ts lo creó `b85e5822` ([ENT-03](08-entrada-y-sesion.md#ent-03)): va después.
- **Cambios:** `09b2411e`

### ENT-21

- **Fallaba:** Si los datos guardados en el móvil no se podían leer, cerrar sesión se quedaba esperando para siempre y la cuenta seguía abierta.
- **Ahora:** Pregunta antes, porque no se sabe qué se perdería, y sale.
- **Archivos:** `src/services/pendingWork.service.ts`, `src/services/sharedDevice.ts`, `src/context/auth/authActions.ts`, `src/context/auth/authLogic.ts`, `src/context/auth/useAuthLifecycle.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/signOutBlockedDb.test.ts` «asks first, because it is not known what would be lost, and then lets the person out», «the session goes and the app reaches the sign-in page»
- **Cambios:** `fe001528`

### ENT-22

- **Fallaba:** Con una conexión que no contesta, la app tardaba 30 segundos en abrir esperando la lista de huertos.
- **Ahora:** Abre sin esperarla, y la lista aparece cuando llega.
- **Archivos:** `src/context/AuthContext.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/reopenOffline.test.tsx` «the same with a token that is still good: the list of orchards does not hold the app back», «a list of orchards that arrives late is shown when it arrives»
- **Cambios:** `49fc1efc`

### ENT-23

- **Fallaba:** Si la contraseña valía pero no se podía leer la ficha, o la cuenta no tenía rol, salía una pantalla vacía.
- **Ahora:** Se queda en la pantalla de entrar, que dice por qué, y entra sola cuando la ficha llega.
- **Archivos:** `src/context/AuthContext.tsx`, `src/routes.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/signInNoProfile.test.tsx` «stays out, and the next answer of the server lets the person in without typing anything»; `src/routes.test.tsx` «sin rol va a /login, no a una pantalla vacía»
- **Al unir:** El motivo que enseña la pantalla de entrar lo guarda src/services/registration.service.ts (`1506aa19`, [CTA-08](09-cuentas-e-invitaciones.md#cta-08), [CTA-09](09-cuentas-e-invitaciones.md#cta-09) y `5bd100d9`, [CTA-10](09-cuentas-e-invitaciones.md#cta-10)) y lo elige src/hooks/useAuthSession.ts, que `44299bba` ([ENT-04](08-entrada-y-sesion.md#ent-04)) cambió para decir que no hay conexión.
- **Cambios:** `b3a80ea9`

### ENT-24

- **Fallaba:** Al ir a la app de códigos y volver, el alta del código de dos pasos se perdía, y esa pantalla no tenía salida.
- **Ahora:** Durante 15 minutos se puede seguir donde se dejó o generar otra clave, y hay un botón para cerrar sesión.
- **Archivos:** `src/components/MFASetup.tsx`, `src/hooks/useMFA.ts`, `src/components/MFAGuard.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/MFASetup.resume.test.tsx` «coming back asks for the code of the key already in the authenticator app», «who had not added the key goes back and gets a new one», «never removes the authenticator in use»; `src/components/MFAGuard.test.tsx` «the setup screen lets the person sign out»; `e2e/mobile/two-step-setup.spec.ts` «the page reloads on the way back from the codes app: the key already copied still works», «who lost the key gets a new one, and nobody is locked in the screen»
- **Cambios:** `b3a80ea9`

### ENT-25

- **Fallaba:** La pantalla del código decía que caducaba en 30 segundos y ofrecía reenviarlo, y ninguna de las dos cosas existía.
- **Ahora:** Solo pide el código y, si falla la señal, lo dice en vez de llamarlo código erróneo.
- **Archivos:** `src/components/MFAVerify.tsx`, `src/i18n/locales/es/auth.ts`, `src/i18n/locales/en/auth.ts`, `src/i18n/locales/fr/auth.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/MFAVerify.test.tsx` «does not say that the code expires nor offer to send it again», ««%s» is not a wrong code»
- **Cambios:** `b3a80ea9`
