# Mysterik MVP 0.5 — Especificación

## Qué es

Una wallet de beneficios que se juega sobre el mapa de Mendoza. El cliente ve la ciudad como el mapa
de un videojuego de mundo abierto, acepta **misiones** (ir a una plaza y esperar la Trafic, comprar un
cubierto, elegir butacas) y, al cumplirlas, gana puntos, experiencia y **beneficios** que quedan en su
wallet. Cada paso deja un evento, y con esos eventos el negocio mide el **embudo de consumo** y
**clasifica a los clientes** según cuánto y qué consumen.

## Pedido original e interpretación

| Pedido | Cómo se resolvió |
|---|---|
| Embudo de consumo con métricas | Cinco etapas (registro → descubrimiento → intención → visita → consumo) calculadas sobre el log de eventos, con conversión entre etapas, ticket promedio, consumo por categoría y uso de los beneficios (otorgados, canjeados y clientes que canjearon). Cada cliente cuenta hasta la etapa más avanzada de la que hay evidencia. |
| Clasificar clientes | Seis segmentos (nuevo, explorador, ocasional, habitué, vip, dormido) por frecuencia y gasto recientes y por actividad reciente, más preferencias por categoría. |
| Wallet de beneficios, centralizar beneficios | Una wallet por cliente con puntos, nivel y beneficios de todos los lugares; los beneficios se ganan en misiones o se reclaman con puntos, y se canjean una vez. |
| Según preferencias | Las misiones se ordenan para cada cliente según las categorías en las que más gasta. |
| Mapa de GTA pero de Mendoza | Mapa real de Mendoza con estética de videojuego: marcas de misión, radar, objetivo en pantalla, cartel de misión superada. |
| Misiones: comprar un cubierto | Objetivo `purchase`: comprar un ítem en un lugar. Se interpretó "cibiero" como **cubierto** (un lugar en la mesa de un menú). |
| Ir a una plaza y esperar la Trafic | Objetivos `arrive` y `wait`: llegar a un punto y quedarse dentro del radio un tiempo. Se interpretó "trafic" como la **Trafic**, la combi de traslado. |
| Elegir butacas como en el cine | Objetivo `reserve_seats`: plano de butacas por sesión, con ocupación en vivo y sin doble reserva. |
| Arquitectura hexagonal mínima, tecnologías estándar | Ver `ARQUITECTURA.md`. |

## Alcance

Entra en el MVP 0.5:

1. Registrar un cliente con un nombre (sin contraseña).
2. Ver el mapa, las misiones y aceptar una. Hay una sola misión activa a la vez y cada misión se completa
   una sola vez; una misión abandonada se puede volver a aceptar.
3. Mover al jugador por el mapa y cumplir objetivos de llegada y de espera. La demo es con movimiento
   simulado (clic en el mapa o teclado). El GPS del dispositivo es opcional y el navegador solo lo habilita
   en `localhost` o bajo HTTPS: para probarlo caminando con un celular hace falta publicar el servidor detrás
   de un proxy HTTPS y sumar su nombre público en `ALLOWED_HOSTS`.
4. Comprar ítems y reservar butacas, dentro o fuera de una misión.
5. Ganar puntos y experiencia, subir de nivel y desbloquear misiones.
6. Reclamar beneficios con puntos y canjearlos.
7. Ver el embudo, el consumo por categoría y los segmentos en un tablero.
8. Generar clientes sintéticos para que el tablero tenga datos.

Queda afuera, a propósito:

- **Pagos reales.** Comprar es apretar un botón: no se cobra nada.
- **Validación del local.** Hoy el cliente declara su compra, su posición y su canje. Sin un código, QR o
  confirmación del lugar, el consumo medido es el que el cliente dice. Es el primer hueco a cerrar antes de
  usar las métricas para decidir.
