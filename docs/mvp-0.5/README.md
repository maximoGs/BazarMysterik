# Mysterik MVP 0.5

Una wallet de beneficios que se juega sobre el mapa de Mendoza. El cliente acepta misiones (llegar a una
plaza y esperar la Trafic, comprar un cubierto, elegir butacas), gana puntos y beneficios, y cada paso deja
un evento. Con esos eventos el negocio ve el embudo de consumo y la clasificación de sus clientes.

Es un prototipo: no cobra, no pide login y los datos de los lugares son de ejemplo. Qué entra y qué queda
afuera está en [`SPEC.md`](SPEC.md).

## Cómo se ve

| Misión superada en el mapa | Butacas como en el cine |
|---|---|
| ![Cartel de misión superada sobre el mapa de Mendoza](capturas/mision-superada.jpg) | ![Selector de butacas con dos elegidas](capturas/butacas.jpg) |

| Wallet de beneficios | Tablero del negocio |
|---|---|
| ![Wallet con puntos, nivel y beneficios](capturas/wallet.jpg) | ![Tablero con embudo, consumo por categoría y segmentos](capturas/tablero.png) |

Son capturas de una partida jugada en el navegador, sobre 120 clientes sintéticos de `npm run simulate`.

## Cómo correrlo

Hace falta Node 24 o posterior. No hay nada más que instalar para usarlo.

```
npm install        # solo trae TypeScript, para revisar tipos
npm start          # levanta el servidor
```

- Juego: <http://127.0.0.1:4321>
- Tablero: <http://127.0.0.1:4321/admin.html>

Para que el tablero tenga datos, con el servidor prendido o apagado:

```
npm run simulate                       # 120 clientes sintéticos, unos 15 segundos
npm run simulate -- --customers 300 --seed 7 --days 90
```

Los datos quedan en `data/mysterik.db` y sobreviven a reiniciar el servidor. Para empezar de cero, apagá el
servidor y borrá la carpeta `data/`.

| Variable | Por defecto | Efecto |
|---|---|---|
| `PORT` | `4321` | Puerto del servidor |
| `HOST` | `127.0.0.1` | Interfaz donde escucha |
| `MYSTERIK_DB` | `data/mysterik.db` | Archivo de datos. Con `:memory:` no guarda nada |
| `ALLOWED_HOSTS` | vacío | Nombres públicos admitidos, separados por coma, si el servidor queda detrás de un proxy |

## Una partida de dos minutos

1. Abrí el juego y poné tu nombre.
2. En "Misiones", abrí **La Previa** y aceptala. Ya estás en Plaza Independencia: el objetivo pasa solo a
   "Esperá la Trafic". Quedate 20 segundos y aparece el cartel de misión superada, con 60 XP, 10 puntos y un
   beneficio.
3. Aceptá **Ronda en Frankie** y tocá la marca naranja del mapa: el jugador viaja hasta ahí y se abre el
   lugar. Comprá una pinta. Con eso llegás a nivel 2 y se desbloquean dos misiones más.
4. Abrí "Wallet": canjeá el beneficio, reclamá otro con tus puntos y mirá tu perfil.
5. Aceptá **Butacas en las Alturas** y elegí dos butacas como en el cine.
6. Abrí el tablero: vas a verte en el embudo, en el consumo por categoría y en la tabla de clientes.

El jugador se mueve con un clic en el mapa, tocando la marca de un lugar, o con las flechas y WASD.

## Cómo verificarlo

```
npm run check      # tipos, reglas de arquitectura y todos los tests
```

Los criterios de aceptación están al final de [`SPEC.md`](SPEC.md). Del 3 al 11 tienen cada uno un test que
le habla al sistema real por HTTP (`test/e2e-*.test.ts`).

## Dónde está cada cosa

| Carpeta | Qué hay |
|---|---|
| `src/domain` | Las reglas: misiones, wallet, butacas, embudo y segmentos. Funciones puras. |
| `src/application` | El puerto de entrada `App` y los puertos de salida. Une el dominio con el log de eventos. |
| `src/adapters` | `http` (API y archivos), `store` (memoria y SQLite), `system` (reloj e ids), `sim` (clientes sintéticos). |
| `src/seed` | El catálogo de ejemplo: lugares, misiones, beneficios y butacas. |
| `src/main.ts`, `src/simulate.ts` | Los dos puntos de entrada. |
| `web/` | El juego y el tablero. Estáticos, sin build. |
| `test/` | Reglas de arquitectura, tests de aplicación, de punta a punta y del simulador. |

## Documentos

- [`SPEC.md`](SPEC.md): qué es, qué entra, qué queda afuera, glosario y criterios de aceptación.
- [`ARQUITECTURA.md`](ARQUITECTURA.md): el hexágono, las decisiones, las reglas duras y las deudas conocidas.
- [`API.md`](API.md): rutas, errores, límites y cabeceras.
- [`WEB.md`](WEB.md): reglas del front y qué hace cada pantalla.
- [`GRAFO-IMPLEMENTACION.md`](GRAFO-IMPLEMENTACION.md): cómo se repartió el trabajo y qué encontró cada auditoría.

## Lo primero que hay que saber antes de mostrarlo

- **El consumo lo declara el cliente.** Comprar, llegar y canjear son botones y posiciones que manda el
  navegador: ningún lugar confirma nada. Las métricas miden lo que el cliente dice. Antes de decidir con
  ellas hace falta que el lugar valide (un código, un QR o la caja).
- **No hay identidad.** Quien tiene el id de un jugador actúa como ese jugador, y el tablero no pide
  credenciales. Por eso el servidor escucha solo en la máquina local.
- **Los datos de los lugares son inventados.** Precios, recompensas, beneficios y butacas son de ejemplo, y
  ningún lugar los confirmó. Tampoco confirmaron figurar acá.
- **Los umbrales no están calibrados.** Los segmentos y los niveles usan valores iniciales puestos a ojo.
