import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FAR, accept, at, buy, completeLaPrevia, errorCode, harness, register, reserve, run, typesOf } from './support.ts';

test('partida completa: un jugador nuevo juega las 5 misiones del seed usando solo execute', async () => {
  const h = harness();
  const id = await register(h, 'Lucía');

  // 1. La Previa (nivel 1): llegar, esperar 20 s.
  let player = await completeLaPrevia(h, id);
  assert.deepEqual([player.wallet.xp, player.wallet.points, player.level.level], [60, 10, 1]);

  // Con nivel 1, una misión de nivel 2 está bloqueada.
  assert.equal(errorCode(await h.app.execute({ type: 'acceptMission', customerId: id, missionId: 'el-cubierto' })), 'mission_locked');

  // 2. Ronda en Frankie (nivel 1): llegar y comprar la pinta. Cruza los 100 XP.
  await accept(h, id, 'ronda-en-frankie');
  await at(h, id, 'frankie-reserva');
  player = (await buy(h, id, 'pinta-frankie')).player;
  assert.deepEqual([player.wallet.xp, player.wallet.points, player.level.level], [110, 19, 2]);

  // 3. El Cubierto (nivel 2): llegar a Martino y comprar el cubierto.
  await accept(h, id, 'el-cubierto');
  await at(h, id, 'martino-wines');
  player = (await buy(h, id, 'cubierto-martino')).player;
  assert.deepEqual([player.wallet.xp, player.wallet.points, player.level.level], [230, 114, 3]);

  // 4. Butacas en las Alturas (nivel 2): reservar dos butacas y subir a La Upstairs.
  await accept(h, id, 'butacas-en-las-alturas');
  const reserved = await reserve(h, id, 'upstairs-sabado', ['A1', 'A2']);
  assert.deepEqual(typesOf(reserved.events), ['SeatsReserved', 'PurchaseMade', 'ObjectiveCompleted']);
  player = (await at(h, id, 'la-upstairs')).player;
  assert.deepEqual([player.wallet.xp, player.wallet.points, player.level.level], [330, 194, 3]);

  // 5. La Noche Más Larga (nivel 3): plaza, espera (con una salida que la reinicia), La New Rock y entrada.
  await accept(h, id, 'la-noche-mas-larga');
  await at(h, id, 'plaza-espana');
  await at(h, id, 'plaza-espana');
  await run(h, { type: 'reportPosition', customerId: id, position: FAR });
  h.clock.advance(15_000);
  await at(h, id, 'plaza-espana');
  h.clock.advance(19_999);
  assert.deepEqual((await at(h, id, 'plaza-espana')).events, []);
  h.clock.advance(1);
  assert.deepEqual(typesOf((await at(h, id, 'plaza-espana')).events), ['ObjectiveCompleted']);
  await at(h, id, 'la-new-rock');
  player = (await buy(h, id, 'entrada-new-rock')).player;

  assert.deepEqual(player.missions, {
    active: null,
    completed: ['la-previa', 'ronda-en-frankie', 'el-cubierto', 'butacas-en-las-alturas', 'la-noche-mas-larga'],
  });
  assert.deepEqual([player.wallet.xp, player.wallet.points], [530, 249]);
  assert.deepEqual(player.level, { level: 4, title: 'Capo', nextLevelXp: 800 });
  assert.deepEqual(
    player.wallet.grants.map((g) => [g.benefitId, g.source]),
    [
      ['trafic-bonificada', 'mission'],
      ['descorche-martino', 'mission'],
      ['trago-cortesia-upstairs', 'mission'],
      ['acceso-sin-fila-new-rock', 'mission'],
    ],
  );
  assert.deepEqual(player.recommendedMissionIds, []);
  assert.deepEqual(player.lockedMissionIds, []);

  // El embudo y los segmentos reflejan a ese jugador.
  const funnel = await h.app.funnel({});
  assert.deepEqual(funnel.steps.map((s) => s.customers), [1, 1, 1, 1, 1]);
  assert.deepEqual(funnel.redemption, { granted: 4, redeemed: 0, redeemers: 0 });
  assert.deepEqual([funnel.purchases, funnel.revenueArs], [4, 144_500]);
  assert.deepEqual(funnel.byCategory.map((c) => [c.category, c.revenueArs]), [
    ['bodega', 65_000],
    ['rooftop', 60_000],
    ['fiesta', 15_000],
    ['bar', 4_500],
  ]);
  const segments = await h.app.segments();
  assert.deepEqual(segments.customers.map((c) => [c.name, c.segment, c.purchases, c.topCategory, c.deepestStage]), [['Lucía', 'vip', 4, 'bodega', 'consumo']]);
  assert.equal(segments.summary.find((s) => s.segment === 'vip')?.customers, 1);
});
