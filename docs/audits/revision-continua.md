# Revisión continua de seguridad y funcionamiento

**Rama:** `claude/revision-continua` (sale de `main` `1a0d611f`; sin fusionar, sin desplegar).
**Cómo se trabaja:** en cada vuelta se revisan unas áreas, un segundo revisor intenta desmentir cada
fallo, y solo se arregla lo que se ha reproducido. Cada arreglo lleva una prueba que falla con el código
de antes. El repositorio es público: aquí lo que sigue abierto se describe sin detalle.

## Estado por áreas

| Área | Vuelta | Estado |
|---|---|---|
| Dependencias con avisos de seguridad | 1 | 30 → 22 (0 críticas, 4 altas; quedan tar/Capacitor, sharp, jsdom) |
| Texto de usuario en informes HTML y CSV | 1 | Arreglado |
| Cola sin conexión, cierre de sesión, sincronización | 1 | Arreglado |
| Permisos en la base de datos | 1 | Arreglado, salvo lo de «Pendiente» |
| Funciones del servidor | 1 | Arreglado, salvo lo de «Pendiente» |
| Cálculo de nómina y horas | 1 | Arreglado, salvo festivos (ver decisiones) |
| Sesión, 2FA y móviles compartidos | 2 | Arreglado, salvo lo de «Pendiente» |
| Velocidad con una temporada de datos | 2 | Arreglado |
| Privacidad y protección de la página | 2 | Arreglado; cifrar la cola del móvil necesita decisión |
| Invitaciones y altas | 2 | Arreglado |
| Logística, bins, chat y conexión en vivo | 2 | Arreglado |
| Paga comparada con un cálculo aparte; cierre de la semana | 3 | Comprobado, sin fallos |
| Día de cosecha simulado con cortes de red | 3 | Comprobado, sin pérdidas |
| Copias de seguridad y vuelta tras un desastre | 3 | Arreglado; falta cifrarlas |
| Actualizar una base y unos móviles con la versión de `main` | 3 | Arreglado |
| Arranque de la app y versiones nuevas | 3 | Arreglado |
| Pantallas que decían «no hay nada» sin haber podido leer | 3 | Arreglado |
| Cifras y sellos inventados en las pantallas de manager y administrador | 3 | Arreglado |
| Varias pestañas, reloj del móvil mal puesto, almacenamiento lleno | 3 | Arreglado |
| Servidor con una temporada de datos y dos personas a la vez | 3 | Arreglado |
| Escáner, app de Android y móvil de 360 px | 4 | Arreglado; falta probar cámara, micrófono y avisos en un Android de verdad |
| Oficina con dos personas a la vez | 4 | Arreglado |
| Ficheros, avisos y chat | 4 | Arreglado, salvo exportar en la app de Android; tocar un aviso de chat aún no abre la conversación |
| Festivos, cambio de temporada y de mínimo | 4 | Arreglado |
| Límites de lo que se escribe (cifras, códigos, comas) | 4 | Arreglado |
| Puesta en marcha, manual y guiones | 4 | Arreglado; un modo de prácticas necesita decisión |
| Teclado y lector de pantalla | 5 | Arreglado; hay una comprobación que no deja volver atrás |
| Peso de la app en los móviles de campo | 5 | 14 KB menos al arrancar |
| Corregir lo que alguien apuntó mal: horas, cubetas, nombres y cierres | 5 | Arreglado |
| El móvil todo el día en el bolsillo | 5 | Arreglado; falta probarlo en un Android de verdad |
| Palabras de la app en tres idiomas, manual de campo y demostración | 5 | Arreglado |
| Pruebas de navegador de la oficina | 5 | Arreglado: las viejas no miraban la app |
| Los 16 flujos entre puestos | 5 | 12 llegan solos; en 4 algo tarda o pide recargar ([detalle][lista]) |

## Vuelta 1 (24 dic 2026)

40 fallos confirmados y 2 desmentidos. Lo que más importaba a quien usa la app:

- **Se perdía trabajo.** Bloquear y desbloquear el móvil sin señal vaciaba la cuadrilla; cerrar sesión
  desde «Mi cuenta» borraba cubetas sin enviar y no avisaba; un error pasajero del servidor daba por
  rechazado un fichaje; una pegatina repetida cambiaba los datos de otra persona.
- **Se pagaba mal.** Terminar un contrato bajaba la tarifa de días ya trabajados; con dos turnos se
  restaba el descanso equivocado; un descanso sin cerrar quitaba hasta 2 horas; había redondeos de un
  céntimo distintos entre el aviso de cumplimiento y la nómina.
- **Se podía hacer lo que no tocaba.** Aprobar horas sin ser nómina, reabrir un día cerrado, firmar una
  entrada de auditoría con el nombre de otra persona, dejar la empresa sin ningún administrador.
- **Una baja no cerraba la cuenta.** Dar de baja a alguien en la lista de personal ahora también le
  quita el acceso.

Un segundo revisor probó a romper los arreglos y encontró 13 huecos importantes más, ya cerrados. Entre
ellos: cualquier encargado podía borrar un turno aprobado y esas horas dejaban de pagarse; un contrato
terminado antes de tiempo seguía pagando su tarifa; y corregir solo el descanso daba por buena una salida
olvidada de 24 horas.

