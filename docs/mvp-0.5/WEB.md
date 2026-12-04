# Mysterik MVP 0.5 — Front

Dos páginas estáticas servidas por el mismo servidor: el **juego** (`/`) y el **tablero** (`/admin.html`).
Hablan con el sistema solo por la API de `API.md`, usando `web/js/api.js`.

## Reglas del front

1. Módulos ES nativos, sin build: `<script type="module" src="…">`. Solo archivos `.js`, de hasta 300 líneas.
2. Nada de HTML armado con strings. Los nodos se crean con `el()` de `web/js/dom.js` y el texto entra como
   texto. Vale también para Leaflet: el `html` de un `divIcon` y el contenido de un popup o tooltip son
   nodos, nunca strings.
3. El HTML no lleva `<script>` ni `<style>` inline, ni atributos `style` u `on*`. Los tamaños dinámicos se
   ponen con `node.style.setProperty(...)`. El servidor manda una Content-Security-Policy que bloquea lo demás.
4. Ningún pedido a otro origen, salvo las imágenes del mapa: `https://tile.openstreetmap.org/{z}/{x}/{y}.png`,
   con la atribución "© OpenStreetMap" visible y enlazada a `https://www.openstreetmap.org/copyright`.
5. Leaflet 1.9.4 está en `web/vendor/leaflet/`. Se carga con `<link rel="stylesheet" href="vendor/leaflet/leaflet.css">`
   y `<script src="vendor/leaflet/leaflet.js"></script>` (script clásico, deja el global `L`) antes del módulo.
6. El front no decide reglas de negocio: dibuja lo que devuelve la API. Qué está bloqueado, cuántas butacas
   admite una reserva y el orden sugerido vienen en las vistas. Si el servidor rechaza una acción, se muestra
   el `message` del error.
7. Lo único que se guarda en el navegador es el id del jugador, en `localStorage` bajo `mysterik.customerId`,
   siempre dentro de `try/catch`. Si el servidor responde `customer_not_found` para ese id, se borra y se
   vuelve al registro.
8. Textos en español rioplatense. Colores, fuentes y espaciados salen de `web/css/tokens.css`.
9. Accesible: las acciones son `<button>`, los campos tienen `<label>`, los modales llevan `role="dialog"` y
   `aria-modal="true"`, se cierran con Escape y devuelven el foco. No se bloquea el zoom del navegador.
10. Estética de mapa de videojuego de mundo abierto: mapa oscuro y desaturado, marcas de colores, texto del
    objetivo en dorado con borde negro, puntos en verde, estrellas de nivel, cartel de misión superada. Es
    inspiración: no se usan nombres, logos, tipografías ni imágenes de ningún videojuego.

## El juego (`web/index.html`)

### Archivos y dueños

| Ticket | Archivos |
|---|---|
| T6a | `web/index.html`, `web/css/game.css`, `web/js/game/*.js` (punto de entrada: `web/js/game/main.js`) |
| T6b | `web/css/panels.css`, `web/js/game/panels/*.js` |

`index.html` enlaza `css/tokens.css`, `vendor/leaflet/leaflet.css`, `css/game.css` y `css/panels.css`, y trae
dos contenedores vacíos que usan los paneles: `<aside id="wallet-panel">` y `<div id="modal-root">`.

### Contrato entre el juego (T6a) y los paneles (T6b)

El juego construye un contexto y se lo pasa a los paneles:

```js
/**
 * @typedef {Object} GameContext
 * @property {object} catalog       Catalog, cargado una vez al iniciar.
 * @property {() => object} getPlayer   Última PlayerView conocida.
 * @property {(command: object) => Promise<object|null>} execute
 *   Completa `customerId`, llama a api.execute, guarda `outcome.player`, avisa a los suscriptores y devuelve
 *   el CommandOutcome. Ante un error muestra un toast con su mensaje y devuelve null. Nunca rechaza.
 * @property {(listener: (player: object) => void) => (() => void)} subscribe
 *   Llama a `listener` en el momento y después de cada cambio de PlayerView. Devuelve cómo desuscribirse.
 * @property {(message: string, kind?: 'info'|'ok'|'error') => void} toast
 */
```

Los paneles exportan exactamente esto:

```js
// web/js/game/panels/wallet.js
export function mountWallet(container, ctx) {}   // dibuja la wallet dentro de `container` y se suscribe

// web/js/game/panels/venue.js
export function openVenue(venueId, ctx) {}       // abre el modal del lugar dentro de #modal-root

// web/js/game/panels/seats.js
export function openSeatPicker(sessionId, ctx) {} // abre el modal de butacas dentro de #modal-root
```

El juego llama a `mountWallet(document.getElementById('wallet-panel'), ctx)` una vez al iniciar, y a
`openVenue(venueId, ctx)` cuando el jugador llega a un lugar después de tocar su marca, o cuando toca el
botón del objetivo en curso.

### Pantalla del juego (T6a)

