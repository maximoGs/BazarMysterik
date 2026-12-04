# Mysterik MVP 0.5 — Grafo de implementación

Cada nodo es un ticket con archivos propios. Una flecha `A --> B` dice que B no empieza hasta que A
terminó y pasó su verificación. Los tickets de una misma ola no comparten archivos y corren en paralelo.

```mermaid
flowchart TD
  T0["T0 · Contrato, esqueleto y reglas<br/>orquestador"] --> A0{"A0 · Auditoría de diseño<br/>Opus"}
  A0 --> T1["T1 · Dominio: misiones<br/>Sonnet"]
  A0 --> T2["T2 · Dominio: wallet y butacas<br/>Sonnet"]
  A0 --> T3["T3 · Dominio: embudo y segmentos<br/>Sonnet"]
  A0 --> T4["T4 · Adapter: event store<br/>Sonnet"]
  A0 --> T5["T5 · Adapter: HTTP<br/>Sonnet"]
  A0 --> T6a["T6a · Web: mapa y HUD<br/>Sonnet"]
  A0 --> T6b["T6b · Web: wallet, lugar y butacas<br/>Sonnet"]
  A0 --> T7["T7 · Web: tablero<br/>Sonnet"]
  T1 --> T8["T8 · Aplicación y servidor<br/>Sonnet"]
  T2 --> T8
  T3 --> T8
  T4 --> T8
  T5 --> T8
  T8 --> T9["T9 · Simulador y prueba de punta a punta<br/>Sonnet"]
  T8 --> N["N · Prueba en el navegador<br/>orquestador"]
  T6a --> N
  T6b --> N
  T7 --> N
  T9 --> A1{"A1 · Auditoría: núcleo<br/>Opus"}
  T9 --> A2{"A2 · Auditoría: bordes y front<br/>Opus"}
  N --> A2
  A1 --> F["F · Correcciones<br/>Sonnet"]
  A2 --> F
  F --> V["V · Verificación final<br/>orquestador"]
```

## Tickets

| Ticket | Ola | Modelo | Archivos propios | Verificación de salida |
|---|---|---|---|---|
| T0 Contrato | 0 | orquestador | `src/domain/{result,errors,catalog,events,customers}.ts`, firmas de los demás módulos del dominio, `src/application/{ports,app}.ts`, `src/seed/`, `test/{architecture,seed}.test.ts`, `web/js/{api,dom}.js`, `web/css/tokens.css`, `web/vendor/`, `docs/mvp-0.5/` | `npm run check` |
| A0 Auditoría de diseño | 0 | Opus | ninguno (solo lectura) | Informe con bloqueos del contrato |
| T1 Dominio: misiones | 1 | Sonnet | `src/domain/geo.ts`, `src/domain/missions.ts`, `src/domain/geo*.test.ts`, `src/domain/missions*.test.ts` | `npm run check` |
| T2 Dominio: wallet y butacas | 1 | Sonnet | `src/domain/{wallet,purchases,seating}.ts` y sus `*.test.ts` | `npm run check` |
| T3 Dominio: embudo y segmentos | 1 | Sonnet | `src/domain/{funnel,segments}.ts` y sus `*.test.ts` | `npm run check` |
| T4 Adapter: event store | 1 | Sonnet | `src/adapters/store/`, `src/adapters/system/` | `npm run check` |
| T5 Adapter: HTTP | 1 | Sonnet | `src/adapters/http/` | `npm run check` |
| T6a Web: mapa y HUD | 1 | Sonnet | `web/index.html`, `web/css/game.css`, `web/js/game/*.js` | Reglas R6 a R8 y sintaxis |
| T6b Web: wallet, lugar y butacas | 1 | Sonnet | `web/css/panels.css`, `web/js/game/panels/*.js` | Reglas R6 a R8 y sintaxis |
| T7 Web: tablero | 1 | Sonnet | `web/admin.html`, `web/css/admin.css`, `web/js/admin/*.js` | Reglas R6 a R8 y sintaxis |
| T8 Aplicación y servidor | 2 | Sonnet | archivos nuevos de `src/application/` (no `ports.ts` ni `app.ts`), `test/application/`, `src/main.ts` | `npm run check` y el servidor responde |
| T9 Simulador y punta a punta | 3 | Sonnet | `src/adapters/sim/`, `src/simulate.ts`, `test/e2e*.test.ts` | `npm run check` y `npm run simulate` |
| N Prueba en el navegador | 3 | orquestador | ninguno | Completar "La Previa" en el juego y ver el tablero |
| A1 Auditoría: núcleo | 4 | Opus | ninguno | Hallazgos con archivo y línea |
| A2 Auditoría: bordes y front | 4 | Opus | ninguno | Hallazgos con archivo y línea |
| F Correcciones | 5 | Sonnet | los archivos de cada hallazgo confirmado | `npm run check` |
| V Verificación final | 6 | orquestador | ninguno | Los criterios de aceptación de `SPEC.md` |

## Exportaciones que un ticket le debe a otro

Los tickets de una ola no se ven entre sí. Estas firmas son el acuerdo:

