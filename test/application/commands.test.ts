import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MENDOZA_CATALOG } from '../../src/seed/mendoza.ts';
import { accept, at, buy, completeLaPrevia, errorCode, harness, register, reserve, run, typesOf } from './support.ts';

const GHOST = 'no-existe';

test('registerCustomer: crea al cliente con el id nuevo y guarda el nombre recortado', async () => {
  const h = harness();
  const out = await run(h, { type: 'registerCustomer', name: '  Ana  ' });
  assert.equal(out.customerId, 'id-1');
  assert.deepEqual(typesOf(out.events), ['CustomerRegistered']);
  assert.equal(out.player.name, 'Ana');
  const player = await h.app.player('id-1');
  assert.equal(player.ok && player.value.name, 'Ana');
});

test('registerCustomer: un nombre vacío o de más de 40 caracteres da invalid_name y no escribe nada', async () => {
  const h = harness();
  assert.equal(errorCode(await h.app.execute({ type: 'registerCustomer', name: '   ' })), 'invalid_name');
  assert.equal(errorCode(await h.app.execute({ type: 'registerCustomer', name: 'x'.repeat(41) })), 'invalid_name');
  assert.deepEqual(await h.store.readAll(), []);
});

test('todos los comandos sobre un cliente que no existe dan customer_not_found', async () => {
  const h = harness();
  const commands = [
    { type: 'viewMission', customerId: GHOST, missionId: 'la-previa' },
    { type: 'acceptMission', customerId: GHOST, missionId: 'la-previa' },
    { type: 'abandonMission', customerId: GHOST },
    { type: 'reportPosition', customerId: GHOST, position: { lat: 0, lng: 0 } },
    { type: 'purchaseItem', customerId: GHOST, itemId: 'pinta-frankie' },
    { type: 'reserveSeats', customerId: GHOST, sessionId: 'upstairs-sabado', seatIds: ['A1'] },
    { type: 'claimBenefit', customerId: GHOST, benefitId: 'copa-bienvenida-martino' },
    { type: 'redeemBenefit', customerId: GHOST, grantId: 'g' },
  ] as const;
  for (const command of commands) {
    assert.equal(errorCode(await h.app.execute(command)), 'customer_not_found', command.type);
  }
  assert.deepEqual(await h.store.readAll(), []);
});

test('el customer_not_found se chequea antes que los ids del catálogo', async () => {
  const h = harness();
  const result = await h.app.execute({ type: 'viewMission', customerId: GHOST, missionId: GHOST });
  assert.equal(errorCode(result), 'customer_not_found');
});

test('viewMission: registra MissionViewed; una misión que no está en el catálogo da mission_not_found', async () => {
  const h = harness();
  const id = await register(h);
  const out = await run(h, { type: 'viewMission', customerId: id, missionId: 'ronda-en-frankie' });
  assert.deepEqual(out.events.map((e) => (e.type === 'MissionViewed' ? [e.type, e.missionId, e.category] : null)), [['MissionViewed', 'ronda-en-frankie', 'bar']]);
  assert.equal(errorCode(await h.app.execute({ type: 'viewMission', customerId: id, missionId: GHOST })), 'mission_not_found');
});

test('acceptMission: acepta una misión de nivel 1 y deja la misión activa en la vista', async () => {
  const h = harness();
  const id = await register(h);
  const out = await accept(h, id, 'la-previa');
  assert.deepEqual(typesOf(out.events), ['MissionAccepted']);
  assert.deepEqual(out.player.missions.active, { missionId: 'la-previa', category: 'fiesta', objectiveIndex: 0, waitStartedAt: null });
});

test('acceptMission: errores mission_not_found, mission_locked, mission_already_active y mission_already_completed', async () => {
  const h = harness();
  const id = await register(h);
  const code = async (missionId: string) => errorCode(await h.app.execute({ type: 'acceptMission', customerId: id, missionId }));
  assert.equal(await code(GHOST), 'mission_not_found');
  assert.equal(await code('el-cubierto'), 'mission_locked');
  await accept(h, id, 'la-previa');
  assert.equal(await code('ronda-en-frankie'), 'mission_already_active');
  await at(h, id, 'plaza-independencia');
  await at(h, id, 'plaza-independencia');
  h.clock.advance(20_000);
  await at(h, id, 'plaza-independencia');
  assert.equal(await code('la-previa'), 'mission_already_completed');
});