El detalle de cada arreglo está en el mensaje de su commit y en su prueba.

## Vuelta 2 (24 dic 2026)

28 hallazgos en sesión, velocidad y privacidad (27 confirmados), más los que salieron al usar la app con dos
móviles. Cada grupo de arreglos lo repasó después otro revisor, que encontró 20 huecos más; los importantes
están cerrados.

- **La sesión salía hacia Sentry y PostHog.** El enlace de «cambiar contraseña» lleva la sesión en la
  dirección, y las trazas de velocidad la mandaban entera. Comprobado con una captura de red de la
  versión de producción: 18 apariciones antes, 0 ahora. Tampoco salen ya el email del invitado, los
  teléfonos ni el nombre de quien lleva un distintivo repetido.
- **La analítica se encendía sola.** Ahora solo funciona con `VITE_ENABLE_ANALYTICS=true`.
- **Fichajes perdidos antes del 2FA.** La cola salía a los 5 segundos de abrir la app; si el encargado aún
  no había puesto el código, el servidor los rechazaba y se daban por fallidos. Ahora esperan.
- **La app se quedaba fuera de juego.** Una sesión perdida la dejaba congelada; con el token caducado y sin
  señal no abría; un servidor ocupado (429 o 500) borraba la sesión y los datos del móvil. Ahora abre con lo
  guardado (7 días como mucho) y manda lo pendiente cuando vuelve la sesión.
- **El enlace de «olvidé mi contraseña»** dejaba entrar sin poner una nueva. Ahora la pide antes que nada.
- **Cambiar a alguien de huerto o de rol** no llegaba a su móvil hasta cerrar sesión, y podía apuntar cubetas
  en el huerto equivocado.
- **Invitaciones.** El alta depende de un enlace de un solo uso, no de saber el email de otra persona.
- **Móvil compartido.** Las copias de una persona (respuestas de la API, equipo, quién está de permiso) no se
  quedan para la siguiente. El equipo ve «de permiso», no el motivo.
- **La pantalla se congelaba** con 300 personas: cada cubeta en vivo recalculaba toda la plantilla (de 470 ms
  a 21 ms el peor parón) y un lote escaneado se perdía si la app se cerraba en los primeros segundos.
- **Trabajo rechazado** por el servidor se quedaba en un aviso rojo sin salida. Ahora dice qué, de quién y por
  qué, y se puede volver a enviar.
- **Cambio de día con la pantalla abierta.** Las cubetas y horas de ayer se sumaban a las de hoy.
- **Conexión en vivo con mala señal.** Lo que pasaba durante un corte no llegaba nunca hasta recargar. Ahora la
  app se pone al día sola al volver el canal.
- **Chat.** Al cambiar rápido de conversación podían verse los mensajes de una dentro de otra; sin señal, la
  conversación abierta se vaciaba.
- **Bins.** Dos móviles sin señal creaban dos bins con la misma pegatina, y un cambio atrasado deshacía uno más
  nuevo.
- **Logística.** El panel mostraba recogidas que no existían, y pedir una recogida podía no avisar a nadie.
- **Pase de lista sin señal.** Si la señal se iba antes de abrirlo, decía que no había equipo y no se podía
  fichar a nadie.
- **Página.** La CSP cubre también los scripts incrustados, y el paquete que se guarda para trabajar sin señal
  baja de 2.570 a 2.500 KB: nómina, administración y RR. HH. ya no se descargan en los móviles del campo.
- **Festivos en fin de semana.** La semana de pago avisa y dice a quién hay que revisar a mano. La paga no
  cambia hasta que Ibra decida (punto 1 de abajo).

## Vuelta 3 (24 dic 2026)

Comprobado sin encontrar fallos:

- **La paga.** Un cálculo escrito aparte, sin mirar el de la app, da lo mismo en ocho semanas de 70 personas
  (festivos, subida del mínimo del 1 de abril y los dos cambios de hora incluidos): 560 pagas iguales al
  céntimo.
- **La semana cerrada.** Cinco cierres a la vez dan uno solo, y nadie puede cambiarla después: 12 formas de
  intentarlo con 6 roles.
- **Un día de cosecha entero.** 20 móviles, 39 cortes de red y 147 envíos repetidos a propósito: 4.385 cubetas
  escaneadas, 4.385 guardadas, ninguna repetida.
- **Un desastre.** Copia, servidor vacío y vuelta: todas las tablas, permisos y documentos iguales.
- **Una empresa nueva desde cero** llega de la primera cuenta a la primera cubeta pagada.
- **Actualizar con trabajo sin enviar.** Un móvil con la app de `main`, sin señal, con cubetas, un bin, una
  entrada y una salida apuntadas: la app nueva las envía todas, una vez y con su hora.

Arreglado:

- **El día de la actualización**, quien ya estaba de baja con la cuenta abierta quedaba archivado, y sus
  cubetas atrasadas se habrían rechazado.
- **Fichajes parados con buena señal.** Si el sistema cerraba un momento la base del móvil (pasa al volver de
  segundo plano), la cola no volvía a intentarlo sola.
- **Supabase local abierto a la red.** `npm run supabase:local-only` lo deja solo para el propio ordenador, y el
  servidor de desarrollo ya no escucha fuera.