1. **Registro.** Sin id guardado, una tarjeta sobre el mapa pide el nombre y manda `registerCustomer`.
2. **Mapa.** Ocupa toda la ventana. Centro inicial en Plaza Independencia, zoom 15. Las imágenes del mapa
   se oscurecen y desaturan con un filtro CSS sobre `.leaflet-tile-pane`.
3. **Marcas.** Una por lugar, con el color de su categoría. Las que tienen una misión disponible se
   distinguen. El objetivo en curso se marca en dorado, con un círculo del radio del objetivo si es de
   llegada o de espera.
4. **Jugador.** Una marca propia. Se mueve con un clic en el mapa (viaja en línea recta y cualquier viaje
   tarda 3 segundos o menos). Tocar la marca de un lugar hace viajar al jugador hasta ese lugar y, al
   llegar, abre su panel: es la forma normal de cumplir un objetivo de llegada. También se mueve
   con las flechas o WASD (unos 25 metros por pulsación). Un botón "Usar mi GPS"
   alimenta la misma posición con `navigator.geolocation.watchPosition`; no se muestra si el navegador no
   tiene geolocalización.
5. **Latido.** Con misión activa, manda `reportPosition` cada 2 segundos y al terminar cada viaje.
6. **Misiones.** Un panel lista las misiones en el orden de `recommendedMissionIds`, con título, categoría,
   recompensa y estado: disponible, bloqueada (según `lockedMissionIds`), activa o completada. Abrir una
   manda `viewMission` y muestra el relato, los objetivos y el botón "Aceptar misión". La activa tiene
   "Abandonar misión".
7. **Objetivo en pantalla.** Abajo, al centro, el `hint` del objetivo en curso. En una espera se suma la
   cuenta regresiva, calculada con `waitStartedAt`, los `seconds` del objetivo y la hora del servidor
   (`PlayerView.now`). Si el objetivo es comprar o reservar butacas, un botón abre el lugar que corresponde.
8. **Wallet a la vista.** Arriba a la derecha: puntos, estrellas de nivel, título del nivel y barra de XP
   hasta `nextLevelXp`.
9. **Radar.** Abajo a la izquierda, un mapa chico y circular, no interactivo, centrado en el jugador.
10. **Misión superada.** Cuando un comando devuelve un evento `MissionCompleted`, un cartel muestra el
    título y la recompensa durante unos 4 segundos. Si subió el nivel, se avisa.
11. **Varios.** Toasts para avisos y errores, un enlace al tablero y un botón "Jugador nuevo" que, tras
    confirmar, borra el id guardado.

### Paneles (T6b)

- **Wallet** (`#wallet-panel`): nombre, puntos y nivel; "Mis beneficios" con cada otorgamiento, su lugar y
  su estado (disponible, con botón "Canjear" y confirmación; o canjeado, con la fecha); "Catálogo de
  beneficios" con costo y botón "Reclamar" para los que tienen `costPoints`, y la leyenda "Se gana en una
  misión" para los que no; "Tu perfil" con el segmento y las preferencias por categoría.
- **Lugar**: nombre, categoría y descripción; los ítems con precio y botón "Comprar", con la aclaración de
  que la compra es simulada y no se cobra nada; las sesiones del lugar con un botón "Elegir butacas".
- **Butacas**: como una sala de cine. Arriba el escenario, abajo las filas con su letra. Colores distintos
  para VIP y general, y las ocupadas deshabilitadas. Tocar una butaca la marca o desmarca, hasta
  `SeatView.maxSeats`. Se muestra el total y un botón "Reservar". Si el servidor responde `seat_taken`, se
  recarga el plano y se avisa.

## El tablero (`web/admin.html`, T7)

Archivos: `web/admin.html`, `web/css/admin.css`, `web/js/admin/*.js`.

1. **Encabezado** con enlace al juego, botón "Actualizar" y actualización automática cada 10 segundos.
2. **Filtros**: categoría (todas o una) y período (todo, últimos 7 días, últimos 30 días).
3. **Indicadores**: clientes registrados (rotulado como acumulado cuando hay un período elegido), compras,
   consumo total, ticket promedio y uso de beneficios (otorgados, canjeados y clientes que canjearon).
4. **Embudo**: una barra horizontal por etapa, de ancho proporcional a la primera, con la cantidad de
   clientes y la conversión respecto de la etapa anterior. Nombres: Registro, Descubrimiento, Intención,
   Visita, Consumo. Cada cliente cuenta hasta su etapa más avanzada. Con un período elegido, la primera
   barra son los clientes registrados hasta el fin del período, y se rotula como acumulado.
5. **Consumo por categoría**: barras por monto.
6. **Segmentos**: los seis, con cantidad, porción y gasto en la ventana, y los umbrales que vienen en `rules`.
7. **Clientes**: tabla con nombre, segmento, compras, gasto histórico, gasto en la ventana, días desde la
   última compra, días sin actividad, categoría preferida y etapa más profunda. Hasta 50 filas.
8. **Sin datos**: un mensaje que invita a jugar una misión o a correr `npm run simulate`.
