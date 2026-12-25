# Arranque, peso, versión nueva y Android

14 arreglos. Volver a la [lista general](../2026-12-25-lista-de-arreglos.md) o al [índice por archivo](por-archivo.md).

Sin prueba propia, hay que mirarlos a mano al unir: ARR-03, ARR-04.

### ARR-01

- **Fallaba:** La copia automática de Android podía llevarse los datos guardados de la app a la cuenta personal del móvil o a otro teléfono.
- **Ahora:** Los datos de la app se quedan en ese móvil: ni entran en la copia ni pasan a otro teléfono.
- **Archivos:** `android/app/src/main/AndroidManifest.xml`, `android/app/src/main/res/xml/data_extraction_rules.xml`
- **Base de datos:** no cambia
- **La vigila:** `scripts/android/backup-rules.test.ts` «the app data is not backed up», «%s excludes every folder of the app»
- **Al unir:** AndroidManifest.xml nombra el fichero data_extraction_rules.xml: van juntos o la app de Android no se construye.
- **Cambios:** `b81e20b2`

### ARR-02

- **Fallaba:** En la app de Android no se podían grabar notas de voz porque la app no pedía el micrófono.
- **Ahora:** La app declara el micrófono para que el móvil pueda dar el permiso, y falta probarlo en un teléfono de verdad.
- **Archivos:** `android/app/src/main/AndroidManifest.xml`
- **Base de datos:** no cambia
- **La vigila:** `scripts/android/permissions.test.ts` «%s is declared», «a device without camera or microphone can still install the app»
- **Cambios:** `1c39a270`

### ARR-03

- **Fallaba:** Al crecer la app con estos arreglos, lo que el móvil descarga para trabajar sin señal pasaba del límite de peso.
- **Ahora:** El registro de auditoría, las invitaciones, el alta de la empresa, nómina, administración y corregir cubetas, que solo funcionan con conexión, se guardan la primera vez que se abren.
- **Archivos:** `vite.config.ts`
- **Base de datos:** no cambia
- **La vigila:** sin prueba propia. Ninguna prueba mira qué pantallas se quedan fuera de la descarga; lo vigila el límite de peso de perf-budget.json (npm run perf:budget), que GitHub comprueba al pedir unir cambios y al subirlos a main.
- **Al unir:** La lista de pantallas que se guardan al abrirlas está dos veces en vite.config.ts (la que las deja fuera de la descarga y la que las guarda después) y tiene que ser igual. El límite de la descarga está en perf-budget.json y ahora es de 2660 KB: al unir hay que volver a medirlo.
- **Cambios:** `8eb4f53c`, `3cdca6d9`, `de055a04`, `762af17e`

### ARR-04

- **Fallaba:** La pantalla del runner descargaba al abrirse código de los envíos que aún no hacía falta.
- **Ahora:** Ese código no va en la primera carga: se pide unos cinco segundos después de abrir la app, o antes si hay algo que enviar. Así la pantalla pesa menos al abrirse, y si no se puede cargar, lo pendiente se queda en el móvil y se vuelve a intentar.
- **Archivos:** `src/services/sync.service.ts`
- **Base de datos:** no cambia
- **La vigila:** sin prueba propia. No hay una prueba con título: lo vigila el control de peso del CI (npm run perf:budget, con los límites de perf-budget.json: 293 KB para la pantalla del runner y zod prohibido en el arranque).
- **Al unir:** El límite de peso está en perf-budget.json: 293 KB para la pantalla del runner (297 en main, y esta rama llegó a pasarse antes de este cambio). Al unir, un import directo de los procesadores de la cola lo vuelve a pasar.
- **Cambios:** `8e369f80`

### ARR-05

- **Fallaba:** Al publicarse una versión nueva con la app abierta, la siguiente pantalla daba error y «Reintentar» no servía.
- **Ahora:** La app se recarga sola una vez y, si no basta, dice que esa parte no se ha podido descargar y «Reintentar» recarga.
- **Archivos:** `src/utils/recovery.ts`, `src/components/common/ErrorBoundary.tsx`, `src/components/ui/ComponentErrorBoundary.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/errorScreens.recovery.test.tsx` «reloads by itself once, and says what happens if that did not help», «retrying a section that could not be downloaded reloads the page», «any other crash does not reload by itself»
- **Al unir:** src/utils/recovery.ts es nuevo y lo usan las dos pantallas de error.
- **Cambios:** `f9f29db7`

### ARR-06