- **Restaurar una copia sobre una base con datos** abría funciones a quien no ha entrado. `backup.sh` ya no
  restaura: se hace con `restore-local.sh`. Además, las copias las podía leer cualquier usuario del ordenador.
- **La app se quedaba cargando para siempre** con un navegador antiguo o una descarga cortada. A los 15 segundos
  explica qué hacer. «Borrar caché y recargar» también funciona.
- **Una app que nunca se cierra** no llegaba a la versión nueva. Ahora lo mira cada hora y cambia cuando la persona
  vuelve tras 5 minutos fuera, nunca con algo a medias.
- **Horas de otro país.** Todas las pruebas pasan también con el móvil en hora de Honolulu (`npm run test:tz`).
- **«No hay nada» cuando no se había podido leer.** Pase de lista, equipo, filas, calidad, almacén, logística, chat,
  mis horas, RR. HH. y nómina decían «sin gente», «sin fichajes» o ponían ceros si fallaba la red. Ahora se
  distinguen cuatro cosas: cargando, no se ha podido leer (con «Reintentar»), copia guardada del móvil (con su hora)
  y vacío de verdad. Una semana que no se pudo calcular ya no enseña 0 $ ni deja cerrarla o exportarla.
- **Cifras inventadas.** «98 % de cumplimiento legal», «95 de 97 trabajadores verificados», «100 % auditado», avisos
  de descanso sin datos de descansos, una previsión sin datos, coordenadas de filas, tendencias siempre a cero. Se
  han quitado o se calculan con datos reales: personas subidas al mínimo, documentos caducados, turnos sin salida.
- **La paga de hoy** del panel y de las fichas usaba solo el mínimo general: ahora cuenta la tarifa del contrato y
  el recargo de festivo, igual que la nómina.
- **Informe semanal.** Horas y coste salían de suponer 8 horas por persona, la meta estaba dividida entre 30, los
  domingos ponía la semana siguiente y la columna de la pegatina traía un código interno.
- **Alertas de fraude.** Cada persona se comparaba con una media que la incluía: en filas de dos o tres personas la
  alerta no podía saltar nunca. Un fallo de lectura ya no dice «sin anomalías».
- **Cerrar sesión en una pestaña** cierra las demás de esa persona en ese aparato, también sin señal, y ya no borra
  la app instalada. Dos pestañas nunca enseñan a personas distintas.
- **Cambiar de huerto sin señal** vaciaba el móvil y volvía al huerto anterior. Ahora no borra nada si el cambio no
  se ha guardado.
- **Navegador que no deja guardar datos:** la app se quedaba en el logotipo. Ahora funciona mientras siga abierta.
- **Contraseña nueva** guardada sin que llegara la respuesta: al reintentar decía «tiene que ser distinta». Y un
  enlace caducado ahora lo explica.
- **Dos personas a la vez.** Aprobar o corregir una hoja que otra persona acaba de cambiar avisa en vez de escribir
  encima; dos altas de la primera empresa a la vez dan una sola.
- **Más de mil personas o cubetas:** las listas se cortaban en mil filas, o repetían filas si entraba algo mientras
  se leían.
- **Reloj del móvil mal puesto:** la primera carga podía saltarse cambios recientes o no volver a leer el perfil.

## Vuelta 4 (24 dic 2026)

71 fallos confirmados por un segundo revisor (repetidos incluidos) en seis áreas: móvil real, oficina con dos personas
a la vez, ficheros y avisos, calendario, límites de entrada y puesta en marcha. Cada arreglo lleva su prueba y lo ha
mirado un tercero.

**Escanear y fichar**

- **Una segunda cubeta de la misma persona en la tanda se perdía** sin decir nada: ahora sale un botón «+1 cubeta».
  Un código que nadie conoce se guarda y se avisa, en vez de desaparecer.
- **Un segundo toque fichaba la salida** justo después de la entrada. El botón descansa un momento, y una salida a
  menos de 10 minutos de la entrada se pregunta.
- **Códigos que solo cambian en mayúsculas o espacios** eran dos personas distintas: ya no se pueden crear.
- **Calidad:** la foto, las notas y la nota de una persona podían quedarse para la siguiente; y una inspección sin
  señal se guardaba con la hora en que llegaba, no con la que se hizo.
- **En la app de Android** el lector nativo, si falla, deja paso a la cámara. Falta probarlo en un móvil de verdad.
- **Cambio de temporada:** el móvil abierto seguía con la vieja, y las filas de hoy podían borrarse al abrir otra.

**Dinero**

- **Corregir una hoja mandaba todos los campos,** así que podía deshacer lo que otra persona acababa de corregir. Hojas,
  precios, ajustes, filas y temporadas mandan solo lo cambiado.
- **«6,50» se leía como 6 $** y 650 $ por cubeta se aceptaba. La coma vale, y hay topes: 100 $ por cubeta y 200 $ la hora.
- **Subir o bajar una tarifa cambiaba días ya trabajados.** Cada día conserva el mínimo y la tarifa con que se trabajó;
  bajar cuenta desde el día siguiente.
- **Los festivos se acababan en 2027.** Hay hasta 2032, y un aviso cuando falten los datos legales de una semana.
- **Cubetas apuntadas mucho después de la salida** se avisan en la nómina. No bloquean el cierre.
- **Los ficheros que se abren en Excel** salían con las tildes rotas.

