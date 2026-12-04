import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { WAIT_GRACE_MS } from '../src/domain/missions.ts';
import { FAR_POINT, assertApiError, ok, player, register, reportAt, withSystem } from './e2e-support.ts';

/** Criterios de aceptación 3 a 5 de SPEC.md, más los archivos estáticos y los pedidos mal formados, todo por HTTP. */

const CSP =
  "default-src 'self'; img-src 'self' data: https://tile.openstreetmap.org; style-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";
const WEB = join(dirname(fileURLToPath(import.meta.url)), '..', 'web');

test('criterio 3: un jugador nuevo completa La Previa y recibe 60 XP, 10 puntos y el beneficio de la Trafic', async () => {
  await withSystem(async (system, clock) => {
    const id = await register(system, 'Lucía');
    const start = await player(system, id);
    assert.deepEqual([start.wallet.xp, start.wallet.points, start.level.level], [0, 0, 1]);

    await ok(system, { type: 'acceptMission', customerId: id, missionId: 'la-previa' });
    assert.equal((await reportAt(system, id, 'plaza-independencia')).events[0]?.type, 'ObjectiveCompleted');
    assert.equal((await reportAt(system, id, 'plaza-independencia')).events[0]?.type, 'WaitStarted');

    clock.advance(19_999);
    assert.deepEqual((await reportAt(system, id, 'plaza-independencia')).events, [], 'a los 19,999 s todavía no alcanza');
    clock.advance(1);
    const done = await reportAt(system, id, 'plaza-independencia');
    assert.deepEqual(done.events.map((e) => e.type), ['ObjectiveCompleted', 'MissionCompleted', 'BenefitGranted']);

    const final = await player(system, id);
    assert.deepEqual([final.wallet.xp, final.wallet.points], [60, 10]);
    assert.deepEqual(final.wallet.grants.map((g) => [g.benefitId, g.source, g.redeemedAt]), [['trafic-bonificada', 'mission', null]]);
    assert.deepEqual(final.missions, { active: null, completed: ['la-previa'] });
  });
});

test('criterio 4: salir del radio durante la espera la reinicia', async () => {
  await withSystem(async (system, clock) => {
    const id = await register(system);
    await ok(system, { type: 'acceptMission', customerId: id, missionId: 'la-previa' });
    await reportAt(system, id, 'plaza-independencia');
    await reportAt(system, id, 'plaza-independencia');
    clock.advance(15_000);
    const left = await ok(system, { type: 'reportPosition', customerId: id, position: FAR_POINT });
    assert.deepEqual(left.events.map((e) => e.type), ['WaitInterrupted']);

    assert.equal((await reportAt(system, id, 'plaza-independencia')).events[0]?.type, 'WaitStarted');
    clock.advance(19_999);
    assert.deepEqual((await reportAt(system, id, 'plaza-independencia')).events, [], 'los 15 s de antes ya no cuentan');
    assert.equal((await player(system, id)).missions.active?.missionId, 'la-previa');
    clock.advance(1);
    assert.equal((await reportAt(system, id, 'plaza-independencia')).events[0]?.type, 'ObjectiveCompleted');
    assert.equal((await player(system, id)).missions.completed[0], 'la-previa');
  });
});

test('criterio 4b: un reporte tardío por HTTP reinicia la espera en vez de cumplirla', async () => {
  await withSystem(async (system, clock) => {
    const id = await register(system);
    await ok(system, { type: 'acceptMission', customerId: id, missionId: 'la-previa' });
    await reportAt(system, id, 'plaza-independencia');
    await reportAt(system, id, 'plaza-independencia');
    clock.advance(20_000 + WAIT_GRACE_MS + 1);
    const late = await reportAt(system, id, 'plaza-independencia');
    assert.deepEqual(late.events.map((e) => e.type), ['WaitInterrupted', 'WaitStarted']);
    assert.equal((await player(system, id)).missions.completed.length, 0);
    clock.advance(20_000 + WAIT_GRACE_MS);
    assert.equal((await reportAt(system, id, 'plaza-independencia')).events[0]?.type, 'ObjectiveCompleted');
  });
});

test('criterio 5: una misión de nivel 2 aparece bloqueada con nivel 1 y se desbloquea al llegar a 100 XP', async () => {
  await withSystem(async (system, clock) => {
    const id = await register(system);
    const before = await player(system, id);
    assert.equal(before.level.level, 1);
    assert.deepEqual([...before.lockedMissionIds].sort(), ['butacas-en-las-alturas', 'el-cubierto', 'la-noche-mas-larga']);
    assertApiError(await system.send({ type: 'acceptMission', customerId: id, missionId: 'el-cubierto' }), 422, 'mission_locked');

    await ok(system, { type: 'acceptMission', customerId: id, missionId: 'la-previa' });
    await reportAt(system, id, 'plaza-independencia');
    await reportAt(system, id, 'plaza-independencia');
    clock.advance(20_000);
    const afterFirst = (await reportAt(system, id, 'plaza-independencia')).player;
    assert.equal(afterFirst.wallet.xp, 60);
    assert.ok(afterFirst.lockedMissionIds.includes('el-cubierto'), 'con 60 XP sigue bloqueada');

    await ok(system, { type: 'acceptMission', customerId: id, missionId: 'ronda-en-frankie' });
    await reportAt(system, id, 'frankie-reserva');
    const after = (await ok(system, { type: 'purchaseItem', customerId: id, itemId: 'pinta-frankie' })).player;
    assert.deepEqual([after.wallet.xp, after.level.level], [110, 2]);
    assert.deepEqual([...after.lockedMissionIds], ['la-noche-mas-larga']);
    await ok(system, { type: 'acceptMission', customerId: id, missionId: 'el-cubierto' });
  });
});

test('/ devuelve index.html y /admin.html el tablero, con la Content-Security-Policy de API.md', async () => {
  await withSystem(async (system) => {
    for (const [route, file] of [['/', 'index.html'], ['/admin.html', 'admin.html']] as const) {
      const reply = await system.get(route);
      assert.equal(reply.status, 200, route);
      assert.match(reply.headers.get('content-type') ?? '', /^text\/html/);
      assert.equal(reply.text, await readFile(join(WEB, file), 'utf8'), `${route} sirve ${file}`);
      assert.equal(reply.headers.get('content-security-policy'), CSP, route);
      assert.equal(reply.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(reply.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    }
    assert.notEqual((await system.get('/')).text, (await system.get('/admin.html')).text);
    const api = await system.get('/api/catalog');
    assert.equal(api.headers.get('content-security-policy'), CSP);
    assert.equal(api.headers.get('cache-control'), 'no-store');
  });
});

test('un POST /api/commands con JSON roto responde 400 invalid_request y no cambia nada', async () => {
  await withSystem(async (system) => {
    assertApiError(await system.postRaw('{"type": "registerCustomer", "name": '), 400, 'invalid_request');
    assertApiError(await system.postRaw('no es json'), 400, 'invalid_request');
    assertApiError(await system.send({ type: 'noExiste' } as never), 400, 'invalid_request');
    assert.equal((await system.app.segments()).customers.length, 0);
  });
});