test('acceptMission: con 100 XP o más el cliente tiene nivel 2 y puede aceptar una misión de nivel 2', async () => {
  const h = harness();
  const id = await register(h);
  await completeLaPrevia(h, id); // 60 XP
  await accept(h, id, 'ronda-en-frankie');
  await at(h, id, 'frankie-reserva');
  const done = await buy(h, id, 'pinta-frankie'); // +50 XP = 110
  assert.equal(done.player.level.level, 2);
  assert.deepEqual(typesOf((await accept(h, id, 'el-cubierto')).events), ['MissionAccepted']);
});

test('abandonMission: abandona la misión activa; sin misión activa da no_active_mission', async () => {
  const h = harness();
  const id = await register(h);
  assert.equal(errorCode(await h.app.execute({ type: 'abandonMission', customerId: id })), 'no_active_mission');
  await accept(h, id, 'la-previa');
  const out = await run(h, { type: 'abandonMission', customerId: id });
  assert.deepEqual(typesOf(out.events), ['MissionAbandoned']);
  assert.equal(out.player.missions.active, null);
});

test('reportPosition: dentro del radio cumple el objetivo de llegada', async () => {
  const h = harness();
  const id = await register(h);
  await accept(h, id, 'la-previa');
  const out = await at(h, id, 'plaza-independencia');
  assert.deepEqual(typesOf(out.events), ['ObjectiveCompleted']);
  assert.equal(out.player.missions.active?.objectiveIndex, 1);
});

test('reportPosition: sin misión activa devuelve events vacío y no agrega nada al log', async () => {
  const h = harness();
  const id = await register(h);
  const before = await h.store.readAll();
  const out = await at(h, id, 'plaza-independencia');
  assert.deepEqual(out.events, []);
  assert.equal(out.customerId, id);
  assert.deepEqual(await h.store.readAll(), before);
});

test('reportPosition: fuera del radio no cambia nada y las posiciones no se guardan', async () => {
  const h = harness();
  const id = await register(h);
  await accept(h, id, 'la-previa');
  const before = (await h.store.readAll()).length;
  const out = await run(h, { type: 'reportPosition', customerId: id, position: { lat: -32.95, lng: -68.9 } });
  assert.deepEqual(out.events, []);
  assert.equal((await h.store.readAll()).length, before);
});

test('purchaseItem: guarda la compra con sus puntos y los suma a la wallet', async () => {
  const h = harness();
  const id = await register(h);
  const out = await buy(h, id, 'cubierto-martino');
  assert.deepEqual(
    out.events.map((e) => e.type === 'PurchaseMade' && [e.venueId, e.category, e.amountArs, e.pointsEarned]),
    [['martino-wines', 'bodega', 65_000, 65]],
  );
  assert.equal(out.player.wallet.points, 65);
});

test('purchaseItem: un ítem que no está en el catálogo da item_not_found', async () => {
  const h = harness();
  const id = await register(h);
  assert.equal(errorCode(await h.app.execute({ type: 'purchaseItem', customerId: id, itemId: GHOST })), 'item_not_found');
});

test('purchaseItem: la compra que cumple el objetivo activo avanza la misión en el mismo comando', async () => {
  const h = harness();
  const id = await register(h);
  await accept(h, id, 'ronda-en-frankie');
  await at(h, id, 'frankie-reserva');
  const out = await buy(h, id, 'pinta-frankie');
  assert.deepEqual(typesOf(out.events), ['PurchaseMade', 'ObjectiveCompleted', 'MissionCompleted']);
  const first = out.events[0]!.seq;
  assert.deepEqual(out.events.map((e) => e.seq), [first, first + 1, first + 2]);
  assert.deepEqual(out.player.missions, { active: null, completed: ['ronda-en-frankie'] });
});

test('purchaseItem: una compra que no es la del objetivo no avanza la misión', async () => {
  const h = harness();
  const id = await register(h);
  await accept(h, id, 'ronda-en-frankie');
  await at(h, id, 'frankie-reserva');
  assert.deepEqual(typesOf((await buy(h, id, 'burger-frankie')).events), ['PurchaseMade']);
});