**Personas y chat**

- **Una persona cambiada de equipo** no llegaba al móvil abierto de su nuevo jefe de equipo. RR. HH. tiene ahora un
  selector de equipo en la ficha.
- **Dos personas de oficina a la vez** se pisaban en contratos y vehículos: ahora se avisa y se vuelve a leer.
- **Un manager podía desvincular a alguien que ya trabaja en otro huerto.** Lo impiden la pantalla y la base.
- **Las alertas de RR. HH.** eran también de gente que ya se fue, y tapaban las que importan.
- **El chat enviado con señal mala** podía salir dos veces o quedarse sin enviar; ahora se reintenta y llega una vez.
- **En un móvil compartido** seguían llegando los avisos de quien lo usó antes. Y ninguno enseña ya el texto de un
  mensaje con la pantalla bloqueada.
- **Fotos y PDF** con el enlace caducado se renuevan solos.

**Pantallas de móvil**

- **Avisos y ventanas** se dibujaban dentro de la pestaña: en una lista larga quedaban fuera de la vista.
- **Terminar un contrato, cerrar la semana o quitar a alguien** se podía hacer con un doble toque en el mismo sitio.
- **El modo oscuro** se activaba solo y dejaba textos ilegibles al sol: ahora solo si se elige.
- **Los errores del servidor** salían en inglés y con códigos: hay una frase en el idioma de cada persona.
- **Buscar** no encontraba «Pérez» al escribir «perez».
- **Las alertas repetían lo mismo cada 5 minutos:** ahora una vez al día.

**Puesta en marcha**

- **La app de Android no podía llamar al servidor** en cuanto estuviera alojado fuera del propio ordenador. En local
  no se ve, porque el Supabase local deja pasar a todos. Las direcciones permitidas son una lista exacta.
- **Guiones viejos** que vaciaban la base o reabrían permisos cerrados: borrados (siguen en el historial de git). Los
  datos de ejemplo se niegan a entrar en una base con cuentas de verdad, y `loadsim/reset.sh` no la borra.
- **El manual hablaba de un «modo simulación» que no existe:** quien practicara así estaba tocando datos reales.
- **Exportar desde la app de Android** decía «descargado» sin guardar nada, y lo apuntaba en el historial de nómina.
  Se arregló, pero un cambio posterior de esa misma vuelta lo deshizo: hoy vuelve a pasar ([P01][lista-pendiente]).
- **Notas de voz en Android:** faltaba declarar el permiso del micrófono. Falta probarlo en un móvil de verdad.
- **Claves subidas por error.** La comprobación de GitHub salía siempre en verde aunque encontrara una. Se han
  mirado todas las ramas: no hay ninguna clave real, solo de demostración y de relleno.

**¿Se darían cuenta las pruebas?** Se metieron fallos a propósito en el código de paga, fichajes y cola. En las
correcciones de horas pasaban sin que nadie avisara 19 de 25; con las pruebas nuevas, 4 de 60.

El último revisor encontró después que **los avisos largos se borraban a los 3 segundos** (ahora duran según lo que hay
que leer) y que **en los móviles más pequeños no se llegaba a todos los botones** al vincular personal.

Sabido y sin arreglar todavía: tocar un aviso de chat no abre esa conversación, y gris claro en pantallas de oficina. Los
textos en inglés que quedaban en la puesta en marcha y en los errores de contratos y documentos se tradujeron en la vuelta 5.

## Vuelta 5

- **Trabajar sin señal con un Supabase propio.** El móvil solo guardaba las listas para usarlas sin señal si la dirección
  terminaba en `supabase.co`. Con el Supabase del propio ordenador no guardaba ninguna.
- **Tarjetas que solo se abrían con el dedo o el ratón.** Con teclado o lector de pantalla no se podía abrir la ficha de
  quien está por debajo del mínimo, los equipos, el mapa de filas ni las alertas. Una prueba impide que vuelva a pasar.
- **Los móviles de campo cargaban los textos de la oficina.** Ahora llegan con esas pantallas: el arranque baja de 279 a
  264 KB en la entrada y de 300 a 286 KB en la del runner. Se han borrado 65 textos que nadie usaba.
- **Las pruebas de navegador podían mandar contraseñas de prueba a tres direcciones web antiguas.** Ya no hay ninguna
  escrita: contra un servidor remoto hay que decir cuál.
- **La prueba del móvil avisa si una pantalla enseña una clave en vez de su texto.**
- **Desvincular a alguien sin señal en un móvil compartido.** Se guardaba sin el nombre de quien lo pidió y lo enviaba la
  siguiente persona que entrase. Ahora espera a su dueño, como todo lo demás.
- **Un precio de 0 $ por cubeta** (huerto que paga por horas) salía como 6,50 $ en el panel cuando faltaba la tabla de
  precios. La nómina lo calculaba bien.
- **El panel de avisos se salía de la pantalla** en móviles de 360 px y no se podía leer.
- **Al cerrar el escáner se perdía el sitio** con teclado o lector de pantalla (error de la vuelta 4).
- **Con dos ventanas abiertas**, cerrarlas en otro orden podía dejar la página de detrás bloqueada o suelta antes de tiempo.
- **Diecisiete ficheros de pruebas no probaban la app:** trece comprobaban una copia de la lógica escrita en la propia prueba y
  cuatro solo miraban los tipos, así que seguían en verde aunque la app se rompiera. Borrados; lo que cubrían ya lo miran otras
  pruebas. Una comprobación impide añadir más. También se han borrado dos cálculos de horas y de semana que ninguna pantalla usaba.
