# Nómina, precios y exportaciones

57 arreglos. Volver a la [lista general](../2026-12-25-lista-de-arreglos.md) o al [índice por archivo](por-archivo.md).

Sin prueba propia, hay que mirarlos a mano al unir: NOM-15.

### NOM-01

- **Fallaba:** En el informe semanal y en el registro de auditoría, una coma movía las columnas del archivo, y Excel podía tomar un nombre por una fórmula.
- **Ahora:** Cada dato se queda en su casilla, como texto.
- **Archivos:** `src/utils/escape.ts`, `src/utils/weeklyReportExport.ts`, `src/components/AuditLogViewer.tsx`, `src/services/analytics.service.ts`, `src/services/export.service.ts`, `src/services/export-payroll-formats.service.ts`, `src/services/mpi-export.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/utils/weeklyReportExport.test.ts` «keeps columns aligned and defuses formulas in names»; `src/services/__tests__/mpi-export.service.test.ts` «exportAsCSV keeps quotes and commas inside the cell and defuses formulas»; `src/utils/escape.test.ts` «quotes commas, quotes and line breaks so the row keeps its columns»
- **Al unir:** Todas las exportaciones usan escapeCsvCell, de escape.ts (ayudante nuevo). Los archivos de nómina ya lo hacían en main y ahora comparten ese ayudante. También se corrigió la exportación para el MPI, que hoy no sale en ninguna pantalla (decisión 14 del registro de la revisión).
- **Cambios:** `1b2b50c1`

### NOM-02

