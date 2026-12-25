# Calidad

14 arreglos. Volver a la [lista general](../2026-12-25-lista-de-arreglos.md) o al [índice por archivo](por-archivo.md).

### CAL-01

- **Fallaba:** Una cubeta enviada suelta con una calidad que no existe se contaba como buena y se pagaba.
- **Ahora:** Se rechaza y dice por qué.
- **Archivos:** `supabase/functions/_shared/security.ts`
- **Base de datos:** no cambia
- **La vigila:** `supabase/functions/tests/record_bucket_test.ts` «single scan: badge resolved; unknown badge and other orchard → 400»
- **Al unir:** Ninguna pantalla envía hoy cubetas sueltas: solo lo que quedara en la cola de una versión antigua (bucket-ledger.service.ts). En los lotes ya se rechazaba.
- **Cambios:** `72686ca7`

### CAL-02

- **Fallaba:** Cuando no se podían leer las inspecciones, la app decía que no había ninguna, ponía las tendencias a cero y la campana decía que todo estaba listo.
- **Ahora:** Dice que no se han podido leer, deja volver a intentarlo y mantiene lo último leído con un aviso.
- **Archivos:** `src/services/qc.service.ts`, `src/hooks/useQC.ts`, `src/hooks/useQcAlerts.ts`, `src/pages/QualityControl.tsx`, `src/components/views/qc/InspectTab.tsx`, `src/components/views/qc/TrendsTab.tsx`, `src/components/views/team-leader/TeamQualityTodayCard.tsx`, `src/components/common/NotificationPanel.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/pages/QualityControl.loadFailed.test.tsx` «%s: could not load, with retry», «inspect: people not read is not "no pickers"»; `src/hooks/useQcAlerts.loadFailed.test.tsx` «not read: could not load, and trying again reads it», «quality alerts not read: says so too»; `src/services/qc.service.test.ts` «si no se puede leer lo dice: [] sería «hoy no hay inspecciones»»
- **Al unir:** qc.service.ts ya no devuelve una lista vacía cuando falla, lanza el error: quien lo llame tiene que tratarlo. Usa src/components/common/LoadState.tsx (`849038ff`, [CHA-04](11-chat-y-avisos.md#cha-04), [CHA-05](11-chat-y-avisos.md#cha-05), [CHA-16](11-chat-y-avisos.md#cha-16)) y src/hooks/useOrchardLoad.ts (`5a9e5ee0`, [PAN-16](12-panel-mapa-e-informes.md#pan-16)).
- **Cambios:** `6d16d732`

### CAL-03

- **Fallaba:** Una inspección hecha sin señal contaba en el día en que llegaba al servidor, no en el que se hizo.
- **Ahora:** Cuenta en el día y a la hora en que se hizo, también en el historial de la persona y en los avisos. Queda la tarjeta de calidad de hoy en el inicio del team leader: la cuenta en su día, pero enseña la hora en que llegó.
- **Archivos:** `src/hooks/useQC.ts`, `src/services/qc.service.ts`, `src/services/qcAlerts.ts`, `src/repositories/qc.repository.ts`, `src/repositories/picker-history.repository.ts`, `src/services/sync-queue/dispatchItem.ts`, `src/services/sync-processors/qc-inspection.processor.ts`, `src/services/sync.schemas.ts`
- **Base de datos:** `20261224081000_qc_inspected_at.sql`: Tabla qc_inspections: columna nueva inspected_at, obligatoria (cuándo se hizo, con la hora del móvil; las filas viejas toman created_at y, si no se manda, la hora actual). Índices idx_qc_inspections_orchard_inspected e idx_qc_inspections_picker_inspected. Función qc_inspection_time() y disparador trg_qc_inspection_time: una hora futura se cambia por la del servidor.
- **La vigila:** `src/services/__tests__/qc-inspection-time.test.ts` «goes from the phone to the queue and, the next day, to the server», «is what the day, the history and the person page ask for», «is the time of the alert, not when it arrived»; `supabase/tests/security/99_qc_inspected_at.sql` «an inspection sent the next day keeps the time it was made», «a phone with a clock ahead does not write in the future»
- **Al unir:** La migración tiene que estar puesta antes que la app nueva, porque la app lee y escribe inspected_at. También enseñan o describen esa hora HistoryTab.tsx, useQcAlerts.ts, notification.service.ts, zod.schemas.ts, sync-processors/types.ts y database.types.ts.
- **Cambios:** `33cc6303`

### CAL-04

- **Fallaba:** Si el móvil no tenía sitio para guardar una inspección, la pantalla se quedaba guardando y no se podía seguir.
- **Ahora:** La inspección que no cabe en el móvil se envía al momento, y si tampoco se puede enviar, lo dice y deja volver a intentarlo.
- **Archivos:** `src/hooks/useQC.ts`, `src/services/qc.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useQC.test.ts` «if the phone cannot even queue it, it says so and lets the inspector try again»; `src/hooks/useQC.sending.test.ts` «the phone cannot store anything: it is sent at once, and only said to be saved if the server has it»
- **Al unir:** `0a5478f1` guarda después la inspección y su foto en el móvil antes de enviarlas: quedarse con la última versión de useQC.ts y qc.service.ts.
- **Cambios:** `04ad93fa`, `0a5478f1`

### CAL-05

- **Fallaba:** Con mala señal, si Android cerraba la app mientras se enviaba una inspección, se perdían la nota, lo escrito y la foto.
- **Ahora:** La inspección y su foto quedan guardadas en el móvil antes de salir, y se envían solas al volver a abrir la app.
- **Archivos:** `src/hooks/useQC.ts`, `src/services/qc.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useQC.sending.test.ts` «the server never answers: the inspection is on the phone too»; `src/hooks/useQC.photo-offline.test.ts` «online too: the photo is on the phone before any request, named after the inspection (the queue uploads it)»; `src/services/qc.service.test.ts` «se guarda en el móvil antes de enviarla y se devuelve al momento, sin esperar al servidor»
- **Al unir:** Va con `47694dda` ([CHA-09](11-chat-y-avisos.md#cha-09), [CHA-11](11-chat-y-avisos.md#cha-11), [CHA-13](11-chat-y-avisos.md#cha-13)…) (envíos): ahora toda inspección con foto pasa por la cola, y sin el envío aparte de las fotos una lenta retendría los fichajes. Las pruebas antiguas esperaban enviar primero y guardar solo si fallaba: valen las nuevas.
- **Cambios:** `0a5478f1`

### CAL-06

- **Fallaba:** Mientras subía la foto de una inspección los botones de nota quedaban apagados, y con mala señal no se podía seguir con la siguiente persona durante minutos.
- **Ahora:** La nota se da por guardada en cuanto está en el móvil, y se puede seguir inspeccionando mientras la foto sube.
- **Archivos:** `src/hooks/useQC.ts`, `src/services/qc.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useQC.sending.test.ts` «the photo never finishes uploading: photo and inspection are on the phone, and the next one can be graded», «a photo that does not finish does not hold back the next inspection; when it arrives nothing stays on the phone»
- **Al unir:** useQC.ts y qc.service.ts van juntos: la inspección se da por buena al guardarla en el móvil, sin esperar al servidor.
- **Cambios:** `0a5478f1`

### CAL-07

- **Fallaba:** Si una inspección no se guardaba, el aviso salía arriba del todo de una página larga, fuera de la vista.
- **Ahora:** Sale junto a los botones de nota y se trae a la pantalla, y lo guardado también se dice ahí.
- **Archivos:** `src/components/views/qc/InspectTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/qc/InspectTab.test.tsx` ««not saved» shows next to the grade buttons the inspector has just touched, and comes into view»; `src/components/views/qc/InspectTab.next-person.test.tsx` «what was saved is said next to the grades, and stays until the next grade»
- **Cambios:** `c0909e05`, `04ad93fa`

### CAL-08

- **Fallaba:** La foto y las notas de una persona podían acabar en la inspección de la siguiente.
- **Ahora:** Al elegir a otra persona se vacían, una foto que aún se está leyendo no pasa a nadie más, y la nota espera a la foto.
- **Archivos:** `src/components/views/qc/InspectTab.tsx`, `src/hooks/usePhotoCapture.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/qc/InspectTab.next-person.test.tsx` «are not carried over to another person's inspection», «a photo still being read when the person changes does not land on the next one», «a grade waits for the photo that is being read, so it is not saved without it»; `src/components/views/qc/InspectTab.photo.test.tsx` «does not land on the next person», «the grade waits for it: it was saved without the photo»
- **Al unir:** InspectTab.tsx, useQC.ts y usePhotoCapture.ts tienen varios arreglos seguidos: conviene llevar los tres enteros.
- **Cambios:** `04ad93fa`, `d8ee331c`, `e9b06a61`

### CAL-09

- **Fallaba:** El segundo toque de un doble toque guardaba otra nota, y en modo turbo se la ponía a la persona siguiente.
- **Ahora:** Después de guardar, los botones de nota descansan un segundo y medio, y la persona ya inspeccionada deja de estar elegida.
- **Archivos:** `src/components/views/qc/InspectTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/qc/InspectTab.next-person.test.tsx` «%i ms later saves nothing: the person is done», «in turbo it does not grade the next person either, until their name has been on screen for a while»
- **Cambios:** `04ad93fa`

### CAL-10

- **Fallaba:** Con la red lenta, al llegar la respuesta la pantalla borraba la foto y las notas de la persona elegida mientras tanto, o saltaba a otra.
- **Ahora:** Lo que hay en pantalla de la persona nueva se queda como está.
- **Archivos:** `src/components/views/qc/InspectTab.tsx`, `src/hooks/useQC.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/qc/InspectTab.next-person.test.tsx` «slow network: whoever was chosen while the grade was being saved stays, with their photo (turbo %s)»; `src/hooks/useQC.test.ts` «slow network: the notes already typed for the next person survive the save of the previous one»
- **Cambios:** `c940b717`

### CAL-11

- **Fallaba:** El aviso de que una inspección se había guardado sin su foto salía arriba del todo de la página, fuera de la vista.
- **Ahora:** Sale debajo de los botones de nota y se trae a la pantalla.
- **Archivos:** `src/components/views/qc/InspectTab.tsx`, `src/pages/QualityControl.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/qc/InspectTab.test.tsx` ««the photo could not be kept» shows there too, not at the top of the tab»
- **Al unir:** El aviso pasa de src/pages/QualityControl.tsx a InspectTab.tsx: los dos archivos juntos, o no saldría en ningún sitio.
- **Cambios:** `39efff4f`

### CAL-12

- **Fallaba:** Una foto de calidad que no cargaba por mala señal no volvía a intentarlo.
- **Ahora:** Se pide otra vez cuando vuelve la señal.
- **Archivos:** `src/hooks/useQcPhotoUrl.ts`, `src/hooks/useSignedUrl.ts`, `src/components/views/qc/HistoryTab.tsx`, `src/services/photoCache.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useQcPhotoUrl.test.ts` «a photo that was cut is asked for again when the signal is back»
- **Al unir:** useQcPhotoUrl devuelve ahora { url, onError } en vez de un texto: lo que la use en la otra versión hay que adaptarlo. La versión que vale es la de `9f3b7c15`, que además guarda la foto en el móvil (photoCache.ts).
- **Cambios:** `1a5eb553`, `9f3b7c15`

### CAL-13

- **Fallaba:** Cuando una foto no se podía leer no salía ningún aviso y la inspección se guardaba sin ella.
- **Ahora:** Dice que la foto no se ha podido leer, hasta que se hace otra buena.
- **Archivos:** `src/hooks/usePhotoCapture.ts`, `src/components/views/qc/InspectTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/qc/InspectTab.photo.test.tsx` «says when it could not be read, until a good one is taken»
- **Cambios:** `e9b06a61`

### CAL-14

- **Fallaba:** En «Historial», dentro de «Control de calidad», ponía cuántas inspecciones recientes había y debajo no salía ninguna.
- **Ahora:** Salen todas y, si son muchas, la lista se desplaza.
- **Archivos:** `src/components/ui/VirtualList.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/ui/VirtualList.test.tsx` «has a height of its own, the one its rows need», «has a height too when its rows arrive later»
- **Al unir:** VirtualList solo lo usa esta lista: ahora pone su propio alto, hasta el tope que le da la página.
- **Cambios:** `694c5758`