- **Móvil compartido: las cubetas sin enviar de una persona salían a nombre de la siguiente.** El servidor ya aceptaba
  quién las escaneó, pero la app no se lo decía. Ahora salen con la cuenta de quien esté dentro y a nombre de quien las
  escaneó. Si esa cuenta no puede enviarlas (otro huerto, un puesto que no escanea) esperan a su dueño; antes el servidor las
  rechazaba para siempre o se reintentaban sin fin.
  Si la cuenta de quien las escaneó ya no existe, se guardan a nombre de quien las envía: la paga no se pierde.
- **El aviso de «pendiente de enviar» solo contaba cubetas.** Quien fichaba, inspeccionaba o movía bins sin señal no veía
  nada pendiente, ni que algo llevaba horas fallando. Ahora cuenta todo, dice de quién es lo que espera a otra persona y en
  la pantalla de entrada no pone «enviando», porque sin nadie dentro no sale nada.
- **«Todo enviado» podía quedarse en pantalla con una cubeta aún esperando**, y el runner veía cada aviso dos veces.
- **Una cubeta rechazada seguía sumando** en las cifras y en la paga estimada de ese móvil hasta reabrir la app.
- **Entrar cuando el servidor no podía leer la ficha de la persona** la dejaba dentro con la pantalla vacía. Ahora sigue en la
  entrada y pasa sola en cuanto la ficha llega. Una cuenta sin puesto asignado vuelve a la entrada, no a una pantalla vacía.
- **Alta del código de dos pasos en el móvil.** Al salir a la app de códigos la página se recargaba y pedía otra clave: el
  código de la primera ya no valía. Ahora continúa donde se quedó durante 15 minutos. La pantalla del código decía que
  caducaba y ofrecía reenviarlo, y no era verdad; y no tenía forma de salir si la cuenta era otra.
- **Errores al entrar.** Una cuenta cerrada o un fallo desconocido salían en inglés técnico; ahora es una frase sencilla. Sin
  señal, el código correcto salía como «código incorrecto».
- **El selector de huerto no salía en el ordenador** para Administración.
- **La oficina no tenía pruebas de navegador que se ejecutaran.** Ahora comprueban qué puede abrir cada puesto, el cambio de
  huerto, los documentos de RR. HH. y el fichero de la semana de nómina. GitHub las pasa en cada cambio, junto con las del
  móvil compartido y las del alta del código de dos pasos.
- **Cuatro cuentas de demostración no podían entrar** (`tl1`, `tl2`, `runner1` y `runner2`): decía «contraseña incorrecta»
  con la contraseña buena. El ensayo de base nueva entra ahora con las doce. En una base ya creada se arregla volviendo a
  crearla con los datos de demostración.

**Ensayos repetidos con la vuelta 4 dentro:** actualizar una base antigua con datos sucios (38 migraciones en 1,3 s, sin
perder filas); un móvil con la app vieja y trabajo sin enviar (llegó todo); copia y restauración tras un desastre (tablas,
permisos, documento y nómina idénticos); empresa desde cero (6 de 6); y la app en otras zonas horarias (6.874 pruebas).

### Corregir lo que alguien apuntó mal

- **Cubetas a la persona equivocada, o contadas dos veces.** No había forma de arreglarlo desde la app. El manager y un
  administrador tienen «Corregir cubetas»: pasarlas a otra persona, quitarlas de la paga o volver a ponerlas, siempre con un
  motivo y con registro. Cambiarlas por fuera de esa pantalla ya no se puede.
- **Alguien trabajó y nadie lo fichó.** «Añadir un turno que falta», con un motivo; entra sin aprobar.
- **Un día cerrado antes de tiempo.** Un administrador lo reabre con un motivo, nunca dentro de una semana de pago cerrada. Las
  cubetas que se rechazaron por eso se pueden volver a enviar desde el mismo móvil.
- **Un turno de alguien que no vino.** Lo quita un administrador, con un motivo.
- **Nómina no encontraba qué turno le impedía cerrar la semana.** La lista enseña ahora todos los que la bloquean, de cualquier
  día y huerto, y las personas con cubetas y sin turno.
- **El manager no veía a los team leaders, a los runners ni a la gente sin equipo.** Tiene una pantalla con todos: el pase de
  lista de hoy y las hojas de cualquier día.
- **Vincular a alguien al huerto lo fichaba sin que nadie lo pidiera**, y desvincularlo dejaba su turno abierto.
- **Nombre o pegatina mal escritos.** RR. HH. los corrige en la ficha. Cada cubeta es de quien tenía ese código cuando se
  escaneó, aunque llegue días después.
- **Volver a cerrar una semana de pago borraba la versión anterior.** Se guarda, y se ve qué cambió para cada persona.
- **Cambiar el precio de hoy o la variedad de una fila** dice antes a cuántas cubetas afecta.
- **La cubeta se apuntaba en la primera fila asignada, no en la que estaba la persona**, y con dos variedades salía otro precio.
- **El sueldo de quien cobra por horas** salía como «complemento hasta el mínimo». Corregido en la nómina, en su fichero y en las
  cifras del panel; faltan cuatro sitios ([lista][lista-pendiente]).
