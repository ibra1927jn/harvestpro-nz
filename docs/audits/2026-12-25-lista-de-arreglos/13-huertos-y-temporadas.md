# Huertos, temporadas, bloques y filas

19 arreglos. Volver a la [lista general](../2026-12-25-lista-de-arreglos.md) o al [índice por archivo](por-archivo.md).

Sin prueba propia, hay que mirarlos a mano al unir: HUE-06.

### HUE-01

- **Fallaba:** Si fallaba una sola lectura, el móvil podía pasarse solo a otro huerto de la empresa y apuntar allí las cubetas.
- **Ahora:** El móvil se queda en el huerto de la persona y lo vuelve a pedir, y al cambiar de huerto no queda en pantalla la cuadrilla del anterior.
- **Archivos:** `src/stores/storeSync.ts`, `src/stores/useHarvestStore.ts`, `src/repositories/store-sync.repository.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/integration/field-no-signal.integration.test.tsx` «never switches to another orchard because one request failed», «does not keep the previous crew when the new one cannot be loaded»
- **Cambios:** `399ad252`

### HUE-02

- **Fallaba:** Al cambiar de huerto, una carga lenta del anterior mezclaba la cuadrilla de uno con las cubetas del otro.
- **Ahora:** Lo que llega tarde del huerto anterior ya no pisa al nuevo.
- **Archivos:** `src/stores/storeSync.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/profileRefresh.test.tsx` «a slow load of the previous orchard does not land on top of the new one»
- **Al unir:** En storeSync.ts la cuadrilla, las cubetas, el cierre del día, las filas y los bins se guardan con setIfCurrent al cargar el huerto. El huerto, los ajustes y los bloques (orchardMapSlice.ts) llevan su propia comprobación de que el huerto sigue siendo el mismo: conservar también esas. Solo una lectura no lo comprueba al llegar la respuesta: la de los bins que pide la conexión en vivo (scheduleBinsRefresh). Con el selector de huerto no se nota, porque la página se recarga. Al cambiar se cierra la conexión en vivo del huerto anterior (`9d7ae053`, [ENT-14](08-entrada-y-sesion.md#ent-14), [HUE-04](13-huertos-y-temporadas.md#hue-04)).
- **Cambios:** `3b8150da`

### HUE-03

- **Fallaba:** Archivar o recuperar un huerto no estaba reservado a administración.
- **Ahora:** Solo administración archiva o recupera un huerto.
- **Archivos:** ninguno de la app
- **Base de datos:** `20261224018000_orchard_archive_admin_only.sql`: Tabla orchards: función guard_orchard_archive() y disparador trg_guard_orchard_archive; solo una cuenta de administración cambia deleted_at.
- **La vigila:** `supabase/tests/security/50_operations.sql` «cannot archive own orchard», «cannot restore an archived orchard»
- **Cambios:** `5ddaf729`

### HUE-04

- **Fallaba:** A quien se quedaba sin huerto se le cargaba el primero de la lista, y sus cubetas se apuntaban a un huerto que no era el suyo.
- **Ahora:** A quien lleva un equipo, al runner, a calidad y a logística la app les dice que no tienen huerto y no carga otro. Quien puede cambiar de huerto (administración, manager, RR. HH. y nómina) sigue entrando en el primero de la lista.
- **Archivos:** `src/config/orchardAccess.ts`, `src/components/common/OrchardDataBootstrap.tsx`, `src/stores/storeSync.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/profileRefresh.test.tsx` «taken out of the orchard: says so and does not load another one»
- **Cambios:** `9d7ae053`

### HUE-05

- **Fallaba:** Cambiar de huerto sin señal borraba lo guardado, y la app volvía vacía y en el huerto de antes.
- **Ahora:** Si el cambio no se puede guardar, no se borra nada y la app lo dice.
- **Archivos:** `src/components/common/OrchardSwitcher.tsx`, `src/context/AuthContext.tsx`, `src/repositories/auth-context.repository.ts`, `src/hooks/useAuthSession.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/profileRefresh.test.tsx` «without signal nothing is erased and the person is told: it used to reload with an empty app»; `src/components/common/OrchardSwitcher.test.tsx` «says that the orchard was not changed when it could not be saved»
- **Al unir:** `49fc1efc` ([ENT-22](08-entrada-y-sesion.md#ent-22), [HUE-07](13-huertos-y-temporadas.md#hue-07)) guarda después el huerto nuevo también en la copia del perfil; `78b3bb02` ([HUE-06](13-huertos-y-temporadas.md#hue-06)) y `9b1004a8` ([TXT-16](14-textos-e-idiomas.md#txt-16)) cambian el aspecto de OrchardSwitcher.tsx.
- **Cambios:** `09b2411e`

### HUE-06

- **Fallaba:** En un móvil, la lista para cambiar de huerto salía cortada por la izquierda.
- **Ahora:** Se ve entera.
- **Archivos:** `src/components/common/OrchardSwitcher.tsx`
- **Base de datos:** no cambia
- **La vigila:** sin prueba propia. Ninguna prueba abre esa lista en la pantalla de un móvil; la de navegador (office.spec.ts) solo la usa en el ordenador.
- **Cambios:** `78b3bb02`

### HUE-07

- **Fallaba:** Si la señal se iba justo después de cambiar de huerto, la app volvía a abrir en el anterior.
- **Ahora:** Abre en el huerto recién elegido.
- **Archivos:** `src/repositories/auth-context.repository.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/context/auth/profileRefresh.test.tsx` «the signal goes just after changing: the app opens in the new orchard, not back in the old one»
- **Cambios:** `49fc1efc`

### HUE-08

- **Fallaba:** Si no se podía mover a gente del equipo a otra fila, la ventana no decía nada.
- **Ahora:** Sale un aviso y la ventana sigue abierta para intentarlo otra vez.
- **Archivos:** `src/components/modals/RowAssignmentModal.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/modals/RowAssignmentModal.toast.test.tsx` «a move that was refused is said on screen and the window stays open»
- **Cambios:** `1045716f`

### HUE-09

- **Fallaba:** El historial de filas decía que no había filas, o que sin señal no estaba disponible aunque la hubiera, y no dejaba reintentar.
- **Ahora:** Dice que no se ha podido cargar, deja reintentar y avisa cuando lo que se ve es la copia guardada.
- **Archivos:** `src/components/common/row-history/RowHistory.tsx`, `src/hooks/useRowHistory.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/row-history/RowHistory.test.tsx` «failed: says so (with signal too) and Retry reads it», «orchard not known yet: does not say no row was worked», «answered with the copy the phone keeps: said, with a retry»
- **Cambios:** `82dcf485`, `18709880`

### HUE-10

- **Fallaba:** Si la semana no se podía leer, el historial enseñaba las filas de hoy como si fueran las de toda la semana.
- **Ahora:** Nunca mezcla hoy con la semana: dice que no la ha podido cargar.
- **Archivos:** `src/components/common/row-history/RowHistory.tsx`, `src/hooks/useRowHistory.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/row-history/RowHistory.test.tsx` «this week not read: the rows of today are not shown as the ones of the week»
- **Cambios:** `82dcf485`

### HUE-11

- **Fallaba:** Con los ajustes del huerto sin leer, guardar podía poner los valores de reserva encima de los de verdad.
- **Ahora:** No deja guardar hasta que se han leído.
- **Archivos:** `src/components/views/manager/SettingsView.tsx`, `src/hooks/useSettings.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useSettings.save.test.ts` «con los ajustes sin leer no guarda: escribiría los valores por defecto encima de los reales»; `src/components/views/manager/SettingsView.test.tsx` «settings that could not be read say so»
- **Al unir:** Necesita dataStatus del store de la app (`8e4c4602`, [PAN-11](12-panel-mapa-e-informes.md#pan-11), [PAN-20](12-panel-mapa-e-informes.md#pan-20), [PAN-21](12-panel-mapa-e-informes.md#pan-21)).
- **Cambios:** `7f9cc4e1`

### HUE-12

- **Fallaba:** Si no se podía leer la estructura del huerto, decía «No guardado» y ofrecía una temporada vacía para rellenar.
- **Ahora:** Dice que no se ha podido leer y deja reintentar, sin ofrecer empezar de cero.
- **Archivos:** `src/components/views/orchard-structure/OrchardStructureView.tsx`, `src/components/views/orchard-structure/useOrchardStructure.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/orchard-structure/OrchardStructureView.test.tsx` «structure not read: says so with retry, not «Not saved» nor an empty orchard to fill in»
- **Cambios:** `93a0396b`

### HUE-13

- **Fallaba:** Guardar una fila o una temporada devolvía a su valor anterior lo que otra persona acababa de corregir, también la variedad que decide el precio.
- **Ahora:** Solo se envía lo que se ha cambiado.
- **Archivos:** `src/components/views/orchard-structure/OrchardStructureView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/orchard-structure/OrchardStructureView.test.tsx` «a row sends only what changed: the variety a colleague corrected stays», «a season sends only what changed, and closing it does not send the end date of an old screen»
- **Cambios:** `94e25ac7`

### HUE-14

- **Fallaba:** Al corregir la variedad de una fila, las cubetas ya recogidas allí se quedaban con la variedad y el precio de antes, y la pantalla no lo decía.
- **Ahora:** Dice cuántas cubetas se quedan con la variedad y el precio de antes.
- **Archivos:** `src/components/views/orchard-structure/OrchardStructureView.tsx`, `src/repositories/orchard-structure.repository.ts`, `src/types/database.types.ts`
- **Base de datos:** `20261224121000_count_buckets_already_picked.sql`: Función nueva buckets_keeping_variety: cuenta las cubetas de la temporada recogidas en unas filas con otra variedad que la de ahora.
- **La vigila:** `src/components/views/orchard-structure/OrchardStructureView.test.tsx` «one row: says how many keep it, next to the row», «a range of rows: together with how many rows changed», «nothing picked there: nothing to say; not counted: says it without a number»; `supabase/tests/security/99_buckets_already_picked.sql` «one row: what was picked there this season with another variety», «several rows, the same variety written in two ways counts once»
- **Al unir:** Misma migración que el aviso al cambiar el precio de hoy.
- **Cambios:** `3b926d73`

### HUE-15

- **Fallaba:** La primera mañana de la temporada, las cubetas se apuntaban en la última fila del año anterior.
- **Ahora:** Al abrir una temporada se retiran las filas asignadas antes de que empiece, y las de hoy se quedan.
- **Archivos:** ninguno de la app
- **Base de datos:** `20261224083000_new_season_retires_old_rows.sql`: harvest_seasons_after_status(): al activar una temporada pasa a moved las row_assignments asignadas antes de que empiece y pone a 0 pickers.current_row de su gente.
- **La vigila:** `supabase/tests/security/99_season_of_the_scan.sql` «a row assigned before the new season is retired», «and nobody stays on it», «a row assigned today stays», «opening a future season during the day does not wipe today''s rows»
- **Al unir:** Es la versión que queda de harvest_seasons_after_status(): si la otra versión la cambia, juntar las dos reglas.
- **Cambios:** `341bcc94`

### HUE-16

- **Fallaba:** Con la red lenta, al cambiar de huerto podían aparecer los bloques y objetivos del huerto anterior.
- **Ahora:** La respuesta tardía del huerto anterior se descarta.
- **Archivos:** `src/stores/slices/orchardMapSlice.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/stores/slices/orchardMapSlice.lateAnswer.test.ts` «blocks of the previous orchard that arrive late are thrown away»
- **Cambios:** `0944aa8f`

### HUE-17

- **Fallaba:** Al cambiar a alguien de equipo seguía en la fila del equipo anterior, y sus cubetas nuevas se apuntaban allí.
- **Ahora:** Sale de la fila activa anterior y queda sin fila hasta que el equipo nuevo le dé una; lo ya apuntado no cambia.
- **Archivos:** ninguno de la app
- **Base de datos:** `20261224101000_team_change_leaves_old_row.sql`: Tabla pickers: función leave_old_team_row() y disparador trg_leave_old_team_row; al cambiar team_leader_id saca a la persona de las row_assignments activas de otros equipos y pone current_row a 0.
- **La vigila:** `supabase/tests/security/99_people_move_and_unlink.sql` «the person leaves the active row of the old team; the rest stay», «finished rows keep who worked there», «the person has no row until the new team gives one», «buckets and shifts already recorded stay»
- **Cambios:** `436a0ed5`

### HUE-18

- **Fallaba:** En el ordenador no había manera de cambiar de huerto.
- **Ahora:** El selector de huerto está también en el ordenador para manager, RR. HH., nómina y administración.
- **Archivos:** `src/components/common/DesktopLayout.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/DesktopLayout.test.tsx` «%s with two orchards sees which one is open and can change it»; `e2e/mobile/office.spec.ts` «the manager changes orchard on the computer: it shows who is in today in the new one, and it can go back»
- **Al unir:** En el móvil el selector va en la barra de arriba (Header.tsx); la página de administración no tiene esa barra y en un móvil sigue sin selector.
- **Cambios:** `b3a80ea9`

### HUE-19

- **Fallaba:** Una fila sin variedad salía como «Desconocida» o «Unknown» y contaba como una variedad más en el mapa, en los precios de Ajustes, en el detalle de la paga y en el historial de cada persona.
- **Ahora:** En el mapa y en el detalle de la paga sale como «Sin variedad», en el idioma de la app. En los precios de Ajustes ya no sale, y en el historial de cada persona sale la variedad del plan del día o un guion. «Estructura del huerto» y los archivos de la nómina siguen diciendo «Unknown» si es lo que guarda la base.
- **Archivos:** `src/i18n/varietyLabel.ts`, `src/stores/slices/orchardMapSlice.ts`, `src/hooks/useOrchardMap.ts`, `src/hooks/useSettings.ts`, `src/components/views/manager/OrchardMapView.tsx`, `src/components/views/manager/orchard-map/BlockCard.tsx`, `src/components/views/payroll/PayWeekDetail.tsx`, `src/services/picker-history.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/i18n/ownWords.test.tsx` «rows without a variety on the map, in %s», «the filter of those rows still works», «is not one of the varieties of the orchard», «in the pay detail»; `src/services/__tests__/picker-history.prices.test.ts` «a row without a variety is not a variety called «Unknown»»
- **Al unir:** varietyLabel.ts es nuevo: para saber si una fila tiene variedad se usa isKnownVariety, no una comparación con «Unknown» o «Desconocida». Queda una comparación a mano en useTodayPieceRate.ts, que busca la variedad de la fila para el precio de hoy: si cambian esas palabras, hay que cambiarla también ahí. En la base el valor no cambia. También lo usan RowCard.tsx, RowGrid.tsx y managerSetupLogic.ts.
- **Cambios:** `f3402f07`