test('reserveSeats: reserva y cobra las butacas; los puntos salen de la suma de precios', async () => {
  const h = harness();
  const id = await register(h);
  const out = await reserve(h, id, 'upstairs-sabado', ['A1', 'A2']);
  assert.deepEqual(typesOf(out.events), ['SeatsReserved', 'PurchaseMade']);
  assert.equal(out.player.wallet.points, 60);
});

test('reserveSeats: errores session_not_found, invalid_seat_selection, seat_unknown y seat_taken', async () => {
  const h = harness();
  const ana = await register(h, 'Ana');
  const beto = await register(h, 'Beto');
  const code = async (customerId: string, sessionId: string, seatIds: string[]) =>
    errorCode(await h.app.execute({ type: 'reserveSeats', customerId, sessionId, seatIds }));
  assert.equal(await code(ana, GHOST, ['A1']), 'session_not_found');
  assert.equal(await code(ana, 'upstairs-sabado', []), 'invalid_seat_selection');
  assert.equal(await code(ana, 'upstairs-sabado', ['Z9']), 'seat_unknown');
  await reserve(h, ana, 'upstairs-sabado', ['A1']);
  assert.equal(await code(beto, 'upstairs-sabado', ['A1']), 'seat_taken');
});

async function readyForButacas(h: ReturnType<typeof harness>, id: string): Promise<void> {
  await completeLaPrevia(h, id);
  await accept(h, id, 'ronda-en-frankie');
  await at(h, id, 'frankie-reserva');
  await buy(h, id, 'pinta-frankie');
  await accept(h, id, 'butacas-en-las-alturas');
}

test('reserveSeats: la reserva que cumple el objetivo activo avanza la misión en el mismo comando', async () => {
  const h = harness();
  const id = await register(h);
  await readyForButacas(h, id);
  const out = await reserve(h, id, 'upstairs-sabado', ['A1', 'A2']);
  assert.deepEqual(typesOf(out.events), ['SeatsReserved', 'PurchaseMade', 'ObjectiveCompleted']);
  assert.equal(out.player.missions.active?.objectiveIndex, 1);
});

test('reserveSeats: una sola butaca no alcanza el mínimo de la misión y no la avanza', async () => {
  const h = harness();
  const id = await register(h);
  await readyForButacas(h, id);
  const out = await reserve(h, id, 'upstairs-sabado', ['A1']);
  assert.deepEqual(typesOf(out.events), ['SeatsReserved', 'PurchaseMade']);
});

test('claimBenefit: con puntos suficientes descuenta el costo y suma el beneficio a la wallet', async () => {
  const h = harness();
  const id = await register(h);
  await buy(h, id, 'cubierto-martino'); // 65 puntos
  const out = await run(h, { type: 'claimBenefit', customerId: id, benefitId: 'copa-bienvenida-martino' });
  assert.deepEqual(typesOf(out.events), ['BenefitGranted']);
  assert.equal(out.player.wallet.points, 25);
  assert.deepEqual(
    out.player.wallet.grants.map((g) => [g.benefitId, g.source, g.redeemedAt]),
    [['copa-bienvenida-martino', 'claim', null]],
  );
});

test('claimBenefit: benefit_not_found, benefit_not_claimable e insufficient_points', async () => {
  const h = harness();
  const id = await register(h);
  const claim = async (benefitId: string) => errorCode(await h.app.execute({ type: 'claimBenefit', customerId: id, benefitId }));
  assert.equal(await claim(GHOST), 'benefit_not_found');
  assert.equal(await claim('trafic-bonificada'), 'benefit_not_claimable');
  assert.equal(await claim('copa-bienvenida-martino'), 'insufficient_points');
});

test('redeemBenefit: canjea un beneficio de la wallet; uno que no está da grant_not_found', async () => {
  const h = harness();
  const id = await register(h);
  const player = await completeLaPrevia(h, id);
  const grantId = player.wallet.grants[0]!.grantId;
  const out = await run(h, { type: 'redeemBenefit', customerId: id, grantId });
  assert.deepEqual(typesOf(out.events), ['BenefitRedeemed']);
  assert.notEqual(out.player.wallet.grants[0]!.redeemedAt, null);
  assert.equal(errorCode(await h.app.execute({ type: 'redeemBenefit', customerId: id, grantId: GHOST })), 'grant_not_found');
});

test('app.catalog() devuelve el catálogo con el que se creó la app', async () => {
  assert.equal(await harness().app.catalog(), MENDOZA_CATALOG);
});