| Archivo | Exporta | Lo usa |
|---|---|---|
| `src/adapters/store/memory-event-store.ts` | `createMemoryEventStore(): EventStore` | T8, T9 |
| `src/adapters/store/sqlite-event-store.ts` | `openSqliteEventStore(path: string): EventStore & { close(): void }` | T8, T9 |
| `src/adapters/system/clock.ts` | `systemClock: Clock` | T8 |
| `src/adapters/system/ids.ts` | `randomIds: IdGenerator` | T8, T9 |
| `src/adapters/http/server.ts` | `createHttpServer(app: App, options: { webRoot: string; allowedHosts?: readonly string[] }): Server` (el `Server` de `node:http`, sin escuchar todavía) | T8, T9 |
| `src/application/create-app.ts` | `createApp(deps: AppDeps): App` | T9 |
| `web/js/game/panels/*.js` | lo que dice `WEB.md` | T6a |

## Reglas para quien implementa un ticket

1. Tocás solo los archivos propios de tu ticket. Si otro archivo necesita un cambio, no lo hacés: lo informás.
2. El contrato no se toca: tipos y firmas exportadas de `src/domain`, `src/application/ports.ts` y
   `src/application/app.ts`, y los comentarios que describen cada regla. Si el contrato está mal o no
   alcanza, parás y lo informás con el caso concreto.
3. Cada regla escrita en el comentario de una función tiene al menos un test que la prueba, con el nombre
   de la regla en español. Primero el test que falla, después el código.
4. Cumplís las reglas duras de `ARQUITECTURA.md`. `npm run check` tiene que pasar entero antes de avisar que terminaste.
5. No instalás paquetes, no cambiás `package.json` ni `tsconfig.json`, no hacés commits ni tocás git.
6. No dejás `TODO`, código comentado ni funciones sin implementar.
7. Al terminar informás: qué archivos escribiste, la salida de `npm run check`, y qué dudas o desvíos hubo.

## Cómo se ejecutó

El grafo de arriba es el plan. Esto es lo que pasó, en orden. Las correcciones fueron más de una ola porque
cada auditoría encontró cosas distintas, y dos de ellas obligaron a cambiar el contrato.

```mermaid
flowchart TD
  T0["T0 · Contrato"] --> A0{"A0 · Auditoría de diseño · Opus"}
  A0 --> O1["Ola 1 · T1 a T7 · ocho agentes Sonnet en paralelo"]
  O1 --> T8["T8 · Aplicación y servidor · Sonnet"]
  T8 --> T9["T9 · Simulador y punta a punta · Sonnet"]
  T8 --> N["N · Prueba en el navegador · orquestador"]
  N --> FW["FW · Nueve defectos de front · Sonnet"]
  T9 --> A1{"A1 · Auditoría del núcleo · Opus"}
  FW --> A2{"A2 · Auditoría de bordes y front · Opus"}
  A1 --> F1["F1 · Embudo, segmentos y esperas · Sonnet"]
  F1 --> F3["F3 · Decisión atómica en el store · Sonnet"]
  A2 --> F4["F4 · Adapter HTTP · Sonnet"]
  A2 --> F2["F2 · Front · Sonnet"]
  F3 --> F4
  F3 --> F2
  F4 --> A3{"A3 · Auditoría de cierre · Opus"}
  F2 --> A3
  A3 --> F5["F5 · Correcciones de cierre · Sonnet"]
  F5 --> V["V · Verificación final · orquestador"]
```

## Qué encontró cada auditoría

| Auditoría | Hallazgos | Los más importantes | Dónde se resolvieron |
|---|---|---|---|
| A0, diseño del contrato, antes de implementar | 2 bloqueos, 8 mejoras y 2 notas | Las esperas solo avanzaban si el front reenviaba la posición, y nada lo obligaba. El embudo dependía de un evento que el front podía no mandar nunca. | En el contrato, antes de repartir tickets |
| N, prueba en un navegador real | 9 defectos de front | Tocar la marca de un lugar abría su panel en vez de llevar al jugador, y el objetivo era casi inalcanzable. Aparecía el texto "null" en pantalla. | FW |
| A1, núcleo | 5 medios y 3 bajos; ninguna invariante rota | El embudo estricto escondía consumo real (9 compras, 1 cliente en consumo). Los segmentos no miraban la actividad reciente. Una espera se cumplía con un solo reporte una hora después. Con el simulador corriendo, la mitad de los comandos de un jugador real terminaban en conflicto. | F1 y F3 |
| A2, bordes y front | 1 alto, 6 medios y 7 bajos | Una ruta de red (UNC) hacía que el servidor abriera una conexión SMB hacia el host elegido por quien hacía el pedido. El servidor no validaba la cabecera `Host`. La vista del jugador quedaba vieja después de un error. | F4 y F2 |
| A3, cierre | 1 medio y 7 bajos; ninguna regresión de atomicidad | Esperar el turno de escritura de SQLite congelaba todo el servidor. No había forma de admitir un nombre de host público. Documentación que había quedado vieja. | F5 y la documentación |

Tres reglas del contrato cambiaron por lo que encontró A1, y un puerto cambió de forma:

- El embudo pasó de seis etapas estrictas a cinco, donde cada cliente cuenta hasta su etapa más avanzada. El
  canje dejó de ser una etapa y es un indicador aparte.
- "Dormido" pasó a ser cualquier cliente sin actividad en la ventana, haya comprado o no.
- Una espera exige seguir reportando la posición: el reporte que la cumple tiene que llegar dentro de los
  10 segundos siguientes al plazo.
- `EventStore` pasó de agregar con un número de versión y reintentar ante un conflicto, a leer, decidir y
  guardar en una sola operación atómica.
