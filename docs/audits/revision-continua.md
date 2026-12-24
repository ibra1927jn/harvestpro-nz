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
| Sesión, 2FA y móviles compartidos | 2 | En curso |
| Velocidad con una temporada de datos | 2 | En curso |
| Privacidad y protección de la página | 2 | En curso |
| Uso real por rol en móvil y escritorio | 2 | Pendiente |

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

El detalle de cada arreglo está en el mensaje de su commit y en su prueba.

## Decisiones tomadas por prudencia (Ibra puede cambiarlas)

| Tema | Lo que hace ahora | La otra opción |
|---|---|---|
| Cambios sin enviar de otra persona en un móvil compartido | Esperan a que esa persona vuelva a entrar; las cubetas sí salen | Enviarlos con quien esté dentro |
| Día cerrado | Solo lo reabre un administrador | Que lo reabra el manager con un motivo |
| Cuentas de administrador | Solo otro administrador las activa o desactiva; siempre queda una activa | — |
| Descanso empezado y no terminado | Resta 30 minutos y lo marca para revisar; se puede corregir | No dejar aprobar hasta corregirlo |
| Trabajar después del fin de contrato | Cobra el mínimo de la empresa esos días | Avisar o no dejar fichar |
| Persona con historial | Se archiva, no se borra | — |
| Hora de un escaneo | No se aceptan cubetas con hora futura; se guarda qué cuenta las subió | — |
| Semana de pago cerrándose | Unos segundos en los que los móviles esperan y reintentan | — |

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

## Pendiente

- Invitaciones: enlace con un código de un solo uso (prioridad alta).
- Quien se añade sin señal no se puede fichar hasta que vuelve la señal y se actualiza la lista.
- Hojas antiguas que ya tenían la corrección o el descanso mal puestos: no se reescriben solas.

## Antes de desplegar

- Aplicar las migraciones **antes** de publicar las funciones, y las funciones antes que la app.
- `20261224011000` cierra las cuentas de quien ya estaba de baja (`inactive`): contar cuántas son antes.
- `PUSH_TEST_HOST` es solo para pruebas; en producción no se pone.

[weekend]: https://www.employment.govt.nz/leave-and-holidays/public-holidays/when-a-public-holiday-falls-on-a-weekend
[dates]: https://www.employment.govt.nz/leave-and-holidays/public-holidays/public-holidays-and-anniversary-dates