- **Fallaba:** «Limpiar caché», en la pantalla de error, borraba también la app guardada para abrir sin señal y ajustes que solo estaban en ese móvil.
- **Ahora:** Solo quita copias que se pueden volver a descargar, comprueba antes que hay señal y, si no la hay, no toca nada y lo dice.
- **Archivos:** `src/utils/recovery.ts`, `src/components/common/ErrorBoundary.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/errorScreens.recovery.test.tsx` «without signal keeps the app and its data on the phone, and says why», «with signal drops the saved copies, but never the app itself, the session or the settings»; `src/components/common/ErrorBoundary.test.tsx` «clearing the cache keeps the installed app (it has to open without signal) and what only this phone knows»
- **Al unir:** El botón también quita la copia de trabajo de la app (harvest-pro-storage) porque lo que falta por enviar se guarda aparte, en la base del móvil: la otra versión no puede guardar ahí nada sin enviar. Desde `2cb28266` ([TXT-31](14-textos-e-idiomas.md#txt-31), [TXT-34](14-textos-e-idiomas.md#txt-34)) el botón se llama «Descargar los datos otra vez».
- **Cambios:** `f9f29db7`, `09b2411e`

### ARR-07

- **Fallaba:** Con un navegador viejo o una descarga cortada, la pantalla de arranque daba vueltas para siempre, sin texto ni botón.
- **Ahora:** A los quince segundos explica qué hacer en los tres idiomas y deja reintentar.
- **Archivos:** `index.html`
- **Base de datos:** no cambia
- **La vigila:** `e2e/mobile/pwa.spec.ts` «arranque que no termina: lo dice y deja reintentar (navegador viejo o descarga cortada)»
- **Al unir:** Va en index.html solo con estilos y un enlace, porque es para cuando el código de la app no arranca: no hay que pasarlo a la app.
- **Cambios:** `71049188`

### ARR-08

- **Fallaba:** Una app instalada que nunca se cierra seguía días con la versión vieja y sus fallos.
- **Ahora:** Mira cada hora si hay versión nueva y cambia cuando la persona vuelve tras cinco minutos fuera, nunca con algo a medias.
- **Archivos:** `src/utils/appUpdate.ts`, `src/index.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/utils/appUpdate.test.ts` «asks when the app comes back after a while, not every time the screen is unlocked», «reloads when the person comes back after being away, never while they are using it», «waits with %s»
- **Al unir:** src/index.tsx llama a watchForNewVersion() solo en producción. Sabe que hay algo a medias por las ventanas con role="dialog" y por los campos con texto: las ventanas nuevas tienen que llevar ese role.
- **Cambios:** `a02f2688`

### ARR-09

- **Fallaba:** Cerrar sesión borraba también la app guardada en el móvil, y la siguiente persona no podía abrirla sin señal.
- **Ahora:** La app se queda en el móvil.
- **Archivos:** `src/context/auth/authActions.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/authActions.test.ts` «la app instalada se queda: sin ella el siguiente no puede abrirla sin señal»
- **Cambios:** `7fde75da`

### ARR-10

- **Fallaba:** Con las cookies bloqueadas o en algún modo privado antiguo, la app se quedaba en el logotipo sin decir nada.
- **Ahora:** Se abre y se puede trabajar mientras no se cierre la pestaña.
- **Archivos:** `src/utils/storageFallback.ts`, `src/index.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/utils/storageFallback.test.ts` «%s: the app works from memory», «a storage that works, or is only full, is left alone»
- **Al unir:** La línea que carga storageFallback tiene que ser la primera de src/index.tsx.
- **Cambios:** `78b3bb02`

### ARR-11

- **Fallaba:** La app de Android y una web puesta en otra dirección no podían hablar con las funciones del servidor.
- **Ahora:** La de Android puede siempre, y las direcciones propias se apuntan una a una en la configuración del servidor.
- **Archivos:** `supabase/functions/_shared/security.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/test/edge/cors.test.ts` «lets the Android app call the functions», «lets in the exact addresses of ALLOWED_ORIGINS, with stray spaces, slashes and commas», «a wildcard in the secret opens nothing»
- **Al unir:** Las direcciones propias van en el secreto ALLOWED_ORIGINS de las funciones, exactas y separadas por comas. El ejemplo de configuración del proyecto también cambia en este commit.
- **Cambios:** `63de45db`

### ARR-12

- **Fallaba:** Al abrir la app, los móviles de campo descargaban también los textos de la oficina, que no usan.
- **Ahora:** En inglés, esos textos llegan con la primera pantalla de oficina, y la app arranca con menos peso en todos los idiomas. En español y francés siguen dentro del archivo de cada idioma, que se descarga entero.
- **Archivos:** `src/i18n/office.ts`, `scripts/i18n/compact-locales.mjs`, `scripts/i18n/office-texts.mjs`, `perf-budget.json`, `src/pages/Manager.tsx`, `src/pages/HHRR.tsx`, `src/pages/Payroll.tsx`, `src/pages/Admin.tsx`
- **Base de datos:** no cambia
- **La vigila:** `scripts/i18n/compact-locales.test.ts` «leaves out of the start of the app what only the office needs, and nothing a field screen asks for», «the app starts without them, and has every text once an office page is open», «%s: the same whether the language or the office page comes first», «%s brings them, before anything else it imports»
- **Al unir:** Cada página de oficina (también LogisticsDept.tsx y OnboardingPage.tsx) carga «@/i18n/office» lo primero, y una página nueva se añade a OFFICE_PAGES en scripts/i18n/office-texts.mjs. Bajaron los límites de perf-budget.json (/login 272 KB y /runner 293 KB) y se quitaron 65 textos sin uso.
- **Cambios:** `6ea4f4ef`

### ARR-13

- **Fallaba:** Al entrar, la app despertaba en el servidor una función que ninguna pantalla usa.
- **Ahora:** Solo despierta las tres que hacen falta.
- **Archivos:** `src/services/edgeFunctionWarmup.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/edgeFunctionWarmup.service.test.ts` «start() dispara ping inmediato a las 3 funciones críticas»
- **Cambios:** `6ad56192`

### ARR-14

- **Fallaba:** La banda «instala la app para no perder datos» salía también en los ordenadores de la oficina, donde no se apunta nada sin señal.
- **Ahora:** Solo sale en móviles y tabletas.
- **Archivos:** `src/components/common/StoragePersistBanner.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/StoragePersistBanner.test.tsx` «en un ordenador con ratón no se muestra: allí no hay nada que instalar», «se muestra cuando risk=1 y no dismissed»
- **Cambios:** `bd698c59`