- **Un fichaje guardado sin señal por el team leader anterior** se perdía si entretanto RR. HH. movía a la persona.
- **Dos altas a la vez** podían quedarse con el mismo código.

### El móvil todo el día en el bolsillo

- **Un mensaje, una foto o una inspección se perdían** si Android cerraba la app mientras se enviaban. Ahora se guardan antes
  de enviarlos.
- **Una foto que no terminaba de subir retenía los fichajes** y todo lo que se apuntaba después.
- **Las cubetas podían esperar hasta cinco minutos con buena señal.** «Enviar ahora», desbloquear el móvil o escanear otra las
  envían ya.
- **El escáner dejaba de leer** si el reloj del móvil se corregía con la cámara abierta, y al cerrarse seguía gastando batería.
- **Cada pegatina abría un motor de sonido y ninguno se cerraba:** 500 lecturas eran 750 MB de memoria.
- **Las fotos del chat se descargaban enteras en cada visita**, y la semana de cubetas del manager, tres veces.
- **El historial de inspecciones salía vacío** aunque hubiera inspecciones.

### Lo que dicen la app y los documentos

- **Los mensajes del servidor llegaban a la pantalla en inglés técnico.** Cada motivo es ahora una frase en el idioma de quien lo
  lee, con quién puede arreglarlo.
- **Una palabra para cada cosa** en español y en francés, sin plurales entre paréntesis; una comprobación impide que vuelvan.
- **El complemento hasta el mínimo se llamaba «sangrado de salarios».** Es dinero que la ley pide añadir.
- **Promesas que la app no cumple** («100 % conforme», «registro inmutable», avisos con sonido en todos los móviles), quitadas.
- **El manual de campo y el guion de la demostración** mandaban a pantallas que no existen. Reescritos; una prueba comprueba que
  cada botón que nombran existe.

### Las pruebas viejas de navegador en escritorio

34 ficheros que nadie ejecutaba. Contra una página vacía, 20 de las 253 pruebas salían en verde: no comprobaban la app. Borradas.
Lo que valía la pena está en las pruebas de oficina, que GitHub pasa en cada cambio. La banda de «instala la app para no perder
datos» ya no sale en ordenadores.

### Al juntar las cuatro partes

Cada parte pasaba sus pruebas por separado. Al leerlas juntas salieron diez fallos, corregidos antes de subirlas:

- **Reabrir el día de otro huerto.** En la página de administración, «Corregir cubetas» y las hojas de horas elegían el huerto
  cada una por su lado. Ahora el huerto es uno para toda la página.
- **Pagar dos veces las cubetas de un ID repetido.** La app mandaba dárselas a nómina para pagarlas a mano, cuando el manager ya
  puede pasarlas a su dueño. Ahora manda al manager.
- **Ocho leves:** cifras de la semana con un minuto de retraso tras una corrección, avisos con el nombre o el motivo de antes, y
  textos que no nombraban la pantalla nueva o prometían de más.

### Parada el 25 de diciembre

Ibra pidió no cambiar más código: hay otra versión en su ordenador y habrá que unir las dos. Lo encontrado después no se ha
arreglado. Está en [la lista de arreglos por zona](2026-12-25-lista-de-arreglos.md), con las 16 pruebas de flujos entre puestos.

La última pasada completa sacó tres archivos de `tests/` y tres pruebas de navegador en rojo, de las que GitHub no ejecuta. Cinco
estaban anticuadas y se han puesto al día. La sexta tiene razón y sigue en rojo: un lector de pantalla puede no leer el código
escaneado. `npm test`: 725 archivos y 7.760 pruebas, ninguna falla.

## Decisiones tomadas por prudencia (Ibra puede cambiarlas)