- **Fallaba:** Al abrir en Excel los archivos exportados, los nombres con tildes, como Māhina o Núñez, salían estropeados.
- **Ahora:** Salen bien escritos, y los archivos para Xero y PaySauce no cambian.
- **Archivos:** `src/utils/escape.ts`, `src/services/export.service.ts`, `src/services/analytics.service.ts`, `src/utils/weeklyReportExport.ts`, `src/components/AuditLogViewer.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/services/__tests__/csv-encoding.test.ts` «the payroll CSV for Excel starts with the UTF-8 mark, once», «the %s file does not», «the weekly report and the daily report»; `src/components/AuditLogViewer.test.tsx` «the file has every change of the filters, not only the ones on screen»
- **Al unir:** CSV_BOM es una constante nueva de escape.ts: se pone al crear el archivo, y nunca en los de Xero y PaySauce. El guardado del archivo pasó después a saveFile (`1c39a270`, [NOM-38](03-nomina-y-precios.md#nom-38)).
- **Cambios:** `9bf0228a`

### NOM-03

- **Fallaba:** Terminar el contrato de una persona a mitad de semana bajaba al mínimo la paga de los días que ya había trabajado esa semana.
- **Ahora:** Cada día se paga con la tarifa del contrato que lo cubría, y un contrato terminado deja de contar al día siguiente, aunque tuviera escrita una fecha de fin más tarde.
- **Archivos:** `src/services/harvestMetrics/pay.ts`, `supabase/functions/_shared/pay-rules.ts`, `supabase/functions/_shared/payroll-calc.ts`, `supabase/functions/_shared/min-wage.ts`, `src/repositories/contract.repository.ts`, `src/services/hhrr.service.ts`
- **Base de datos:** `20261224091000_keep_past_pay_rates.sql`: Hace falta: el cálculo del servidor lee contracts.hourly_rate_history (min-wage.ts) y harvest_settings.min_wage_history (payroll-calc.ts), y sin ellas la nómina da error. Las crea `b0bf1ecd` ([NOM-06](03-nomina-y-precios.md#nom-06), [NOM-07](03-nomina-y-precios.md#nom-07), [NOM-10](03-nomina-y-precios.md#nom-10)…).
- **La vigila:** `src/test/payroll-reference/edge-payroll.regressions.test.ts` «terminado el viernes con fecha de fin: la semana trabajada sigue a 30 $/h (antes 958)», «de temporada con fin pactado más tarde: no paga después del día en que se terminó», «terminado antes de este cambio, sin fecha de fin: vale hasta el día NZ de updated_at»; `src/repositories/contract.repository.test.ts` «an open contract ends today (NZ date)»; `src/services/__tests__/hhrr.service.test.ts` «terminating goes through terminate (sets the end date); the rest updates as before»
- **Al unir:** pay.ts y pay-rules.ts son el mismo fichero copiado y tienen que seguir idénticos (lo comprueba pay-parity.test.ts). terminate, en contract.repository.ts, recibió después la versión del contrato que se veía en pantalla (`190f623b`, [PER-24](02-personas-y-contratos.md#per-24), [PER-25](02-personas-y-contratos.md#per-25), [PER-44](02-personas-y-contratos.md#per-44)…, `86497b85`, [PER-44](02-personas-y-contratos.md#per-44), [PER-45](02-personas-y-contratos.md#per-45)). Los contratos se leen ahora en min-wage.ts (`daa49c09`), que usan payroll-calc.ts y check-compliance: no dejar dos copias de esa lectura. El mínimo de la empresa (harvest_settings) lo lee cada una de las dos y se lo pasa a min-wage.ts.
- **Cambios:** `d35004b4`, `978a0f53`, `daa49c09`

### NOM-04

- **Fallaba:** La tarifa de un contrato que empezaba o acababa a mitad de semana se aplicaba a todos los días, y se pagaban de más los días sin contrato.
- **Ahora:** La tarifa vale solo los días que cubre el contrato, y los demás se pagan con el mínimo de la empresa.
- **Archivos:** `src/services/harvestMetrics/pay.ts`, `supabase/functions/_shared/pay-rules.ts`, `supabase/functions/_shared/payroll-calc.ts`, `supabase/functions/_shared/min-wage.ts`
- **Base de datos:** `20261224091000_keep_past_pay_rates.sql`: Hace falta: el cálculo del servidor lee contracts.hourly_rate_history (min-wage.ts) y harvest_settings.min_wage_history (payroll-calc.ts), y sin ellas la nómina da error. Las crea `b0bf1ecd` ([NOM-06](03-nomina-y-precios.md#nom-06), [NOM-07](03-nomina-y-precios.md#nom-07), [NOM-10](03-nomina-y-precios.md#nom-10)…).
- **La vigila:** `src/test/payroll-reference/edge-payroll.regressions.test.ts` «empieza el jueves: lun–mié al mínimo (1054.80, antes 1200)», «acabó el lunes: mar–vie al mínimo (1006.40, antes 1200)»
- **Al unir:** La regla es contractRateOn, igual en pay.ts y pay-rules.ts. La nómina y la revisión de cumplimiento la aplican a través de min-wage.ts (`daa49c09`).
- **Cambios:** `d35004b4`, `daa49c09`

### NOM-05

- **Fallaba:** En un día con dos turnos, el descanso del segundo se descontaba con la duración del primero, casi siempre 30 minutos, aunque hubiera sido de 60 o de 10.
- **Ahora:** Se descuenta la duración apuntada en el turno que tiene el descanso, y 30 minutos solo si no hay ninguna apuntada.
- **Archivos:** `src/services/harvestMetrics/pay.ts`, `supabase/functions/_shared/pay-rules.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/harvestMetrics/pay.behaviour.test.ts` «break length is the one recorded on the shift that has the break, not the first shift's default»
- **Al unir:** La misma regla está en los dos ficheros, que deben seguir idénticos.
- **Cambios:** `3183488f`

### NOM-06

- **Fallaba:** Subir el mínimo por hora de la empresa el 1 de abril subía también los días de marzo de la semana sin cerrar.
- **Ahora:** Los días de marzo conservan el mínimo que tenían, y si se sube unos días tarde cuenta desde el 1 de abril.
- **Archivos:** `src/services/harvestMetrics/pay.ts`, `supabase/functions/_shared/pay-rules.ts`, `supabase/functions/_shared/payroll-calc.ts`, `supabase/functions/_shared/min-wage.ts`, `supabase/functions/check-compliance/index.ts`, `src/repositories/piece-rates.repository.ts`, `src/services/payroll.service.ts`, `src/services/hhrr.service.ts`, `src/services/harvestMetrics/perPicker.ts`, `src/stores/storeSyncLogic.ts`
- **Base de datos:** `20261224091000_keep_past_pay_rates.sql`: harvest_settings: columna nueva min_wage_history con los mínimos anteriores y hasta qué día valió cada uno. La escribe el trigger trg_min_wage_history (función keep_past_min_wage, que usa with_past_rate) al cambiar min_wage_rate; `20261224092000_past_rates_repair.sql`: with_past_rate ya no guarda las tarifas de más de 200, que eran erratas; keep_past_min_wage deja corregir ese historial a mano solo sin sesión; política nueva «Only admins delete settings» en harvest_settings: solo administración borra los ajustes de un huerto.
- **La vigila:** `src/test/payroll-reference/edge-payroll.regressions.test.ts` «subido a 24.50 el 1 de abril: marzo sigue a 23.95 (antes 196 también el martes 30)», «subido tarde, el 2 de abril: el jueves 1 también cobra el nuevo», «bajado el 1 de abril: lo trabajado hasta ese día conserva el que había»; `src/services/harvestMetrics/pay.min-wage-dates.test.ts` «the company minimum is the highest of the orchards on that day, and changes with the wage year»; `src/services/analytics-trends.service.test.ts` «un mínimo subido el 1 de abril no sube los días de marzo»; `supabase/tests/security/99_past_pay_rates.sql` «raising the minimum wage keeps the one there was, until today», «the past cannot be written by hand»
- **Al unir:** La migración `20261224090000` ([NOM-41](03-nomina-y-precios.md#nom-41), [NOM-45](03-nomina-y-precios.md#nom-45)) va antes que estas dos, y las tres antes que las funciones de nómina (calculate-payroll, close-pay-week, check-compliance) y que la app: todas leen min_wage_history. companyMinWage, lo que devuelve loadForPay, pasó de número a función de la fecha. También leen ese historial DashboardView, WageShieldPanel, useCostAnalytics, useWeeklyReport y analytics-trends.service.
- **Cambios:** `b0bf1ecd`, `967b95a1`, `daa49c09`

### NOM-07

- **Fallaba:** Bajar la tarifa de un contrato a mitad de semana bajaba también la paga de los días ya trabajados.
- **Ahora:** La tarifa más baja cuenta desde el día siguiente y la pantalla lo dice al guardar, salvo en un borrador o en un contrato dado de alta ese mismo día, donde sustituye a la anterior también en lo ya trabajado. Una subida vale para toda la semana sin cerrar.
- **Archivos:** `src/services/harvestMetrics/pay.ts`, `supabase/functions/_shared/pay-rules.ts`, `supabase/functions/_shared/min-wage.ts`, `src/components/views/hhrr/ContractsTab.tsx`, `src/repositories/contract.repository.ts`, `src/repositories/pay-rates.repository.ts`, `src/repositories/payroll.repository.ts`, `src/repositories/picker-history.repository.ts`
- **Base de datos:** `20261224091000_keep_past_pay_rates.sql`: contracts: columna nueva hourly_rate_history con las tarifas anteriores y hasta qué día valió cada una. La escribe el trigger trg_contract_rate_history (función keep_past_contract_rate) al cambiar hourly_rate; un borrador o un contrato creado ese mismo día no dejan rastro; `20261224092000_past_rates_repair.sql`: keep_past_contract_rate deja corregir ese historial a mano solo sin sesión y lo conserva en una fila restaurada; with_past_rate no guarda las tarifas de más de 200.
- **La vigila:** `src/test/payroll-reference/edge-payroll.regressions.test.ts` «tarifa bajada de 30 a 26 el miércoles: lo trabajado hasta ese día sigue a 30 (antes toda la semana a 26)», «tarifa subida el miércoles: vale toda la semana, puede ser la corrección de una escrita de menos»; `src/services/harvestMetrics/pay.min-wage-dates.test.ts` «a lower contract rate starts the day after; each day keeps its own»; `src/components/views/hhrr/ContractsTab.rate.test.tsx` «a lower rate says that the days already worked keep theirs»; `supabase/tests/security/99_past_pay_rates.sql` «lowering it another day keeps the signed one until today», «correcting an impossible rate from before the cap leaves no trace»
- **Al unir:** Las dos migraciones antes que las funciones de nómina y que la app: todas leen hourly_rate_history. La regla es rateInForce, igual en pay.ts y pay-rules.ts. El aviso al guardar sale desde `87926e7f` de lo que quedó guardado. Al guardar un contrato se pide de vuelta hourly_rate_history (contract.repository.ts): sin la migración, guardar falla.
- **Cambios:** `b0bf1ecd`, `967b95a1`, `87926e7f`, `daa49c09`

### NOM-08

- **Fallaba:** Si no se podían leer los contratos, o había más de mil, la nómina pagaba el mínimo a quien tenía una tarifa mejor y no avisaba.
- **Ahora:** Se leen todos los contratos y, si la lectura falla, la nómina no sale y se puede volver a intentar.
- **Archivos:** `supabase/functions/_shared/min-wage.ts`, `supabase/functions/_shared/payroll-calc.ts`
- **Base de datos:** `20261224091000_keep_past_pay_rates.sql`: Hace falta: el cálculo del servidor lee contracts.hourly_rate_history (min-wage.ts) y harvest_settings.min_wage_history (payroll-calc.ts), y sin ellas la nómina da error. Las crea `b0bf1ecd` ([NOM-06](03-nomina-y-precios.md#nom-06), [NOM-07](03-nomina-y-precios.md#nom-07), [NOM-10](03-nomina-y-precios.md#nom-10)…).
- **La vigila:** `src/test/payroll-reference/edge-payroll.regressions.test.ts` «si no se pueden leer los contratos, falla: no paga a todos el mínimo sin avisar», «más de 1000 contratos (PostgREST corta en 1000): cuenta el que está en la segunda página»; `supabase/functions/_shared/min-wage.test.ts` «fails when the contracts cannot be read, instead of paying the minimum in silence»
- **Al unir:** La lectura está ahora en min-wage.ts, un archivo nuevo de `daa49c09` que usan también el cierre de la semana y la revisión de cumplimiento.
- **Cambios:** `d35004b4`, `daa49c09`

### NOM-09

- **Fallaba:** El archivo para el programa de nómina llevaba un código interno en vez del código de empleado de quien ya no estaba en activo, y ese programa no reconocía a la persona.
- **Ahora:** El código se busca también entre la gente archivada o inactiva, si de verdad falta se dice de quién, y si los códigos no se han podido leer no se exporta hasta tenerlos.
- **Archivos:** `src/components/views/payroll/ExportTab.tsx`, `src/repositories/payroll.repository.ts`, `src/services/export.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/payroll/ExportTab.test.tsx` «busca el código de quien ya no está activo (archivado antes de exportar)», «si el código no existe, avisa con el nombre y no pone el id interno», «si los códigos no se pueden leer lo dice y no exporta hasta tenerlos»; `src/services/__tests__/export.service.test.ts` «usa el código de empleado; si no lo hay lo dice, y nunca pone el id interno»; `src/repositories/payroll.repository.test.ts` «id → código de empleado, sin filtrar por estado; sin ids no pregunta»
- **Cambios:** `a3a6ee25`, `88e777bd`

### NOM-10

- **Fallaba:** Cuando el servidor de nómina no respondía, la paga de la semana que se veía en RR. HH. no era la de nómina, porque el total no contaba las tarifas de los contratos y la lista las aplicaba a todos los días.
- **Ahora:** Sale igual que en nómina, con la tarifa del contrato y el mínimo de la empresa que valían cada día.
- **Archivos:** `src/services/hhrr.service.ts`, `src/repositories/pay-rates.repository.ts`, `src/repositories/piece-rates.repository.ts`
- **Base de datos:** `20261224091000_keep_past_pay_rates.sql`: Hace falta: columnas contracts.hourly_rate_history y harvest_settings.min_wage_history, con las tarifas anteriores y hasta qué día valieron. Este cálculo lee las dos: sin ellas, cuando el servidor de nómina no responde, la paga de la semana no sale. Las crea `b0bf1ecd`.
- **La vigila:** `src/services/__tests__/hhrr.e2e.test.ts` «calculates payroll with the unified rules (unpaid break, daily top-up)», «server down: the contract rate counts only on the days the contract covers», «server down: the company minimum counts too»
- **Al unir:** getContractRates y contractRatesByPerson, en pay-rates.repository.ts, los usan también el informe semanal y las cifras del panel.
- **Cambios:** `418a9df7`, `b0bf1ecd`

### NOM-11

- **Fallaba:** El historial de una persona con un contrato por encima del mínimo enseñaba menos paga que la nómina.
- **Ahora:** Usa la tarifa del contrato y el mínimo de la empresa que valían cada día, como la nómina, si la cuenta puede leerlos. El team leader no puede leer contratos y ve la paga solo con el mínimo, sin aviso. El manager y el team leader solo leen el mínimo de su huerto: si otro tiene uno más alto, no lo cuentan.
- **Archivos:** `src/services/picker-history.service.ts`, `src/repositories/picker-history.repository.ts`, `src/repositories/piece-rates.repository.ts`, `src/services/hhrr.service.ts`, `src/services/harvestMetrics/index.ts`
- **Base de datos:** `20261224091000_keep_past_pay_rates.sql`: Columnas min_wage_history (harvest_settings) y hourly_rate_history (contracts): guardan cada tarifa anterior con el último día en que valió. El historial las lee, y sin ellas no sale ninguna paga.
- **La vigila:** `src/services/__tests__/picker-history.prices.test.ts` «contract rate, only on the days the contract covers (also once terminated)», «company minimum above the legal one»; `src/services/__tests__/hhrr.e2e.test.ts` «server down: the contract rate counts only on the days the contract covers», «server down: the company minimum counts too»
- **Al unir:** La tarifa y el mínimo de cada día salen de src/services/harvestMetrics/pay.ts (cambios `d35004b4`, [NOM-03](03-nomina-y-precios.md#nom-03), [NOM-04](03-nomina-y-precios.md#nom-04), [NOM-08](03-nomina-y-precios.md#nom-08) y `b0bf1ecd`): tienen que estar antes.
- **Cambios:** `418a9df7`, `b0bf1ecd`

### NOM-12

- **Fallaba:** Si el precio o el contrato no se podían leer, el historial de una persona enseñaba una paga inventada o más baja.
- **Ahora:** Si la lectura falla sale un guion con el motivo, y las horas y las cubetas se siguen viendo. Con el team leader no pasa: no tiene permiso para leer contratos, le llegan vacíos sin error y ve la paga solo con el mínimo, sin aviso.
- **Archivos:** `src/services/picker-history.service.ts`, `src/components/common/picker-profile/HistoryTab.tsx`, `src/repositories/piece-rates.repository.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/__tests__/picker-history.prices.test.ts` «if the contracts cannot be read the history still loads, but with no pay instead of a lower one», «if the prices cannot be loaded the pay is not worked out with a made-up one»; `src/components/common/picker-profile/HistoryTab.test.tsx` «without signal the price or the contract is not read: "—" says so»
- **Cambios:** `256ef7c2`, `fca17acf`

### NOM-13

- **Fallaba:** El historial de una persona partía en dos los turnos de noche, con las cubetas en un día y las horas en otro.
- **Ahora:** El turno cuenta entero en el día en que empezó, como en la nómina.
- **Archivos:** `src/services/picker-history.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/__tests__/picker-history.prices.test.ts` «a night shift is one day, the one it started, as in payroll»
- **Cambios:** `fca17acf`

### NOM-14

- **Fallaba:** Algunas pantallas y archivos podían dar un céntimo distinto de la nómina para las mismas horas.
- **Ahora:** Los importes se redondean con la misma regla en la nómina, los avisos, las hojas de horas y los archivos, y dan la misma cifra.
- **Archivos:** `src/services/compliance.service.ts`, `src/services/export.service.ts`, `src/services/harvestMetrics/pay.ts`, `src/services/hhrr/hrLogic.ts`, `src/services/payroll/timesheetLogic.ts`, `supabase/functions/_shared/pay-rules.ts`, `supabase/functions/_shared/payroll-orchard.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/harvestMetrics/round2.test.ts` «rounds half a cent up in both directions, without floating point noise», «wage alert (compliance.service)», «weekly staff payroll (hrLogic)», «daily timesheet (timesheetLogic): minimum of the day and holiday premium», «one orchard of a closed week (payrollForOrchard)», «is the same function in the Edge Functions»
- **Al unir:** round2 vive en pay.ts y pay-rules.ts y lo importan los demás, también api-v1 (`4baac86f`, [NOM-21](03-nomina-y-precios.md#nom-21)): no dejar copias propias del redondeo.
- **Cambios:** `9b8b5082`

### NOM-15

- **Fallaba:** Si no se podía leer una semana ya cerrada, la nómina enseñaba un cálculo nuevo como si fuera lo que se pagó.
- **Ahora:** La nómina no sale y se puede volver a intentar.
- **Archivos:** `supabase/functions/calculate-payroll/index.ts`, `supabase/functions/_shared/errors.ts`
- **Base de datos:** no cambia
- **La vigila:** sin prueba propia. Ninguna prueba corta justo la lectura de la semana cerrada: supabase/functions/_shared/payroll-errors.test.ts lo hace con los ajustes, los fichajes y las cubetas.
- **Cambios:** `fe48949a`

### NOM-16

- **Fallaba:** Una cubeta de la madrugada del lunes, dentro de un turno de noche del domingo, se daba por guardada con la semana del domingo ya cerrada y no la pagaba ninguna semana.
- **Ahora:** Esa cubeta cuenta en la semana de su turno y, si está cerrada, no se da por guardada.
- **Archivos:** ninguno de la app
- **Base de datos:** `20261224030000_pay_week_closing.sql`: Función nueva bucket_pay_date: da el día de pago de una cubeta según el turno que la cubre. La usa block_closed_pay_week_buckets para saber de qué semana es.
- **La vigila:** `supabase/tests/security/99_pay_week_closing.sql` «Monday 01:00 inside the Sunday night shift belongs to the week being closed», «closed week: also the Monday 01:00 ones of the Sunday night shift», «Monday 09:00 (after the night shift) is of the next week»
- **Al unir:** bucket_pay_date repite en la base la regla payDateOfScan de pay.ts y pay-rules.ts: si cambia una, cambia la otra.
- **Cambios:** `cce9b50b`

### NOM-17

- **Fallaba:** Una cubeta enviada mientras nómina cerraba la semana se daba por guardada y no entraba en la paga.
- **Ahora:** La semana se bloquea antes de calcular, así que lo que llega en esos segundos no se da por guardado, el móvil lo vuelve a intentar y en la oficina se pide probar en un minuto.
- **Archivos:** `supabase/functions/close-pay-week/index.ts`, `src/utils/payWeekClosing.ts`, `src/repositories/edge-functions.repository.ts`, `src/components/views/payroll/TimesheetsTab.tsx`, `src/components/views/manager/TimesheetEditor.tsx`, `src/components/views/manager/settings/DailyPieceRatesEditor.tsx`, `src/components/manager/ManagerSetupWizard.tsx`
- **Base de datos:** `20261224030000_pay_week_closing.sql`: Tabla nueva pay_week_locks (solo el servidor) con la semana que se está cerrando. Funciones nuevas begin_pay_week_close, finish_pay_week_close y release_pay_week_close, solo para el servidor, y pay_week_lock_key y hold_pay_week_open. block_closed_pay_week_attendance y block_closed_pay_week_buckets rechazan ahora también las horas y las cubetas de una semana que se está cerrando, y el trigger nuevo trg_block_closing_pay_week_rates hace lo mismo con piece_rates. La marca caduca a los 2 minutos; `20261224122000_pay_week_history.sql`: Vuelve a definir entera finish_pay_week_close, que es la que vale: termina el cierre igual que antes y además guarda el cierre anterior en la tabla nueva pay_week_snapshots.
- **La vigila:** `supabase/functions/tests/close_pay_week_race_test.ts` «buckets uploaded while the week is being closed», «while closing: buckets and timesheets are asked to retry, a second close gets 409», «a close that died midway: the mark expires and the week is open again», «something pending: not closed and writable again at once»; `supabase/tests/security/99_pay_week_closing.sql` «a bucket of the week being closed is asked to retry», «a second close of the same week is refused», «a close that comes late is not stored», «nor its piece rate»; `src/components/views/payroll/TimesheetsTab.test.tsx` «a week that payroll is closing right now: says to try again, one by one and in batch»; `src/components/manager/ManagerSetupWizard.test.tsx` «payroll is closing the week: asks to try again, without the database text»; `src/components/views/manager/settings/DailyPieceRatesEditor.test.tsx` «nómina está cerrando la semana: lo dice y pide probar en un momento»; `src/repositories/edge-functions.repository.test.ts` «a 503 with its own code keeps the reason and is still retried»
- **Al unir:** Primero las dos migraciones, en su orden, y después la función close-pay-week. La respuesta 503 PAY_WEEK_CLOSING la da supabase/functions/_shared/attendance-access.ts (`fe48949a`, [ENV-07](04-sin-senal-y-envios.md#env-07), [NOM-15](03-nomina-y-precios.md#nom-15)) y la traducen payWeekClosing.ts (nuevo) y src/i18n/serverErrorText.ts (`122b411d`, [TXT-08](14-textos-e-idiomas.md#txt-08)).
- **Cambios:** `cce9b50b`, `350d7437`, `7f10935a`

### NOM-18

- **Fallaba:** Si dos personas reabrían la misma semana a la vez, la segunda borraba el motivo de la primera.
- **Ahora:** Solo una la reabre y queda su motivo. A la otra le sale que el servidor no lo ha aceptado y que lo intente de nuevo, sin decirle que la semana ya no está cerrada.
- **Archivos:** `supabase/functions/close-pay-week/index.ts`
- **Base de datos:** no cambia
- **La vigila:** `supabase/functions/tests/close_pay_week_race_test.ts` «two people reopen it at once: only one does, with its reason and one audit line»
- **Cambios:** `8d4e4614`

### NOM-19

- **Fallaba:** Un festivo que cae en sábado o domingo se paga a todo el mundo en la fecha trasladada, y nada avisaba de que por ley a quien trabaja normalmente ese día le toca el día real.
- **Ahora:** La semana de pago lo avisa y pide revisar a mano a esas personas, y la paga no cambia hasta que se decida.
- **Archivos:** `src/components/views/payroll/WeekendHolidayNotice.tsx`, `src/constants/nz-law.ts`, `src/pages/Payroll.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/payroll/WeekendHolidayNotice.test.tsx` «%s → %s warns (%s)», «a week without a weekend holiday shows nothing», «covers every moved holiday of the list: real date on a weekend, not itself paid as a holiday»
- **Al unir:** WeekendHolidayNotice.tsx es nuevo y reúne los tres avisos de la semana de pago: festivos en fin de semana, datos legales que faltan y cubetas tras la salida.
- **Cambios:** `f2e56264`

### NOM-20

- **Fallaba:** Cuando el servidor de nómina no respondía, la hoja diaria que se firma usaba el mínimo por hora guardado en ese huerto, aunque la persona tuviera una tarifa mejor en su contrato u otro huerto de la empresa un mínimo más alto.
- **Ahora:** Usa la tarifa del contrato si es mayor que el mínimo. El mínimo más alto de la empresa solo lo cuenta si firma administración: el manager y el team leader solo leen el de su huerto. Se queda con el mínimo del huerto si esa cuenta no puede leer los contratos (el team leader) o si no se han podido leer las cubetas del día o los precios.
- **Archivos:** `src/repositories/payroll.repository.ts`, `src/services/payroll.service.ts`, `src/repositories/piece-rates.repository.ts`
- **Base de datos:** `20261224091000_keep_past_pay_rates.sql`: Hace falta: columnas harvest_settings.min_wage_history y contracts.hourly_rate_history, con las tarifas anteriores y hasta qué día valieron. La hoja diaria las lee: sin la primera da error y no sale. Las crea `b0bf1ecd`.
- **La vigila:** `src/services/__tests__/payroll.behaviour.test.ts` «without calculate-payroll the top-up falls back to the local calculation, up to %s», «without calculate-payroll and contracts that this account cannot read: the legal minimum, not an error»
- **Cambios:** `b47a9efa`, `b0bf1ecd`

### NOM-21

- **Fallaba:** Los totales de pago que lee otro programa salían con decimales de más.
- **Ahora:** Salen en céntimos, con la misma regla que la nómina.
- **Archivos:** `supabase/functions/api-v1/index.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/test/edge/api-v1.payroll.test.ts` «totals are cents, not 0.30000000000000004»
- **Al unir:** Usa round2 de supabase/functions/_shared/pay-rules.ts. Ninguna pantalla crea todavía las claves para usarlo (decisión 14 del registro de la revisión).
- **Cambios:** `4baac86f`

### NOM-22

- **Fallaba:** Si llegaban cubetas o fichajes mientras se calculaba la nómina, alguna cubeta podía contarse dos veces.
- **Ahora:** Cada cubeta cuenta una sola vez aunque sigan llegando escaneos mientras se calcula.
- **Archivos:** `supabase/functions/_shared/fetch-after.ts`, `supabase/functions/_shared/payroll-calc.ts`, `supabase/functions/check-compliance/index.ts`, `supabase/functions/detect-anomalies/index.ts`
- **Base de datos:** no cambia
- **La vigila:** `supabase/functions/_shared/payroll-paging.test.ts` «no bucket is paid twice and none is lost»
- **Al unir:** fetch-after.ts es nuevo y lo importan payroll-calc.ts, check-compliance y detect-anomalies. La prueba necesita src/test/payroll-reference/fakeSupabase.ts del mismo cambio.
- **Cambios:** `aef66cf9`

### NOM-23

- **Fallaba:** Pedir la nómina con las fechas del revés daba 0 $ sin avisar, y con una fecha que no existe, un error técnico.
- **Ahora:** Se rechaza y dice qué está mal.
- **Archivos:** `supabase/functions/_shared/security.ts`
- **Base de datos:** no cambia
- **La vigila:** `supabase/functions/tests/calculate_payroll_test.ts` «dates that cannot be: an explained 400, never a payroll of $0»
- **Cambios:** `72686ca7`

### NOM-24

- **Fallaba:** Si no se podía leer el historial de exportaciones, la pantalla decía que había 0.
- **Ahora:** Dice que no se ha podido leer y deja reintentar.
- **Archivos:** `src/components/views/payroll/ExportHistoryTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/payroll/payroll-views.test.tsx` «says so when the history cannot load»
- **Cambios:** `88e777bd`

### NOM-25

- **Fallaba:** Al pasar de una semana de pago a otra se veían las cifras de la anterior bajo el título de la nueva mientras cargaba.
- **Ahora:** Mientras carga salen guiones, y cada cifra va siempre con su semana.
- **Archivos:** `src/hooks/usePayroll.ts`, `src/pages/Payroll.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/usePayroll.loadFailed.test.ts` «another week: loading, not the figures (nor the closed mark) of the one before»; `src/pages/Payroll.loadFailed.test.tsx` «loading another week: no figures and no failure»
- **Cambios:** `88e777bd`

### NOM-26

- **Fallaba:** Si la semana de nómina no se podía leer, la pantalla enseñaba 0 $, decía que aún no había datos y dejaba el botón de cerrar la semana.
- **Ahora:** Dice que no se ha podido leer, deja reintentar y no permite cerrar ni exportar con cifras sin leer.
- **Archivos:** `src/pages/Payroll.tsx`, `src/hooks/usePayroll.ts`, `src/components/common/LoadState.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/pages/Payroll.loadFailed.test.tsx` «dashes, no "No payroll data yet" and no close button; Retry asks again», «export and calculator: could not load, not an empty week nor $0.00 a bucket», «those figures are not exported: the file is what gets paid»; `src/hooks/usePayroll.loadFailed.test.ts` «failed, and reload gets it», «company payroll does not need an orchard», «a manager whose orchard could not be read: failed, not $0»
- **Al unir:** LoadState.tsx es el aviso común de «no se ha podido leer» y lo usan muchas pantallas.
- **Cambios:** `88e777bd`, `447782ec`

### NOM-27

- **Fallaba:** La hoja diaria que se firma podía salir con 0 cubetas o con un precio de reserva cuando no se habían podido leer.
- **Ahora:** Si no se pueden leer las cubetas o los precios, la hoja no sale y la pantalla lo avisa.
- **Archivos:** `src/services/payroll.service.ts`, `src/repositories/payroll.repository.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/__tests__/payroll.behaviour.test.ts` «no daily sheet when %s cannot be read», «%s not read: the top-up uses what this orchard knows, never 0 buckets or a made-up price»
- **Cambios:** `88e777bd`

### NOM-28

- **Fallaba:** Un móvil que no había podido leer los precios anunciaba 6,50 por cubeta como precio de hoy y calculaba con él la paga del equipo.
- **Ahora:** Sale una raya hasta que se lee el precio de verdad.
- **Archivos:** `src/hooks/useTodayPieceRate.ts`, `src/components/views/runner/LogisticsView.tsx`, `src/components/views/team-leader/HomeView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/runner/runner-views.loadFailed.test.tsx` «price of today never read: no made-up $6.50»; `src/components/views/team-leader/team-leader.loadFailed.test.tsx` «price of today never read: neither a made-up $6.50 nor a pay worked out with it»
- **Al unir:** useTodayPieceRate() y useTodayPieceRates() (`fe2bfa90`, [NOM-53](03-nomina-y-precios.md#nom-53)) devuelven known: con known en false no se enseña ningún precio. Faltan dos sitios que no lo miran y todavía pueden enseñar 6,50 si el precio no se ha leído nunca: la ficha de la persona (src/components/PickerDrawer/usePickerDrawerData.ts) y «Mi cuenta» de quien lleva un equipo o trabaja de runner (src/components/common/account/AccountSheet.tsx).
- **Cambios:** `d86754b1`

### NOM-29

- **Fallaba:** Si no se podían leer los ajustes de los huertos, la app calculaba la paga con el precio de reserva y sin el mínimo de la empresa.
- **Ahora:** No calcula con cifras que no ha leído, y se puede volver a intentar.
- **Archivos:** `src/repositories/piece-rates.repository.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/repositories/piece-rates.repository.test.ts` «loadForPay lanza si no se pueden leer los ajustes: sin ellos salía 6,50 y sin mínimo de la empresa»
- **Cambios:** `5bb3bf9c`

### NOM-30

- **Fallaba:** El pago de hoy del panel y del análisis usaba el salario mínimo general y olvidaba la tarifa de cada contrato y el plus de festivo.
- **Ahora:** Sale de la misma cuenta que la nómina y avisa si no se han podido leer los contratos.
- **Archivos:** `src/stores/contractRates.ts`, `src/services/harvestMetrics/perPicker.ts`, `src/services/harvestMetrics/kpis.ts`, `src/services/analytics.service.ts`, `src/repositories/pay-rates.repository.ts`, `src/components/common/ContractRatesNotice.tsx`, `src/hooks/useHarvestMetrics.ts`, `src/stores/slices/intelligenceSlice.ts`
- **Base de datos:** `20261224091000_keep_past_pay_rates.sql`: La necesita aunque la creó `b0bf1ecd` ([NOM-06](03-nomina-y-precios.md#nom-06), [NOM-07](03-nomina-y-precios.md#nom-07), [PAN-35](12-panel-mapa-e-informes.md#pan-35)…): columnas contracts.hourly_rate_history y harvest_settings.min_wage_history, con las tarifas anteriores y hasta qué día valieron. El panel lee la primera: sin ella no puede leer los contratos y usa solo el mínimo de la empresa.
- **La vigila:** `src/stores/contractRates.test.ts` «the pay of today in the store is the independent calculation, premium and contracts included: %s», «says so when they cannot be read»; `src/components/views/manager/generatedDay.test.tsx` «analytics: labour, piece rate, holiday premium and top-up add up», «dashboard: minimum wage top-up, in total and by team»; `src/components/views/manager/WageShieldPanel.test.tsx` «the top-up reaches the rate of the contract, as payroll does»; `src/components/views/manager/DashboardView.test.tsx` «says when the contract rates could not be read, with retry»; `src/services/__tests__/analytics-daily-report.test.ts` «la tarifa del contrato es su mínimo, y el resumen no habla de «cumplimiento»», «un festivo, las columnas suman el total»
- **Al unir:** Usa contractRateOn y minWageFloorOn de src/services/harvestMetrics/pay.ts, que tiene que ser idéntico a supabase/functions/_shared/pay-rules.ts. `b0bf1ecd` ([NOM-06](03-nomina-y-precios.md#nom-06), [NOM-07](03-nomina-y-precios.md#nom-07), [PAN-35](12-panel-mapa-e-informes.md#pan-35)…) añadió después el mínimo propio de cada día (min_wage_history). Quien cobra por horas ya quedaba fuera de esta cuenta en main: `e6ebcbf0` ([NOM-56](03-nomina-y-precios.md#nom-56)) solo escribe la misma regla con paidByTheHour, de pay.ts.
- **Cambios:** `44984d4a`

### NOM-31

- **Fallaba:** En festivo, o con variedades a distinto precio, las líneas de la paga de hoy no sumaban el total.
- **Ahora:** El plus de festivo sale en su propia línea y la suma cuadra.
- **Archivos:** `src/components/PickerDrawer/PickerDrawerBins.tsx`, `src/components/PickerDrawer/PickerDrawerToday.tsx`, `src/components/PickerDrawer/usePickerDrawerData.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/PickerDrawer/PickerDrawerBins.test.tsx` «en festivo las líneas suman el total», «con variedades a distinto precio no enseña una multiplicación que no da el importe»
- **Cambios:** `fca17acf`

### NOM-32

- **Fallaba:** La ficha señalaba en rojo, como por debajo del mínimo, a quien sí lo cobraba.
- **Ahora:** Solo se señala a quien hizo falta completarle la paga para llegar al mínimo.
- **Archivos:** `src/components/PickerDrawer/PickerDrawerToday.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/PickerDrawer/PickerDrawerToday.test.tsx` «paid exactly the minimum is not below it (80.71 / 3.37 h = 23.9496)»
- **Cambios:** `fca17acf`

### NOM-33

- **Fallaba:** La paga de hoy en la ficha de una persona enseñaba el mínimo general aunque su contrato fuera otro.
- **Ahora:** Al manager le enseña el mínimo que cobra esa persona hoy, con su contrato. Al team leader, que no puede leer contratos, le sigue saliendo el mínimo general. Los dos ven el de su huerto: si otro tiene uno más alto, la nómina usa ese.
- **Archivos:** `src/components/PickerDrawer/usePickerDrawerData.ts`, `src/components/PickerDrawer/PickerDrawerToday.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/PickerDrawer/usePickerDrawerData.test.ts` «the minimum is the one this person is paid today (contract), and the holiday premium is there»
- **Al unir:** El precio de la ficha sigue ahora la fila donde está la persona (cambio posterior `fe2bfa90`, [NOM-53](03-nomina-y-precios.md#nom-53)): coger la última versión de usePickerDrawerData.ts.
- **Cambios:** `fca17acf`

### NOM-34

- **Fallaba:** En Ajustes, si no se podían leer los precios del huerto, salían el precio, el mínimo y la meta de reserva como si fueran los suyos.
- **Ahora:** Sale un guion, lo dice y deja reintentar.
- **Archivos:** `src/components/views/manager/SettingsView.tsx`, `src/components/views/manager/settings/DailyPieceRatesEditor.tsx`, `src/hooks/useSettings.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/SettingsView.test.tsx` «settings never read: no default price, wage or target as if they were the orchard ones»; `src/components/views/manager/settings/DailyPieceRatesEditor.test.tsx` «precios sin leer: lo dice con reintentar, no enseña el de reserva como el de hoy», «variedades sin leer: no dice que las filas no tienen variedades»; `src/hooks/useSettings.save.test.ts` «distingue ajustes que nunca se leyeron (valores por defecto) de los últimos leídos»
- **Al unir:** Necesita dataStatus del store de la app (`8e4c4602`, [PAN-11](12-panel-mapa-e-informes.md#pan-11), [PAN-20](12-panel-mapa-e-informes.md#pan-20), [PAN-21](12-panel-mapa-e-informes.md#pan-21)).
- **Cambios:** `93a0396b`

### NOM-35

- **Fallaba:** Si pasaban a una persona a otro huerto con los ajustes abiertos, la pantalla de precios seguía con la lista del huerto anterior y podía guardar allí esos precios.
- **Ahora:** La pantalla de precios empieza de cero con el huerto nuevo.
- **Archivos:** `src/components/views/manager/SettingsView.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/SettingsView.test.tsx` «si pasan a la persona a otro huerto, el editor de precios empieza de cero (no guarda allí con la lista del anterior)»
- **Cambios:** `8ad98c74`

### NOM-36

- **Fallaba:** Si no se podían leer los precios de hoy, la app creía que ninguna variedad tenía precio propio, y al cambiar de huerto podían quedarse los precios y las metas del anterior.
- **Ahora:** Sigue con los últimos precios conocidos de ese huerto, lo avisa y nunca usa los de otro.
- **Archivos:** `src/stores/storeSync.ts`, `src/repositories/store-sync.repository.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/stores/readStatus.test.ts` «only today's prices not read: the last known ones of this orchard stay (not "no variety prices"), and it is failed», «prices never read: the stored general price, without pretending there are no variety prices», «another orchard whose settings are %s: not the prices and targets of the previous one»
- **Al unir:** Los dos archivos van juntos: en piece_rates, null significa «no leído» y una lista vacía «ninguna variedad tiene precio propio».
- **Cambios:** `5c11ae09`

### NOM-37

- **Fallaba:** Si el manager cambiaba el precio con el móvil bloqueado, al desbloquearlo la pantalla del equipo seguía con el precio de antes.
- **Ahora:** Al desbloquear se leen también el precio y los ajustes de hoy, sin borrar lo que se esté escribiendo en Ajustes.
- **Archivos:** `src/stores/storeSync.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/stores/storeSync.liveGap.test.ts` «the price and the settings of today are the new ones», «with nothing changed the settings are not touched (a manager may be typing in them)», «what the manager saves meanwhile is not undone by the answer»
- **Cambios:** `0944aa8f`

### NOM-38

- **Fallaba:** La app de Android decía «descargado» al exportar la nómina, el informe semanal o el registro de auditoría, sin guardar nada.
- **Ahora:** En lugar del botón tiene que salir que se exporte desde un navegador, pero en la app de Android todavía no sale: el cambio del escáner, hecho a la vez, lo anuló, y sigue diciendo «descargado» sin guardar nada.
- **Archivos:** `src/utils/saveFile.ts`, `src/components/common/SaveInBrowser.tsx`, `src/services/native-scanner.service.ts`, `src/components/views/payroll/ExportTab.tsx`, `src/components/views/manager/WeeklyReportView.tsx`, `src/components/AuditLogViewer.tsx`, `src/services/export.service.ts`, `src/services/data-export.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/utils/saveFile.test.ts` «fails in the Android app, where nothing would be saved», «no screen builds its own download link»; `src/components/views/payroll/ExportTab.test.tsx` «in the Android app it offers no file and says where to export»
- **Al unir:** Falta un retoque al unir: src/utils/saveFile.ts (canSaveFiles) y src/utils/openWhenReady.ts tienen que preguntar solo si es la app de Android, con Capacitor.isNativePlatform(). Hoy usan isNativePlatform() de native-scanner.service.ts, que desde `9a16f941` exige además el lector de códigos, y ese lector no está en el proyecto. Las pruebas no lo ven porque su Capacitor de mentira no dice si el lector está. El resto del arreglo está también en ImportCSVModal.tsx, import-csv/ImportSteps.tsx, MPIExportView.tsx, analytics.service.ts y src/utils/weeklyReportExport.ts, y DashboardView.tsx usa ahora canSaveFiles().
- **Cambios:** `1c39a270`, `9a16f941`

### NOM-39

- **Fallaba:** Las cubetas que llegaban después de cerrar o cambiar la temporada se quedaban sin variedad o con la de la nueva, y con otro precio.
- **Ahora:** Toman la variedad y el precio de la temporada en que se escanearon.
- **Archivos:** ninguno de la app
- **Base de datos:** `20261224082000_variety_of_the_scan_season.sql`: Tabla harvest_seasons: columna nueva activated_at, que pone la función harvest_seasons_activation_time() (disparador trg_harvest_seasons_activation_time). set_bucket_variety() busca la variedad en la temporada abierta a la hora del escaneo.
- **La vigila:** `supabase/tests/security/99_season_of_the_scan.sql` «sent after the season was closed: still its variety», «scanned that morning, before the change: the old season», «scanned after the change: the new one», «cannot rewrite when a season was opened»
- **Al unir:** Es la versión que queda de set_bucket_variety(): si la otra versión la cambia, juntar las dos reglas.
- **Cambios:** `341bcc94`

### NOM-40

- **Fallaba:** Un precio o una tarifa escritos con coma, como 6,50, podían guardarse como 650.
- **Ahora:** La coma vale como el punto, y lo que no se entiende no se guarda.
- **Archivos:** `src/utils/money.ts`, `src/components/views/manager/settings/DailyPieceRatesEditor.tsx`, `src/components/views/hhrr/ContractsTab.tsx`, `src/components/ui/InlineEdit.tsx`, `src/components/views/manager/settings/SettingsFormComponents.tsx`, `src/components/common/setup-wizard/RatesStep.tsx`, `src/components/manager/ManagerSetupWizard.tsx`, `src/components/manager/managerSetupLogic.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/utils/money.test.ts` «reads a dot or a comma as the decimal separator», «does not guess %j»; `src/components/views/manager/settings/DailyPieceRatesEditor.test.tsx` ««6,50» es 6.50; un precio imposible o que no se entiende no se guarda»; `src/components/views/hhrr/ContractsTab.rate.test.tsx` ««25,50» is 25.50», «new contract: same reading of the rate»; `src/components/common/setup-wizard/RatesStep.test.tsx` «piece rate: a decimal comma counts, 0 (cannot go on) and a message when it is not a possible price»; `src/components/ui/ui-input.test.tsx` «number mode is a decimal text field that keeps the comma»
- **Al unir:** parseMoney devuelve ahora null cuando no entiende lo escrito, antes daba 0: quien lo llame tiene que tratarlo. normalizeMoney se quitó de money.ts: si la otra versión la usa, hay que adaptarla a parseMoney.
- **Cambios:** `c67f899f`

### NOM-41

- **Fallaba:** Se podían guardar precios y tarifas imposibles, como 650 $ por cubeta, y se habrían pagado.
- **Ahora:** Hay un tope de 100 $ por cubeta y de 200 $ por hora, y si un huerto o un contrato tenía uno imposible de antes la pantalla dice cuál hay que corregir.
- **Archivos:** `src/utils/money.ts`, `src/services/settings.service.ts`, `src/components/views/manager/settings/DailyPieceRatesEditor.tsx`, `src/components/views/hhrr/ContractsTab.tsx`, `src/components/common/setup-wizard/RatesStep.tsx`, `src/components/manager/managerSetupLogic.ts`
- **Base de datos:** `20261224090000_money_limits_and_min_wage_roles.sql`: Topes nuevos: piece_rates_piece_rate_max (precio por cubeta hasta 100), harvest_settings_piece_rate_range (de 0 a 100), harvest_settings_min_wage_max (mínimo por hora hasta 200) y contracts_hourly_rate_range (de 0 a 200). No revisan las filas que ya había, así que la migración no falla por una mal escrita.
- **La vigila:** `src/components/views/hhrr/ContractsTab.rate.test.tsx` «%s is refused with the reason and nothing is sent», «a contract with an impossible rate says to correct it, not the database text»; `src/services/settings.service.test.ts` «refuses an impossible one (2395 for 23.95) before writing it, and says the range», «an orchard with an impossible price from before the limit says which value to correct, not to try again»; `src/components/manager/managerSetupLogic.test.ts` «requires a positive target and price»; `supabase/tests/security/99_money_limits_min_wage.sql` «cannot set 650 per bucket», «cannot leave 650 as the saved general price», «cannot set a minimum wage of 2395», «cannot create a contract at 2550 an hour»
- **Al unir:** Los topes están en money.ts (MAX_PIECE_RATE y MAX_HOURLY_RATE) y en la base, y tienen que coincidir. La migración `20261224090000` va antes que `20261224091000` ([NOM-07](03-nomina-y-precios.md#nom-07), [PER-34](02-personas-y-contratos.md#per-34)) y `20261224092000` ([NOM-07](03-nomina-y-precios.md#nom-07)).
- **Cambios:** `c67f899f`, `e5fcb363`, `747a4fde`, `158550ea`

### NOM-42

- **Fallaba:** Con la pantalla de precios abierta de un día para otro, el precio de hoy se intentaba guardar en el día de ayer, y unas veces fallaba sin decir por qué y otras decía que estaba guardado sin cambiar nada.
- **Ahora:** Se guarda siempre en el día de hoy, la pantalla cambia sola de día y avisa si no se ha guardado nada.
- **Archivos:** `src/components/views/manager/settings/DailyPieceRatesEditor.tsx`, `src/repositories/piece-rates.repository.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/settings/DailyPieceRatesEditor.test.tsx` «guardar va al día de hoy, no al del que se abrió», ««Deshacer hoy» de ayer ya no deshace nada: enseña el día nuevo», «al volver a la pantalla otro día recarga la fecha y los precios sin borrar lo escrito»; `src/repositories/piece-rates.repository.test.ts` «setForDay y clearForDay lanzan si no se cambió ninguna fila (nada de «guardado»)»
- **Al unir:** `3b926d73` ([NOM-44](03-nomina-y-precios.md#nom-44)) añade después, en las mismas funciones de guardar y deshacer, la pregunta sobre las cubetas ya recogidas hoy.
- **Cambios:** `7eae8f59`

### NOM-43

- **Fallaba:** Al guardar el precio de una variedad, o al reintentar, se borraban los precios escritos en las demás que aún no se habían guardado.
- **Ahora:** Solo se limpia la línea que se guarda.
- **Archivos:** `src/components/views/manager/settings/DailyPieceRatesEditor.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/manager/settings/DailyPieceRatesEditor.test.tsx` «Reintentar conserva lo escrito, y guardar una línea no borra lo escrito en otra»
- **Cambios:** `7eae8f59`

### NOM-44

- **Fallaba:** Cambiar el precio de hoy a media jornada cambia también lo que ya se recogió ese día, y la pantalla no lo decía.
- **Ahora:** Antes de cambiar o deshacer el precio de hoy pregunta, diciendo cuántas cubetas ya recogidas cambian y de cuánto a cuánto.
- **Archivos:** `src/components/views/manager/settings/DailyPieceRatesEditor.tsx`, `src/repositories/piece-rates.repository.ts`, `src/types/database.types.ts`
- **Base de datos:** `20261224121000_count_buckets_already_picked.sql`: Función nueva buckets_priced_today: cuenta las cubetas de hoy a las que toca un cambio de precio, de una variedad o del general. Cada cuenta solo ve las de los huertos que ya podía leer.
- **La vigila:** `src/components/views/manager/settings/DailyPieceRatesEditor.test.tsx` «antes de cambiar el precio dice cuántas cambian y de cuánto a cuánto; con «no», nada cambia», «quitar el cambio de hoy también lo pregunta: vuelven al precio de antes», «si no se pueden contar, pregunta igual y lo dice; el mismo precio no pregunta nada»; `supabase/tests/security/99_buckets_already_picked.sql` «the general price: only those without a price of their own», «counts nothing of an orchard they cannot read»
- **Al unir:** Sin la migración pregunta igual, pero sin el número. La otra función de la misma migración es la de las variedades.
- **Cambios:** `3b926d73`

### NOM-45

- **Fallaba:** Al guardar cualquier ajuste del huerto, la app volvía a escribir el mínimo por hora que esa pantalla tenía abierto, y podía devolver uno antiguo.
- **Ahora:** El mínimo por hora se queda como está, y el permiso para cambiarlo es de administración, RR. HH. y nómina.
- **Archivos:** `src/hooks/useSettings.ts`
- **Base de datos:** `20261224090000_money_limits_and_min_wage_roles.sql`: Función keep_min_wage_for_other_roles y trigger trg_keep_min_wage_for_other_roles en harvest_settings: si guarda alguien de otro rol, min_wage_rate se queda como estaba y el resto se guarda.
- **La vigila:** `src/hooks/useSettings.save.test.ts` «el mínimo por hora solo lo manda quien puede cambiarlo»; `supabase/tests/security/99_money_limits_min_wage.sql` «saves the target but keeps the minimum wage it cannot change», «same through an upsert, as the app saves», «changes the minimum wage»
- **Al unir:** La misma lista de roles está en la pantalla (WAGE_EDIT_ROLES, en useSettings.ts) y en la base (keep_min_wage_for_other_roles). Ojo: el único campo para cambiarlo está en los ajustes del manager, donde esos tres roles no entran, así que hoy ninguna pantalla deja cambiar el mínimo de la empresa. Desde `6bd0bdb5` ([TXT-26](14-textos-e-idiomas.md#txt-26), [TXT-27](14-textos-e-idiomas.md#txt-27), [TXT-28](14-textos-e-idiomas.md#txt-28)) el texto del candado manda a poner la tarifa mayor en el contrato de cada persona.
- **Cambios:** `9353b026`, `747a4fde`

### NOM-46

- **Fallaba:** La lista de festivos acababa en 2027, y después ningún día se habría pagado como festivo sin que nadie lo supiera.
- **Ahora:** Hay festivos hasta 2032, y la semana de pago avisa cuando falten los festivos o el salario mínimo legal de ese año.
- **Archivos:** `src/constants/nz-law.ts`, `src/services/harvestMetrics/pay.ts`, `supabase/functions/_shared/pay-rules.ts`, `src/components/views/payroll/WeekendHolidayNotice.tsx`, `src/pages/Payroll.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/payroll/WeekendHolidayNotice.test.tsx` «warns when the week is beyond the list of public holidays», «warns when the legal minimum wage of the week is not in the app», «nothing while the app knows the holidays and the minimum wage of the week»; `src/constants/nz-law.test.ts` «knows 2028 to 2032, eleven a year», «the list never runs out: it always covers next year»
- **Al unir:** La lista de festivos está en nz-law.ts, pay.ts y pay-rules.ts y tiene que ser la misma en los tres. Al ampliarla hay que ampliar también la de las pruebas, en src/test/payroll-reference/reference.ts.
- **Cambios:** `c5fd4d15`

### NOM-47

- **Fallaba:** Al corregir una tarifa imposible, los días ya trabajados de la semana abierta se pagaban con la mala.
- **Ahora:** Una tarifa imposible no se recuerda como anterior, y una errata ya guardada se puede corregir desde la base.
- **Archivos:** ninguno de la app
- **Base de datos:** `20261224092000_past_rates_repair.sql`: with_past_rate(): una tarifa de más de 200 no se guarda como anterior. keep_past_min_wage() y keep_past_contract_rate(): sin sesión se pueden corregir a mano harvest_settings.min_wage_history y contracts.hourly_rate_history.
- **La vigila:** `supabase/tests/security/99_past_pay_rates.sql` «correcting an impossible rate from before the cap leaves no trace», «without a session a wrong past minimum wage can be removed», «without a session a wrong past rate can be corrected», «a new contract cannot bring invented past rates»
- **Al unir:** El fallo lo trajo `b0bf1ecd` (recordar las tarifas anteriores) y nunca estuvo en main. Sustituye funciones de su migración `20261224091000` ([NOM-06](03-nomina-y-precios.md#nom-06), [NOM-07](03-nomina-y-precios.md#nom-07)): las dos, en ese orden.
- **Cambios:** `967b95a1`, `b0bf1ecd`

### NOM-48

- **Fallaba:** Si había cubetas escaneadas mucho después de la salida de una persona, podían faltarle horas en la paga y nadie lo veía.
- **Ahora:** La semana de pago avisa con los nombres y marca el día, y esas cubetas se pagan igual.
- **Archivos:** `src/components/views/payroll/PayWeekDetail.tsx`, `src/components/views/payroll/WeekendHolidayNotice.tsx`, `src/pages/Payroll.tsx`, `src/schemas/api.schemas.ts`, `src/services/harvestMetrics/pay.ts`, `supabase/functions/_shared/pay-rules.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/harvestMetrics/pay.late-buckets.test.ts` «more than an hour later: the day is marked, and the buckets are still paid», «the last buckets counted within the hour are normal»; `src/components/views/payroll/WeekendHolidayNotice.test.tsx` «names who has buckets from well after the check-out»
- **Al unir:** El campo lateBuckets tiene que estar también en api.schemas.ts, o la app lo descarta y no avisa.
- **Cambios:** `9c78c9eb`

### NOM-49

- **Fallaba:** Un doble toque podía cerrar la semana de pago.
- **Ahora:** «Cancelar» queda donde estaba «Cerrar», y la pregunta dice hasta qué día llega la semana.
- **Archivos:** `src/components/views/payroll/PayWeekCloseBar.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/payroll/PayWeekCloseBar.test.tsx` «doble toque: donde estaba «Cerrar» queda Cancelar, y ocupa al menos lo mismo», «semana terminada: pide confirmación antes de cerrar»
- **Cambios:** `90de3a39`

### NOM-50

- **Fallaba:** Si alguien tenía cubetas y ningún turno, al cerrar la semana de pago la app decía que su turno no tenía salida, y mandaba corregirlo sin decir quién podía hacerlo ni en qué pantalla.
- **Ahora:** Marca esos días con «sin turno», y los avisos de nómina dicen quién corrige las horas y en qué pantalla.
- **Archivos:** `src/components/views/payroll/PayWeekCloseBar.tsx`, `src/components/views/payroll/payrollTabsLogic.ts`, `src/components/views/payroll/ExportTab.tsx`, `src/pages/Payroll.tsx`, `src/repositories/payroll.repository.ts`, `supabase/functions/close-pay-week/index.ts`, `src/services/harvestMetrics/pay.ts`, `supabase/functions/_shared/pay-rules.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/payroll/PayWeekCloseBar.test.tsx` «cubetas sin turno: lo dice, y manda a quien puede añadirlo y a su pestaña»; `src/test/payroll-reference/edge-payroll.regressions.test.ts` «sin ningún turno ese día: marcado, también en la vista del huerto»
- **Al unir:** La función close-pay-week y la pantalla van juntas, y noShift tiene que quedar igual en pay.ts y en pay-rules.ts. Los textos de nómina (payroll.ts en es, en y fr) llevan {tab} y {tl_tab}: los rellena correctionTabs (payrollTabsLogic.ts), y sin él se verían las llaves. La prueba de close-pay-week (close_pay_week_test.ts) mira quién falta, pero no que diga «sin turno»: hay que comprobarlo a mano.
- **Cambios:** `e38a1ddc`

### NOM-51

- **Fallaba:** En un huerto que paga por horas, con la cubeta a 0 $, las cifras del día usaban el precio de reserva.
- **Ahora:** En las cifras del día, 0 $ es 0 $. Falta la nómina: si el precio general del huerto es 0 $, la semana no carga y el día no se puede cerrar, porque la app rechaza la respuesta del servidor.
- **Archivos:** `src/services/harvestMetrics/perPicker.ts`, `src/hooks/useTodayPieceRate.ts`, `src/components/views/manager/DashboardView.tsx`, `supabase/functions/check-compliance/index.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/harvestMetrics/perPicker.test.ts` «un precio de 0 $ (huerto que paga por horas) es 0, como en la nómina, no el de reserva»; `src/hooks/useTodayPieceRate.test.ts` «todayPieceRate: variedad de hoy → general de hoy → piece_rate»
- **Al unir:** El mismo cambio borra src/services/harvestMetrics/hours.ts y weekly.ts, que ninguna pantalla usaba, y diecisiete archivos de pruebas que no probaban la app: no hay que recuperarlos (scripts/check-test-assertions.mjs ya no admite pruebas así). De tests/parity/parity.seed.test.ts, quedarse con la versión de esta rama: la de main compara con weekly.ts, y sin él no puede ni cargar.
- **Cambios:** `6ad56192`

### NOM-52

- **Fallaba:** La trazabilidad de los bins, la lista de cubetas de una persona y los datos para otros programas seguían contando una cubeta quitada de la paga.
- **Ahora:** Ya no la cuentan, y la copia de los datos de esa persona la enseña marcada como quitada; de momento la app no ofrece ninguna de estas cuatro cosas.
- **Archivos:** `src/services/mpi-export.service.ts`, `src/repositories/bucket-ledger.repository.ts`, `src/services/data-export.service.ts`, `supabase/functions/api-v1/index.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/services/__tests__/taken-out-buckets.test.ts` «are not part of the trace of their bin», «a bin with nothing else has no trace», «are not in the ledger of the person», «are in the personal data export, marked»; `src/test/edge/api-v1.payroll.test.ts` «/%s does not count a bucket taken out of the pay»
- **Al unir:** La función para otros programas (api-v1) aún no se puede usar: ninguna migración crea su tabla api_keys. Va con «Corregir cubetas»: en la versión antigua la app no podía quitar cubetas de la paga.
- **Cambios:** `bbc1e098`

### NOM-53

- **Fallaba:** Quien lleva un equipo con varias filas veía el precio de la última fila asignada, que podía no ser el que se pagaba.
- **Ahora:** Ve el precio de las filas donde está ahora su equipo, y los dos si hay gente en dos variedades.
- **Archivos:** `src/components/views/team-leader/HomeView.tsx`, `src/hooks/useTodayPieceRate.ts`, `src/services/harvestMetrics/rowTeams.ts`, `src/components/PickerDrawer/usePickerDrawerData.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/components/views/team-leader/HomeView.price.test.tsx` «is the one of the row where the team is, not of the last assigned one», «says both when the team is split between two varieties, without counting who is not here»; `src/hooks/useTodayPieceRate.test.ts` «varias filas: un precio por variedad, sin repetir; sin filas, el general»
- **Cambios:** `fe2bfa90`

### NOM-54

- **Fallaba:** Al volver a cerrar una semana reabierta, las cifras nuevas tapaban lo que ya se había pagado, y nadie podía saber cuánto faltaba por pagar a cada persona.
- **Ahora:** Se guarda el cierre anterior, y la semana enseña a quién le ha cambiado la paga, cuánto era y cuánto es ahora.
- **Archivos:** `src/components/views/payroll/PayWeekChanges.tsx`, `src/pages/Payroll.tsx`, `src/repositories/payroll.repository.ts`, `src/types/database.types.ts`
- **Base de datos:** `20261224122000_pay_week_history.sql`: Tabla nueva pay_week_snapshots con cada cierre anterior de una semana: la leen administración, RR. HH. y nómina con el código de dos pasos, y desde la app no se puede escribir. finish_pay_week_close guarda ahí el cierre que había antes de poner el nuevo. Función nueva pay_week_changes: a quién le cambió la paga entre un cierre anterior y el de ahora, también a quien solo está en uno de los dos.
- **La vigila:** `src/components/views/payroll/PayWeekChanges.test.tsx` «says what each person had and has now, also who is in only one of the two closes», «if it cannot be read it says so, and can be tried again», «closed three times: each earlier close has its own list, the last one is open»; `src/pages/Payroll.test.tsx` «a closed week shows what changed since it was closed before; not to a manager, who cannot read it»; `supabase/functions/tests/close_pay_week_test.ts` «admin can close again: a new snapshot»; `supabase/tests/security/99_pay_week_history.sql` «closing again keeps the close that was there», «the difference per person, also who is in only one of the two; not who earns the same», «cannot read earlier closes», «cannot write earlier closes»
- **Al unir:** La migración va después de `20261224030000` ([NOM-17](03-nomina-y-precios.md#nom-17)) y vuelve a definir finish_pay_week_close: la que vale es esta. Las semanas que ya se habían vuelto a cerrar antes de instalarla no tienen guardado el cierre anterior.
- **Cambios:** `7f10935a`

### NOM-55

- **Fallaba:** En nómina, la pestaña de hojas de horas solo enseñaba los turnos de hoy de un huerto, y podía decir que todo estaba aprobado aunque la semana no se pudiera cerrar.
- **Ahora:** Enseña la semana de pago elegida entera y en todos los huertos, con cada turno que impide cerrarla, también los rechazados, los abiertos y los de más de 14 horas, y aparte a quien tiene cubetas y ningún turno.
- **Archivos:** `src/components/views/payroll/TimesheetsTab.tsx`, `src/components/views/payroll/TimesheetCard.tsx`, `src/components/views/payroll/payrollTabsLogic.ts`, `src/components/views/payroll/PayWeekCloseBar.tsx`, `src/pages/Payroll.tsx`, `src/services/payroll.service.ts`, `src/services/payroll/timesheetLogic.ts`, `src/repositories/payroll.repository.ts`, `src/schemas/api.schemas.ts`, `src/services/harvestMetrics/pay.ts`, `supabase/functions/_shared/pay-rules.ts`, `supabase/functions/close-pay-week/index.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/pages/Payroll.weekReview.test.tsx` «a shift of last Wednesday, in the other orchard, is there to approve», «rejected, open and over-long shifts of the week are there too», «somebody with buckets and no shift has a line that says who can add it, and is not "all approved"»; `src/components/views/payroll/TimesheetsTab.test.tsx` «Approve all takes only what the filters show, and "all approved" is the whole week», «a rejected shift whose hours were right after all can be approved here», «without the pay calculation nobody knows if a shift is missing: it does not say all is approved»; `src/test/payroll-reference/edge-payroll.regressions.test.ts` «sin ningún turno ese día: marcado, también en la vista del huerto»
- **Al unir:** La app y las funciones de nómina juntas: usan la misma regla (shiftReviewIssue, en pay.ts y pay-rules.ts), y el campo noShift tiene que estar en api.schemas.ts. El aviso de turnos que faltan nombra las pantallas de hojas de horas del manager y de quien lleva el equipo y su botón para añadir un turno (`50496187`, [PRI-05](16-privacidad.md#pri-05) y `90dc9fb3`, [HOR-18](01-fichajes-y-horas.md#hor-18), [HOR-19](01-fichajes-y-horas.md#hor-19), [HOR-21](01-fichajes-y-horas.md#hor-21)…), y «Corregir cubetas» (`54dfc2c4`, [NOM-57](03-nomina-y-precios.md#nom-57)): van juntos. `8b076914` hace que esa lista se recorra con el teclado.
- **Cambios:** `e38a1ddc`, `8b076914`

### NOM-56

- **Fallaba:** A quienes dirigen un equipo o hacen de runner, que cobran por horas, la paga les salía como complemento al salario mínimo en la nómina, en los archivos para Xero y PaySauce, en el cierre del día y en RR. HH., y contaban como personas por debajo del mínimo.
- **Ahora:** Su paga sale aparte como pago por horas, con su propia línea en los archivos de Xero y PaySauce, ya no cuentan como personas por debajo del mínimo, y lo que cobran no cambia. Quedan sitios sin arreglar: la hoja diaria cuando el servidor de nómina no contesta, la tendencia de 7 días del panel, el detalle de un día del informe semanal y la ficha de una persona siguen contando sus jornales como complemento.
- **Archivos:** `src/services/payroll/hourlyPay.ts`, `src/services/harvestMetrics/pay.ts`, `supabase/functions/_shared/pay-rules.ts`, `supabase/functions/_shared/payroll-calc.ts`, `supabase/functions/_shared/payroll-orchard.ts`, `src/schemas/api.schemas.ts`, `src/services/export-payroll-formats.service.ts`, `src/services/export.service.ts`, `src/services/payroll.service.ts`, `src/services/payroll/timesheetLogic.ts`, `src/pages/Payroll.tsx`, `src/components/views/payroll/PayWeekDetail.tsx`, `src/components/views/manager/DayClosureButton.tsx`, `src/services/hhrr/hrLogic.ts`, `src/services/admin.service.ts`, `src/hooks/useWeeklyReport.ts`, `src/utils/weeklyReportExport.ts`, `src/utils/weeklyReportSections.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/test/payroll-reference/edge-payroll.summary.test.ts` «team leaders and runners are paid by the hour: marked so, not counted below the minimum, and paid the same to the cent»; `src/services/__tests__/export.service.test.ts` «Xero: ordinary hours at their rate, the extra half of the public holiday apart, and the lines add up», «PaySauce: the same lines with its own pay types», «CSV and PDF: the column says what it holds, the state says who is hourly, and the summary keeps both apart»; `src/services/__tests__/payroll.behaviour.test.ts` «who is paid by the hour is marked so in the sheet, with the same money»; `src/pages/Payroll.test.tsx` «the wages of who is paid by the hour have their own card, apart from the top-up»; `src/components/views/payroll/PayWeekDetail.test.tsx` «the wage of who is paid by the hour is not called a top-up»; `src/components/views/manager/DayClosureButton.test.tsx` «the wages of who is paid by the hour have their own line, and the lines still add up»; `src/services/hhrr/hrLogic.test.ts` «who is paid by the hour has no wage shield; a picker without buckets does»; `src/utils/weeklyReportExport.test.ts` «the wage of who is paid by the hour goes in its own column»; `src/utils/weeklyReportSections.test.ts` «who is paid by the hour is not somebody who needed a top-up»
- **Al unir:** hourlyPay.ts es nuevo. El campo hourly tiene que estar en api.schemas.ts, o la app lo descarta. En Xero tiene que existir el concepto «Ordinary Hours» (PaySauce usa ORDINARY). La columna del archivo de nómina pasa a «Top-Up / Hourly Pay (NZD)». Las semanas cerradas antes no llevan la marca y se ven como entonces. Un día en que además recogieron cubetas sigue siendo cubetas más complemento.
- **Cambios:** `e6ebcbf0`

### NOM-57

- **Fallaba:** Cuando alguien tenía cubetas y ningún turno, los textos solo mandaban añadir el turno. Si las cubetas eran de otra persona, se le pagaban horas que no hizo.
- **Ahora:** Dicen también que el manager las pase a su dueño en «Corregir cubetas».
- **Archivos:** `src/components/views/payroll/payrollTabsLogic.ts`, `src/pages/admin/RemoveShiftModal.tsx`, `src/i18n/locales/en/payroll.ts`, `src/i18n/locales/es/payroll.ts`, `src/i18n/locales/fr/payroll.ts`, `src/i18n/locales/en/admin.ts`, `src/i18n/locales/es/admin.ts`, `src/i18n/locales/fr/admin.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/pages/Payroll.weekReview.test.tsx` «somebody with buckets and no shift has a line that says who can add it, and is not "all approved"»; `src/pages/admin/AdminTimesheetsTab.test.tsx` «with buckets that day it asks again before removing it»
- **Al unir:** Los textos llevan {fix_tab}: en los de nómina lo rellena correctionTabs (payrollTabsLogic.ts) y en el de quitar un turno lo pasa RemoveShiftModal.tsx. Si falta en alguno, se lee entre llaves en la pantalla.
- **Cambios:** `54dfc2c4`
