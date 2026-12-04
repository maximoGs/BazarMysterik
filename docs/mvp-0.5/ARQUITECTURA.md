# Mysterik MVP 0.5 — Arquitectura

## El hexágono

```mermaid
flowchart LR
  subgraph entrada["Adapters de entrada"]
    HTTP["adapters/http<br/>API JSON + archivos estáticos"]
    SIM["adapters/sim<br/>clientes sintéticos"]
  end
  subgraph nucleo["Núcleo"]
    APP["application<br/>App: execute + consultas"]
    DOM["domain<br/>decisiones y pliegues puros"]
  end
  subgraph salida["Adapters de salida"]
    MEM["adapters/store<br/>memoria"]
    SQL["adapters/store<br/>SQLite"]
    SYS["adapters/system<br/>reloj e ids"]
  end
  WEB["web/<br/>mapa, wallet, tablero"] -->|HTTP| HTTP
  HTTP --> APP
  SIM --> APP
  APP --> DOM
  APP -.->|EventStore| MEM
  APP -.->|EventStore| SQL
  APP -.->|Clock, IdGenerator| SYS
```

Las flechas llenas son llamadas. Las punteadas son puertos: `application` define la interfaz y el adapter
la implementa. Ninguna flecha sale de `domain`.

| Carpeta | Qué vive ahí | Puede importar |
|---|---|---|
| `src/domain` | Tipos del catálogo, eventos, funciones de decisión (`estado + intención → eventos o error`) y pliegues (`eventos → estado`). Todo puro. | Solo `domain` |
| `src/application` | El puerto de entrada `App`, los puertos de salida y `createApp`, que lee el log, decide y guarda. | `domain`, `application` |
| `src/adapters/<nombre>` | Un adapter por carpeta: `http`, `sim`, `store`, `system`. | `domain`, `application`, su propia carpeta y `node:*` |
| `src/seed` | Catálogo de ejemplo. | `domain` |
| `src/*.ts` | Raíces de composición: `main.ts` (servidor) y `simulate.ts`. Son las únicas que conocen adapters concretos. | Todo |
| `web/` | Front estático sin build. Habla con el sistema solo por HTTP. | — |

## Decisiones

**1. El log de eventos es la única fuente de verdad.** No hay tablas de wallets, misiones ni butacas: hay
una lista de hechos en orden, y cada vista se calcula plegándolos. Se eligió porque el producto *es* la
medición: si el estado y las métricas salen de los mismos eventos, no pueden contradecirse. Además deja un
solo puerto de persistencia y hace que el dominio sean funciones puras, fáciles de probar. Se descartó
guardar estado en repositorios y emitir eventos aparte, porque obliga a escribir dos veces y los dos
registros se desalinean.

**2. Leer, decidir y guardar es una sola operación atómica del store.** `EventStore.transact` recibe una
función de decisión pura, le pasa los eventos guardados y agrega lo que devuelve, sin que ningún otro
escritor pueda meterse en el medio. Así dos clientes no pueden quedarse con la misma butaca, con cualquier
adapter y aunque haya más de un proceso. Se descartó el control optimista (comparar un número de versión y
reintentar): medido con el simulador escribiendo sobre la misma base, la mitad de los comandos de un jugador
real terminaban rechazados, y la proporción empeora a medida que el log crece.

**3. TypeScript sobre Node 24, sin dependencias de runtime.** Node ejecuta `.ts` directamente, trae
servidor HTTP, tests y SQLite. Las únicas dependencias son de desarrollo: `typescript` y `@types/node`,
fijadas a versión exacta. Se descartaron Go y Rust porque sumaban un segundo lenguaje al front en
JavaScript sin dar nada que este tamaño necesite.

**4. SQLite para persistir, memoria para probar.** Los dos adapters pasan el mismo test de contrato.
`node:sqlite` todavía se publica como experimental en Node 24: el riesgo queda encerrado en un archivo
detrás del puerto.

**5. Front sin build, sin CDN y sin HTML armado con strings.** Módulos ES nativos, CSS propio y Leaflet
1.9.4 copiado en `web/vendor` con su hash verificado. El servidor manda una Content-Security-Policy que
solo permite recursos propios y las imágenes del mapa.

## Reglas duras

Las verifica `test/architecture.test.ts` o el compilador. Si una falla, el cambio no entra.

| # | Regla | La verifica |
|---|---|---|
| R1 | `domain` importa solo de `domain`. `application`, solo de `domain` y `application`. | test |
| R2 | Un adapter no importa de otro adapter. Solo las raíces de composición conocen adapters concretos. | test |
| R3 | El runtime no lleva paquetes externos. Los imports relativos llevan extensión `.ts`. | test |
| R4 | `domain` y `application` no leen el reloj, el azar, el entorno ni hacen E/S. La hora y los ids entran por `DecisionContext`. | test |
| R5 | `dependencies` vacío. `devDependencies` son `typescript` y `@types/node`, en versión exacta. | test |
| R6 | Ningún archivo `.ts` o `.js` propio supera 300 líneas. | test |
| R7 | El front no usa `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write` ni `eval`. | test |
| R8 | El HTML no lleva scripts, estilos ni handlers inline, ni carga recursos de otro origen. | test |
| R9 | TypeScript estricto y solo sintaxis borrable: sin `enum`, `namespace` ni propiedades de parámetro; los tipos se importan con `import type`. | `tsc` |
| R10 | Las reglas de negocio fallan con `Result`, no con excepciones. Una excepción es siempre un bug. | revisión |
| R11 | Los montos son pesos enteros. | tests del dominio |
| R12 | Un evento publicado no cambia de forma: se agrega un tipo o un campo nuevo. | revisión |
| R13 | El front no decide reglas de negocio: dibuja lo que devuelve la API. | revisión |
| R14 | Toda función de decisión y todo pliegue tiene tests, y no queda ninguna función sin implementar. `npm run check` pasa completo. | test y `npm run check` |
| R15 | Ningún archivo propio lleva caracteres de control o invisibles. | test |

## Deudas conocidas

| Deuda | Efecto hoy | Salida prevista |
|---|---|---|
| Cada comando y cada consulta lee el log completo. | El costo crece con la cantidad total de eventos. | Leer por cliente y mantener proyecciones, detrás del mismo puerto. |
| Hay un solo turno de escritura sobre todo el log. | Los comandos se atienden de a uno. Quien espera su turno no traba al servidor, pero si la espera pasa de 15 segundos el comando falla. Un escritor sin pausa (el simulador con `--pace 0`) acapara el turno: por eso hace una pausa de 5 ms entre comandos. | Un flujo por cliente y otro por sesión de butacas, cada uno con su propio turno. |
| El consumo, la posición y el canje los declara el cliente. | Las métricas se pueden inflar. | Un puerto de validación del local (código, QR o caja). |
| Sin identidad ni permisos. | Quien conoce un id actúa como ese cliente; las métricas son públicas en la red local. | Autenticación en el adapter HTTP. |
| Una sesión de butacas no se renueva ni tiene fecha. | Cuando se llena, la misión que la pide se puede aceptar pero no cumplir. | Sesiones con fecha y cupo, y misiones que se ofrecen solo si se pueden cumplir. |
| Los umbrales de segmentos y la tabla de niveles son inventados. | La clasificación no está calibrada. | Ajustarlos con datos reales. |
| `node:sqlite` es experimental. | Su API puede cambiar entre versiones de Node. | Otro adapter (por ejemplo Postgres) con el mismo contrato. |
