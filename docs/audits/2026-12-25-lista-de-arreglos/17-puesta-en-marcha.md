# Copias, puesta en marcha y herramientas

16 arreglos. Volver a la [lista general](../2026-12-25-lista-de-arreglos.md) o al [índice por archivo](por-archivo.md).

Sin prueba propia, hay que mirarlos a mano al unir: HER-01, HER-02, HER-04, HER-05.

### HER-01

- **Fallaba:** Varias piezas de terceros con las que está hecha la app tenían fallos de seguridad conocidos, alguno crítico.
- **Ahora:** Las que tenían fallos críticos están en la versión corregida, y las que aún tienen avisos están apuntadas en el registro de la revisión.
- **Archivos:** `package.json`, `package-lock.json`
- **Base de datos:** no cambia
- **La vigila:** sin prueba propia. No tiene prueba propia: la revisión automática de GitHub (.github/workflows/security.yml) solo falla con avisos críticos en las piezas que usa la app. Conviene repetir npm audit después de unir.
- **Al unir:** Quedarse con la versión más alta de cada paquete y volver a generar package-lock.json. package.json lo cambian también `bcacffe0` ([HER-02](17-puesta-en-marcha.md#her-02)), `567983d8` ([HER-09](17-puesta-en-marcha.md#her-09)), `b3a80ea9` ([CUB-13](05-escaner-y-cubetas.md#cub-13), [CUB-21](05-escaner-y-cubetas.md#cub-21), [CUB-22](05-escaner-y-cubetas.md#cub-22)…) y `591169ac` ([HER-03](17-puesta-en-marcha.md#her-03)): son órdenes nuevas o cambiadas, no paquetes.
- **Cambios:** `40f9d0d7`

### HER-02

- **Fallaba:** Todas las pruebas se pasaban con la hora de Nueva Zelanda, así que ninguna podía notar un fallo de un ordenador o un móvil con otra zona horaria.
- **Ahora:** Una orden aparte pasa las pruebas de la app, las de la carpeta src, como si el dispositivo estuviera en Honolulu. Las de scripts, tests y funciones del servidor solo se pasan con la hora de Nueva Zelanda.
- **Archivos:** `package.json`, `vitest.config.ci.ts`, `vitest.config.ts`
- **Base de datos:** no cambia
- **La vigila:** sin prueba propia. Es la propia forma de pasar las pruebas: npm run test:tz.
- **Cambios:** `bcacffe0`

### HER-03

- **Fallaba:** Las pruebas de navegador de ordenador no comprobaban la app: nadie las ejecutaba, y contra una página vacía 20 de 253 salían en verde.
- **Ahora:** Hay una sola suite, contra la app compilada y el servidor de verdad, en móvil y en ordenador. Incluye los 16 flujos entre puestos.
- **Archivos:** `package.json`, `playwright.config.ts`, `knip.json`
- **Base de datos:** no cambia
- **La vigila:** `e2e/mobile/office-accounts.spec.ts` «another job for somebody with the app open: their phone moves to the new screen, and back», «an account closed with a bucket still on the phone: nobody gets in with it, and the bucket is not lost»; `e2e/mobile/role-flows.spec.ts` «16. the manager closes the day: the field is told and nothing else goes in»
- **Al unir:** Si la versión del PC tocó alguna de las 34 pruebas viejas de e2e/, git preguntará: se retiraron a propósito. Los nombres de las órdenes de package.json no cambian.
- **Cambios:** `591169ac`

### HER-04

- **Fallaba:** Entre las doce de la noche y la una y media, hora de Nueva Zelanda, no se podían cargar los datos de ejemplo del día.
- **Ahora:** Se cargan a cualquier hora.
- **Archivos:** `supabase/seeds/seed_today_local.sql`
- **Base de datos:** no cambia
- **La vigila:** sin prueba propia. Solo falla a esas horas; se comprobó a mano. El ensayo de una base nueva carga este fichero a la hora en que se ejecute.
- **Cambios:** `b79ac127`

### HER-05

- **Fallaba:** El guion que prepara la invitación de la primera persona que lleva el huerto, en una instalación nueva, fallaba siempre.
- **Ahora:** Crea la invitación y devuelve su enlace de un solo uso, y repetirlo hace un enlace nuevo.
- **Archivos:** `supabase/seeds/seed_production_admin.sql`
- **Base de datos:** `20261224045000_invitation_links.sql`: Hace falta antes: función invite_token_hash() y columna allowed_registrations.token_hash.
- **La vigila:** sin prueba propia. Ninguna prueba lo ejecuta: scripts/demo-seeds.test.ts lo aparta de los datos de ejemplo.
- **Cambios:** `b5479c7a`

### HER-06

- **Fallaba:** La copia de seguridad hecha a mano podía dejar un archivo vacío que parecía bueno.
- **Ahora:** Solo deja el archivo si se ha podido volver a leer.
- **Archivos:** `scripts/backup.sh`
- **Base de datos:** no cambia
- **La vigila:** `scripts/backup.test.ts` «leaves no file that looks like a backup when pg_dump fails», «leaves no file that looks like a backup when the dump cannot be read back»
- **Cambios:** `f9923a1b`

### HER-07

- **Fallaba:** La copia hecha a mano no guardaba los permisos, y restaurarla encima de una base con datos los estropeaba.
- **Ahora:** Guarda los permisos, no restaura encima de datos y dice cuál es la forma segura.
- **Archivos:** `scripts/backup.sh`
- **Base de datos:** no cambia
- **La vigila:** `scripts/backup.test.ts` «keeps owners and permissions in the dump», «refuses to restore on top of a database and says which way is safe»
- **Al unir:** Para restaurar: scripts/restore-local.sh --fresh-stack (guía en docs/backups-local.md).
- **Cambios:** `f9923a1b`

### HER-08

- **Fallaba:** La copia con las nóminas y los teléfonos no quedaba reservada a quien la hacía.
- **Ahora:** Con los guiones de Linux y Mac (.sh), solo puede leerla quien la hace. El de Windows (backup-local.ps1) no cambia los permisos: la copia queda con los de la carpeta o el disco donde se guarda.
- **Archivos:** `scripts/backup-local.sh`, `scripts/backup.sh`
- **Base de datos:** no cambia
- **La vigila:** `scripts/backup.test.ts` «writes a dump only its owner can read», «leaves a copy that other users of the computer can neither read nor change»
- **Al unir:** Las copias hechas antes conservan los permisos que tenían: conviene revisarlos a mano.
- **Cambios:** `33149f06`

### HER-09

- **Fallaba:** Al arrancar la base y la app en el ordenador, no quedaban limitadas a ese ordenador.
- **Ahora:** La app solo se abre en el propio ordenador, y una orden que se ejecuta una sola vez deja también la base cerrada a la red sin tocar los datos.
- **Archivos:** `scripts/supabase-local-only.mjs`, `vite.config.ts`, `package.json`
- **Base de datos:** no cambia
- **La vigila:** `scripts/supabase-local-only.test.ts` «creates the network that `supabase start` will use, open only to this computer», «does nothing when it is already closed», «with Supabase running on an open network, changes nothing and asks to stop it first»
- **Al unir:** En cada ordenador, una vez y con Supabase parado: npm run supabase:local-only (está explicado en README.md). Para abrir la app a la red a propósito: npm run dev -- --host (lo dice vite.config.ts, no el README).
- **Cambios:** `567983d8`

### HER-10

- **Fallaba:** La búsqueda de claves olvidadas en el código terminaba siempre en verde en GitHub, aunque encontrase una.
- **Ahora:** Si encuentra una clave, la comprobación falla y dice dónde está.
- **Archivos:** `.github/workflows/security.yml`, `.gitleaks.toml`
- **Base de datos:** no cambia
- **La vigila:** `scripts/ci/security-workflow.test.ts` «a committed key fails the job», «the exceptions of the key scanner are values, never whole files or commits»
- **Al unir:** Al unir, volver a pasarla: una clave nueva en la otra versión la hará fallar, y es lo que tiene que hacer.
- **Cambios:** `6d99d938`

### HER-11

- **Fallaba:** En el proyecto quedaban guiones antiguos que vaciaban la base o cambiaban sus permisos.
- **Ahora:** Ya no están, y el que prepara la prueba de carga se niega a vaciar una base con cuentas reales.
- **Archivos:** `scripts/loadsim/reset.sh`, `scripts/apply_all_migrations.sql`, `scripts/reset_demo_accounts.sql`, `supabase/archive/full_database_reset_v1.sql`, `supabase/archive/reset_database_v1.sql`, `supabase/archive/reset_personal.sql`, `supabase/archive/fix_permissions_and_orchards.sql`, `supabase/archive/update_rls_managers.sql`
- **Base de datos:** no cambia
- **La vigila:** `scripts/demo-seeds.test.ts` «the old scripts that wiped the database or reopened permissions are gone», «does not wipe a database with accounts that are not demo ones, and says how to go on»
- **Al unir:** Menos reset.sh, todos estos archivos están borrados. Al unir no deben volver ni la carpeta supabase/archive ni los .sql antiguos de scripts (quedan dev-disable-mfa.sql y dev-enable-mfa.sql): la prueba falla si aparecen.
- **Cambios:** `2d8043d6`

### HER-12

- **Fallaba:** Los datos de ejemplo se podían cargar encima de los de una empresa real.
- **Ahora:** Se niegan a entrar en una base con cuentas reales.
- **Archivos:** `supabase/seeds/seed_00_local_bootstrap.sql`, `supabase/seeds/seed_2weeks_local.sql`, `supabase/seeds/seed_role_users.sql`, `supabase/seeds/seed_today_local.sql`, `scripts/test-local-db.py`
- **Base de datos:** no cambia
- **La vigila:** `scripts/demo-seeds.test.ts` «%s refuses a database with real people before writing»; `scripts/test-local-db.py` «wrote over a database with real accounts»
- **Al unir:** Se han borrado cinco archivos de datos de ejemplo antiguos de supabase/seeds. Uno nuevo tiene que llevar la misma comprobación al principio, o la prueba falla.
- **Cambios:** `2d8043d6`

### HER-13

- **Fallaba:** Cuatro de las cuentas de ejemplo no podían entrar: el servidor decía que la contraseña no era correcta.
- **Ahora:** Entran todas, y el ensayo de una base nueva lo comprueba con cada una.
- **Archivos:** `supabase/seeds/seed_2weeks_local.sql`, `scripts/test-local-db.py`
- **Base de datos:** no cambia
- **La vigila:** `scripts/test-local-db.py` «Demo accounts that cannot sign in»
- **Al unir:** En una base ya creada se arregla volviendo a crearla con los datos de ejemplo.
- **Cambios:** `b3a80ea9`

### HER-14

- **Fallaba:** La guía para colaborar, el README y el borrador de las condiciones daban datos que ya no son, ofrecían un botón para exportar los datos que no existe, y varios documentos enlazaban a la carpeta de un solo ordenador.
- **Ahora:** Dicen lo que hay, que una copia de los datos se pide y se prepara a mano, y los enlaces llevan a archivos del proyecto.
- **Archivos:** `CONTRIBUTING.md`, `README.md`, `docs/legal/TERMS_OF_SERVICE.md`, `docs/PATTERNS.md`, `docs/architecture/state-management.md`, `docs/architecture/adr-001-hybrid-state-management.md`
- **Base de datos:** no cambia
- **La vigila:** `scripts/docs.test.ts` «no document links to a file that is not here», «does not write the minimum wage by hand»
- **Al unir:** La frase de las condiciones sobre la copia de los datos no tiene prueba.
- **Cambios:** `09aa763c`

### HER-15

- **Fallaba:** El guion de la demo enseñaba paneles que ya no existen, daba un salario mínimo antiguo y presentaba la app como lista para producción.
- **Ahora:** Sigue lo que se ve en pantalla, sin cifras escritas, y dice que la app está en desarrollo y busca un huerto para una prueba piloto.
- **Archivos:** `docs/DEMO_SCRIPT.md`
- **Base de datos:** no cambia
- **La vigila:** `scripts/docs.test.ts` «the demo script: what goes in bold is on screen in English», «does not write the minimum wage by hand»
- **Al unir:** El guion nombra los botones en inglés y en negrita: si uno cambia en la app y aquí no, falla scripts/docs.test.ts.
- **Cambios:** `09aa763c`

### HER-16

- **Fallaba:** El manual mandaba a quien lleva un equipo a la consola del navegador y a la base de datos, tenía un teléfono sin rellenar y el salario mínimo de otro año, y decía que no se podía perder ningún dato.
- **Ahora:** Está escrito desde las pantallas de ahora, llama a los botones por su nombre y dice qué se puede perder: lo que no se ha enviado si se cierra la sesión, se borra la app o se rompe el móvil.
- **Archivos:** `docs/MANUAL_OPERACIONES.md`
- **Base de datos:** no cambia
- **La vigila:** `scripts/docs.test.ts` «the manual: what goes in «» is on screen in Spanish», «has no blank left to fill in», «does not write the minimum wage by hand», «the manual sends nobody to the browser console or to the database»
- **Al unir:** Si un botón cambia de nombre en la app, hay que cambiarlo también en el manual (entre «»): si no, falla scripts/docs.test.ts. Los que van en negrita (Añadir un turno que falta, Corregir cubetas) no se comprueban.
- **Cambios:** `98d4f3ab`, `d29b0d15`