- **Identidad.** No hay login. El id del cliente vive en el navegador y quien lo tiene actúa como ese cliente.
- **Permisos.** El tablero y las métricas no piden credenciales. El servidor escucha solo en la máquina local.
- **Escala.** Un solo servidor. El simulador puede escribir a la vez sobre la misma base, pero todos los
  comandos pasan por un único turno de escritura y cada uno relee el log entero. El camino para escalar
  está en `ARQUITECTURA.md`.
- Fechas y cupos reales de las sesiones, vencimiento de beneficios, misiones repetibles, modo sin conexión,
  varios idiomas y notificaciones.

Los datos del catálogo (precios, recompensas, butacas, beneficios) son de ejemplo. Ningún lugar los confirmó.

## Glosario

| Término | Significado | En el código |
|---|---|---|
| Cliente / jugador | La persona que usa la wallet. | `customerId` |
| Lugar | Un punto del mapa: bodega, bar, rooftop, fiesta o plaza. | `Venue` |
| Categoría | Tipo de consumo: bodega, fiesta, rooftop, bar, plaza. | `Category` |
| Misión | Secuencia ordenada de objetivos con una recompensa. | `Mission` |
| Objetivo | Un paso de la misión: llegar, esperar, comprar o reservar butacas. | `Objective` |
| Disparador | Algo que pasó en el mundo y puede cumplir un objetivo: una posición, una compra, una reserva. | `Trigger` |
| Ítem | Algo que se compra en un lugar, como un cubierto o una pinta. | `Item` |
| Sesión | Función o turno de un lugar con butacas numeradas. | `SeatSession` |
| Puntos | Saldo de la wallet. Se ganan con misiones y compras y se gastan en beneficios. | `Wallet.points` |
| Experiencia (XP) y nivel | Progreso del jugador. Solo se gana con misiones y desbloquea misiones. | `Wallet.xp`, `LevelInfo` |
| Beneficio | Una ventaja del catálogo, como un 2x1. | `Benefit` |
| Otorgamiento | Un beneficio concreto en la wallet de un cliente. | `Grant` |
| Reclamar | Pagar puntos para sumar un beneficio a la wallet. | `claimBenefit` |
| Canjear | Usar un beneficio de la wallet en el lugar. Una sola vez. | `redeemBenefit` |
| Evento | Un hecho ya ocurrido, guardado en orden y nunca modificado. | `DomainEvent` |
| Embudo | Cuántos clientes llegan a cada etapa del recorrido de consumo. Llegar a una etapa implica haber pasado por las anteriores. | `FunnelReport` |
| Segmento | Grupo al que pertenece un cliente según su consumo y su actividad recientes. | `Segment` |

## Criterios de aceptación

El MVP está completo cuando todo esto se puede comprobar:

1. `npm run check` termina sin errores: tipos, reglas de arquitectura y tests.
2. `npm start` levanta el servidor y `http://127.0.0.1:4321` muestra el mapa con las cinco misiones.
3. Un jugador nuevo completa "La Previa": acepta, llega a la plaza, espera 20 segundos sin salir y recibe
   60 XP, 10 puntos y el beneficio de la Trafic.
4. Salir del radio durante la espera la reinicia. Dejar de reportar la posición también: el reporte que
   cumple la espera tiene que llegar dentro de los 10 segundos siguientes al plazo.
5. Una misión de nivel 2 aparece bloqueada con nivel 1 y se desbloquea al llegar a 100 XP.
6. Dos clientes no pueden reservar la misma butaca: el segundo recibe `seat_taken`.
7. Reclamar un beneficio sin puntos suficientes devuelve `insufficient_points` y el saldo no cambia.
8. Canjear dos veces el mismo beneficio devuelve `grant_already_redeemed`.
9. El tablero muestra el embudo con cantidades que nunca crecen de una etapa a la siguiente, la última
   etapa coincide con los clientes distintos que compraron, y se ven los canjes y los segmentos.
10. `npm run simulate` carga clientes sintéticos y el tablero refleja el cambio.
11. Los datos sobreviven a reiniciar el servidor.
