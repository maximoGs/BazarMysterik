# Mysterik MVP 0.5 — API HTTP

El adapter HTTP traduce cada pedido a una llamada del puerto `App` (`src/application/app.ts`). Los cuerpos
son JSON y sus formas son los tipos de TypeScript que se nombran en cada fila.

## Rutas

| Método | Ruta | Llama a | Respuesta 200 |
|---|---|---|---|
| GET | `/health` | — | `{ "ok": true }` |
| GET | `/api/catalog` | `app.catalog()` | `Catalog` |
| GET | `/api/players/:customerId` | `app.player(id)` | `PlayerView` |
| GET | `/api/sessions/:sessionId/seats` | `app.seats(id)` | `SeatView` |
| POST | `/api/commands` | `app.execute(command)` | `CommandOutcome` |
| GET | `/api/metrics/funnel?category=&from=&to=` | `app.funnel(filter)` | `FunnelReport` |
| GET | `/api/metrics/segments` | `app.segments()` | `SegmentsReport` |
| GET, HEAD | cualquier otra | archivos de `web/` (`/` sirve `index.html`) | el archivo |

El cuerpo de `POST /api/commands` es un `Command`: un objeto con `type` y los campos de ese tipo. Ejemplos:

```json
{ "type": "registerCustomer", "name": "Agus" }
{ "type": "acceptMission", "customerId": "c_9f2…", "missionId": "la-previa" }
{ "type": "reportPosition", "customerId": "c_9f2…", "position": { "lat": -32.8897, "lng": -68.8445 } }
{ "type": "reserveSeats", "customerId": "c_9f2…", "sessionId": "upstairs-sabado", "seatIds": ["A1", "A2"] }
```

En `/api/metrics/funnel`, `from` y `to` son epoch ms y pasan a `FunnelFilter.fromMs` y `toMs`.

## Lo que el front tiene que hacer

- **Latido de posición.** Mientras `PlayerView.missions.active` no sea null, manda `reportPosition` cada
  3 segundos o menos, se mueva o no el jugador. Las esperas solo avanzan cuando llega una posición: la
  primera dentro del radio las arranca y una posterior, ya cumplido el tiempo, las termina. Si esa posición
  llega más de 10 segundos después de cumplido el tiempo, la espera vuelve a empezar: hay que seguir reportando.
- **Detalle de misión.** Manda `viewMission` cada vez que el jugador abre el detalle de una misión.
- **Nada de reglas.** Qué misiones están bloqueadas viene en `PlayerView.lockedMissionIds`; cuántas butacas
  admite una reserva, en `SeatView.maxSeats`; el orden sugerido, en `PlayerView.recommendedMissionIds`.
  Si una acción no se puede, el front la manda igual y muestra el `message` del error.

## Errores

Toda respuesta que no sea 2xx tiene este cuerpo:

```json
{ "error": { "code": "seat_taken", "message": "La butaca A1 ya está reservada." } }
```

| Estado | `code` | Cuándo |
|---|---|---|
| 400 | `invalid_request` | JSON mal formado, `type` desconocido, campo faltante, de otro tipo o fuera de los límites, parámetro de consulta inválido |
| 404 | `customer_not_found`, `mission_not_found`, `item_not_found`, `session_not_found`, `benefit_not_found`, `grant_not_found` | El id no existe |
| 404 | `not_found` | Ruta o archivo inexistente |
| 405 | `method_not_allowed` | Método no admitido en esa ruta |
| 413 | `payload_too_large` | Cuerpo de más de 16 KB |
| 415 | `unsupported_media_type` | `POST` sin `content-type: application/json` |
| 421 | `misdirected_request` | La cabecera `Host` falta o no nombra a este servidor |
| 422 | cualquier otro `DomainErrorCode` | Una regla de negocio rechazó el comando |
| 500 | `internal_error` | Excepción no prevista. El mensaje no revela detalles |

## Límites que valida el adapter

El adapter rechaza con 400 lo que no tiene la forma de un `Command`. Las reglas de negocio las decide el dominio.

| Campo | Límite |
|---|---|
| `customerId`, `missionId`, `itemId`, `sessionId`, `benefitId`, `grantId` | string de 1 a 64 caracteres, solo `A-Z a-z 0-9 : _ -` |
| `name` | string de hasta 200 caracteres (el dominio le saca los caracteres que no se ven, lo recorta, y exige de 1 a 40 con alguna letra, número o emoji) |
| `position.lat`, `position.lng` | números finitos, entre -90 y 90, y entre -180 y 180 |
| `seatIds` | array de hasta 20 strings de 1 a 8 caracteres (el dominio decide cantidad y repetidos) |
| `category` (consulta) | una de las `CATEGORIES` |
| `from`, `to` (consulta) | enteros mayores o iguales a 0 |

Los campos que el `Command` no define se ignoran.

## Cabeceras

Todas las respuestas llevan:

```
Content-Security-Policy: default-src 'self'; img-src 'self' data: https://tile.openstreetmap.org; style-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
```

Las de `/api` y `/health` suman `Cache-Control: no-store`. Los archivos estáticos, `Cache-Control: no-cache`.

## Cabecera `Host`

El servidor no pide credenciales y confía en que solo lo alcanza la máquina local. Para que una página web
ajena no pueda hablarle haciéndose pasar por local (DNS rebinding), antes de cualquier otra cosa compara el
nombre de la cabecera `Host`, sin el puerto y sin distinguir mayúsculas, con una lista de nombres admitidos:
`localhost`, `127.0.0.1` y `[::1]`, más el valor de `HOST` si es otro y los de `ALLOWED_HOSTS`. Lo que no
coincide recibe 421.

## Archivos estáticos

Solo se sirven archivos que quedan dentro de la carpeta `web/`. Primero se decide con la ruta como texto,
sin tocar el disco ni la red; después se resuelven los enlaces simbólicos y se vuelve a comprobar. Un pedido
que intenta salir de ahí, o cuya ruta contiene `:` o empieza con `//`, responde 404. El tipo de contenido sale de la extensión: `.html`, `.js`, `.css`,
`.json`, `.png`, `.svg`, `.ico`, `.webmanifest`.

## Configuración

| Variable | Por defecto | Efecto |
|---|---|---|
| `HOST` | `127.0.0.1` | Interfaz donde escucha |
| `PORT` | `4321` | Puerto |
| `MYSTERIK_DB` | `data/mysterik.db` | Archivo SQLite. Con `:memory:` usa el store en memoria y no persiste |
| `ALLOWED_HOSTS` | vacío | Nombres de host extra que se admiten en la cabecera `Host`, separados por coma y sin puerto. Hace falta cuando el servidor queda detrás de un proxy o túnel con nombre público |