| Tema | Lo que hace ahora | La otra opción |
|---|---|---|
| Cambios y mensajes sin enviar de otra persona en un móvil compartido | Esperan a que esa persona vuelva a entrar | Enviarlos con quien esté dentro |
| Cubetas sin enviar de otra persona en un móvil compartido | Salen con quien esté dentro, a nombre de quien las escaneó; esperan solo si esa cuenta no puede enviarlas | Que esperen siempre a su dueño (la paga podría llegar tarde) |
| Día cerrado | Solo lo reabre un administrador | Que lo reabra el manager con un motivo |
| Cuentas de administrador | Solo otro administrador las activa o desactiva; siempre queda una activa | — |
| Descanso empezado y no terminado | Resta 30 minutos y lo marca para revisar; se puede corregir | No dejar aprobar hasta corregirlo |
| Trabajar después del fin de contrato | Cobra el mínimo de la empresa esos días | Avisar o no dejar fichar |
| Persona con historial | Se archiva, no se borra | — |
| Hora de un escaneo | No se aceptan cubetas con hora futura; se guarda qué cuenta las subió | — |
| Borrar u ocultar un turno | Solo un administrador; los demás lo corrigen | Que lo borre el manager si no está aprobado |
| Contrato terminado antes de su fecha | Deja de pagar su tarifa al día siguiente de terminarlo | Pagar el preaviso a la tarifa del contrato |
| Descanso cerrado con horas de retraso | Resta lo apuntado (máximo 120 min) y se marca para revisar | Restar 30 minutos |
| Turno de más de 14 horas | Solo cuenta entero si alguien corrige o confirma la salida | — |
| Estadísticas de uso (PostHog) | Apagadas salvo que se enciendan a propósito | Pedir un sí o no a cada persona |
| Permisos de otra persona | El equipo ve «de permiso»; solo RR. HH. ve el tipo y el motivo | Que lo vea también el manager |
| Aviso de privacidad | Se pregunta con señal y se puede dejar para luego | Obligarlo pasados unos días |
| Trabajo apuntado en el huerto anterior | No se pasa al nuevo ni se reenvía solo; se dice a quién avisar | Aceptarlo por el huerto que tenía al escanear |
| Trabajo rechazado | No se puede descartar desde el móvil: puede ser un fichaje | Que lo descarte un manager con motivo |
| Turno abierto desde anoche | Sigue «presente» en el pase de lista hasta 14 horas | Un límite más corto |
| Perder el móvil del 2FA | Un administrador lo restablece desde la app, y queda registrado | — |
| Pegatina de un bin retirado | Escanearla lo devuelve al servicio, vacío | Pedir confirmación |
| Semana de pago cerrándose | Unos segundos en los que los móviles esperan y reintentan | — |
| Precio sin leer | Sale un guion, no 6,50 $ | Enseñar el último conocido con una nota |
| Exportar una semana que no se pudo refrescar | Bloqueado hasta leerla | Dejarlo con un aviso |
| Móvil sin nadie dentro | No recibe avisos hasta que alguien entre | — |
| Previsión de cosecha | Necesita tres días completos | Otro mínimo |
| Segunda cubeta de la misma persona en la tanda | Se pregunta con un botón «+1 cubeta» | Sumarla sola |
| Salida a menos de 10 minutos de la entrada | Pregunta antes | Otro límite |
| Topes de lo escrito a mano | 100 $ por cubeta, 200 $ la hora | Otros topes |
| Subir una tarifa de contrato | Cuenta en las semanas sin cerrar; bajarla, desde el día siguiente | Pedir la fecha de inicio |
| Mínimo de empresa subido tarde | Cuenta desde el 1 de abril de ese año salarial; una errata corregida se queda en los días pasados | Pedir la fecha de inicio |
| Cubetas más de una hora después de la salida | Avisan y dejan cerrar la semana | Obligar a revisarlas |
| Mínimo de la empresa | Lo cambian RR. HH., nómina o un administrador (hoy ninguno tiene la pantalla: [P04][lista-pendiente]) | — |
| Permisos que se solapan | Avisa y deja guardar (puede ser medio día) | Bloquearlo |
| Avisos en un móvil compartido | La siguiente persona empieza con ellos apagados | — |
| Alertas | Una vez al día | Repetirlas cada pocas horas |
| Exportar en la app de Android | Pedir que se use un navegador (hoy no lo hace: [P01][lista-pendiente]) | Guardarlo de forma nativa |
| Peso de una cubeta | 25 kg en todas las pantallas (había tres pesos distintos) | El peso real: **lo tiene que confirmar Ibra** |
| Corregir cubetas ya apuntadas | El manager del huerto o administración, con motivo; nunca con el día o la semana cerrados | Que lo haga también nómina |
| Añadir un turno que falta | Lo hace el team leader con su gente, el manager o administración, con motivo, y entra sin aprobar | Que entre ya aprobado |
| Quién cobra por horas | Lo decide el puesto: team leaders, runners, calidad y logística | Un campo en el contrato |
| Fichar a la gente de otro equipo | Solo el manager o administración | Que pueda también quien lleve otro equipo |
| Vincular o desvincular a alguien del huerto | No lo ficha; para desvincularlo hay que fichar antes su salida | Las dos cosas en un paso |
| Precio cambiado a mitad del día | Vale para todo el día; antes pregunta y dice cuántas cubetas toca | Que valga desde mañana |
| Variedad de una fila corregida | Las cubetas ya recogidas se quedan como estaban | Cambiarlas desde un día |
| Semana de pago cerrada otra vez | Se guarda el cierre anterior y se ve la diferencia por persona; el fichero lleva la semana entera | Un fichero solo con la diferencia |
| Pegatina corregida o dada a otra persona | Cada cubeta es de quien la tenía al escanearla | — |
| Peso de la app | Topes subidos: 2.660 KB para trabajar sin señal y 28 KB por idioma | Dejar fuera de la descarga el informe semanal (58 KB) |

## Necesita una decisión de Ibra

1. **Festivos que caen en fin de semana.** La app usa una sola fecha para todos (la del lunes). La ley
   la separa por persona: quien trabaja normalmente los sábados tiene el festivo el sábado, con 1,5× y un
   día alternativo; los demás, el lunes ([Employment New Zealand][weekend]). El contrato modelo de la app
   dice «Monday to Saturday». Próximo caso: **sábado 26 de diciembre de 2026**; en 2027 hay cinco. Hace
   falta saber los días habituales de cada persona: propongo un campo en el contrato.
2. **Aniversarios regionales** (Otago cae en plena cosecha). Son festivos completos y la app no los
   conoce. Hace falta la región de cada huerto. En Otago el día lo acuerdan empresa y empleados
   ([lista oficial][dates]).
