import { api } from '../api.js';
import { mountBanner } from './banner.js';
import { mountConnection } from './connection.js';
import { mountControls } from './controls.js';
import { distanceM, PLAZA_INDEPENDENCIA } from './geo.js';
import { startHeartbeat } from './heartbeat.js';
import { mountWalletHud } from './hud-wallet.js';
import { mountObjective } from './hud-objective.js';
import { createMap, focusOn } from './map.js';
import { createMarkers } from './markers.js';
import { mountMissions } from './missions.js';
import { openVenue } from './panels/venue.js';
import { mountWallet } from './panels/wallet.js';
import { createPlayer } from './player.js';
import { createRadar } from './radar.js';
import { askRegistration, showNotice } from './register.js';
import { createStore } from './state.js';
import { forgetCustomerId, loadCustomerId, saveCustomerId } from './storage.js';
import { toast } from './toast.js';

const AT_VENUE_M = 30; // a esta distancia o menos ya está en el lugar

const $ = (id) => document.getElementById(id);

function startGame(map, catalog, initialPlayer) {
  const store = createStore({
    player: initialPlayer,
    onLost: () => {
      forgetCustomerId();
      toast('Tu jugador ya no existe en el servidor. Creá uno nuevo.', 'error');
      setTimeout(() => location.reload(), 1500);
    },
  });
  const ctx = {
    catalog,
    getPlayer: store.getPlayer,
    execute: (command) => store.execute(command),
    subscribe: store.subscribe,
    toast,
  };

  const radar = createRadar($('radar-map'), PLAZA_INDEPENDENCIA);
  let controls = null;
  let heartbeat = null;
  const markers = createMarkers(map, catalog, (venue) => {
    const open = () => openVenue(venue.id, ctx);
    // Con el GPS activo no hay movimiento manual: la marca solo abre el panel.
    if (controls?.isGpsOn() || distanceM(player.getPosition(), venue.location) <= AT_VENUE_M) open();
    else player.travelTo(venue.location, open);
  });
  store.subscribe(markers.update);

  const player = createPlayer(map, {
    start: PLAZA_INDEPENDENCIA,
    onMove: (position) => radar.follow(position),
    onTripEnd: () => heartbeat?.pulse(),
  });
  heartbeat = startHeartbeat({ store, getPosition: player.getPosition });
  radar.follow(player.getPosition());

  controls = mountControls({ container: $('map-controls'), map, player });
  mountWalletHud($('wallet-hud'), store, $('wallet-panel'));
  mountWallet($('wallet-panel'), ctx);
  mountObjective($('objective'), {
    store,
    catalog,
    map,
    getPosition: player.getPosition,
    onOpenVenue: (venueId) => openVenue(venueId, ctx),
  });
  mountMissions($('missions-panel'), { store, catalog, onFocusVenue: (venue) => focusOn(map, venue.location, 16) });
  mountBanner($('banner'), store, catalog);
  mountConnection($('connection'), store);
  store.onOutcome((outcome) => {
    // WaitInterrupted junto con WaitStarted: el servidor reinició la espera (la posición llegó tarde).
    // Solo WaitInterrupted: el jugador salió del círculo y la espera se cortó.
    if (!outcome.events.some((event) => event.type === 'WaitInterrupted')) return;
    const restarted = outcome.events.some((event) => event.type === 'WaitStarted');
    toast(restarted ? 'La espera volvió a empezar.' : 'La espera se interrumpió: volvé al círculo.', 'info');
  });
}

// "Jugador nuevo" anda siempre, también en el registro o con un error de arranque.
$('new-player').addEventListener('click', () => {
  if (!window.confirm('¿Empezar con un jugador nuevo? Este jugador deja de estar guardado en este navegador.')) return;
  forgetCustomerId();
  location.reload();
});

async function boot() {
  const root = $('register');
  const map = createMap($('map')); // se ve detrás de la tarjeta de registro
  let catalog;
  let player = null;
  try {
    catalog = await api.catalog();
    const savedId = loadCustomerId();
    if (savedId) {
      try {
        player = await api.player(savedId);
      } catch (error) {
        // Cualquier 4xx significa que el servidor no acepta o no conoce ese id: se borra y se vuelve al registro.
        // Solo un error de red (estado 0) o un 5xx deja el id guardado y muestra el aviso con "Reintentar".
        if (!(error.status >= 400 && error.status < 500)) throw error;
        forgetCustomerId();
      }
    }
  } catch (error) {
    showNotice(root, error.message);
    return;
  }
  if (!player) {
    const outcome = await askRegistration(root);
    saveCustomerId(outcome.customerId);
    player = outcome.player;
  }
  startGame(map, catalog, player);
}

boot();