3. **¿Puede alguien escanearse cubetas a sí mismo?** Hoy sí. Queda registrado quién las sube.
4. **Cifrar la cola del móvil.** Hoy el trabajo sin enviar se guarda sin cifrar. Cifrarlo tiene un riesgo: si
   se pierde la clave, se pierden horas y cubetas sin enviar.
5. **Cerrar la sesión sola** tras un tiempo sin uso. No existe (la política de privacidad lo prometía y se ha
   corregido). En el campo obligaría a entrar con señal.
6. **«Confirm email» en Supabase Auth.** Conviene activarlo antes de abrir las invitaciones. Primero hace falta un servidor de correo
   (ver «Antes de desplegar»).
7. **Contraseña olvidada en la app de Android.** El enlace del correo se abre en el navegador, no en la app.
   Hace falta un enlace de app o un código de 6 cifras, y también el servidor de correo.
8. **El aviso de privacidad dice de más.** Cuenta que se recoge la ubicación, y la app no la pide en ningún sitio.
   Es un texto ya aceptado por la gente: cambiarlo es decisión de la empresa.
9. **Condiciones y privacidad sin publicar.** Al dar de alta la empresa hay que aceptar dos documentos y los enlaces
   no los abren. Los textos de `docs/legal/` dicen que están pendientes de abogado, así que no se han publicado.
10. **Horario de trabajo.** La alerta de «cubetas a deshora» usa de 6 a 19 h para todos: con turnos de noche saltaría
    siempre. Cada huerto ya tiene su hora de entrada en los ajustes; la de salida está en la base, pero ninguna pantalla la pide.
11. **Qué queda en la auditoría.** Personas, fichajes, precios, ajustes y cierres del día sí; contratos y cierres de
    nómina no.
12. **Quién puede coger a una persona de otro huerto.** Un manager puede vincularla al suyo, y desde ahí desvincularla.
    La otra opción es que solo lo hagan RR. HH. y administración.
13. **Un modo de prácticas de verdad**, para enseñar la app sin tocar datos reales. Hoy no existe.
14. **Código terminado que no sale en ninguna pantalla:** el control de descansos y de mínimos del servidor
    (`check-compliance`), las claves de API, la exportación para MPI, la exportación de datos y el contrato de trabajo.
    ¿Se conecta a una pantalla o se borra?

## Pendiente

- Lo encontrado y sin arreglar está en [la lista de arreglos][lista-pendiente].
- Hojas antiguas que ya tenían la corrección o el descanso mal puestos: no se reescriben solas.

## Antes de desplegar

- **En el ordenador donde corre Supabase, ya:** `supabase stop`, `npm run supabase:local-only` y
  `supabase start` (los datos se conservan). Supabase se publica por defecto en toda la red local.
- Aplicar las migraciones **antes** de publicar las funciones, y las funciones antes que la app.
- La app nueva necesita `20261224061000` (columnas nuevas de los bins) y `20261224045000` (invitaciones).
- Las invitaciones pendientes necesitan un enlace nuevo; las versiones viejas de la app no pueden dar altas.
- `20261224011000` cierra las cuentas de quien ya estaba de baja (`inactive`): contar cuántas son antes.
- Si se aloja fuera del propio ordenador: poner la dirección de la web en el secreto `ALLOWED_ORIGINS` de las
  funciones. En local no se nota si falta.
- Desplegar también `detect-anomalies` y `20261224070000` antes que la app.
- De la vuelta 4: las migraciones `20261224080000` a `20261224101000`, y después las funciones `calculate-payroll`,
  `check-compliance`, `close-pay-week` y `manage-attendance`, antes que la app.
- Poner un servidor de correo (SMTP) en Supabase Auth. El Supabase del propio ordenador no manda correos: se quedan en su buzón de
  pruebas. Sin él, «¿Olvidaste tu contraseña?» dice que ha enviado un enlace y no le llega a nadie.
- De la vuelta 5: las migraciones `20261224110000` a `20261224124000`, y después las funciones `record-bucket`, `manage-attendance`,
  `close-pay-week`, `calculate-payroll`, `check-compliance` y `api-v1`. Al revés, los móviles guardan las cubetas y no pueden
  enviarlas hasta que la base esté al día.
- Antes de importar la próxima semana de nómina, comprobar que existen «Ordinary Hours» en Xero y «ORDINARY» en PaySauce: quien cobra
  por horas sale ahora con ese concepto.
- El servidor web tiene que mandar `Content-Security-Policy: frame-ancestors 'none'`.
- Quien quiera estadísticas de uso tiene que poner `VITE_ENABLE_ANALYTICS=true`: hasta ahora daba igual.
- `PUSH_TEST_HOST` es solo para pruebas; en producción no se pone.

[lista]: 2026-12-25-lista-de-arreglos.md#los-16-flujos-entre-puestos
[lista-pendiente]: 2026-12-25-lista-de-arreglos.md#encontrado-y-sin-arreglar
[weekend]: https://www.employment.govt.nz/leave-and-holidays/public-holidays/when-a-public-holiday-falls-on-a-weekend
[dates]: https://www.employment.govt.nz/leave-and-holidays/public-holidays/public-holidays-and-anniversary-dates
