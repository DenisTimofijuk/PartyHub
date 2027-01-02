import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_DRIVERS } from '../../dist/server/games/micro-racing/shared/racing.js';
import { fixture, signal, until, watch } from '../support/rooms.mjs';

test('Racing admits at most eight identities, but allows extra displays and sockets for an existing driver', async t => {
  const { client, createRoom } = await fixture(t, '');
  const join = (socket, nickname) => socket.timeout(1000).emitWithAck('player:join', { nickname });
  const resume = (socket, token) => socket.timeout(1000).emitWithAck('player:resume', { token });
  const display = await client({ host: true });
  await watch(display);
  const drivers = await Promise.all(Array.from({ length: MAX_DRIVERS - 1 }, () => client()));
  const results = await Promise.all(drivers.map((socket, index) => join(socket, `Driver ${index + 1}`)));
  assert.ok(results.every(result => result.ok));

  const [eighth, ninth] = await Promise.all([client(), client()]);
  const contenders = await Promise.all([join(eighth, 'Guest A'), join(ninth, 'Guest B')]);
  assert.equal(contenders.filter(result => result.ok).length, 1);
  assert.match(contenders.find(result => !result.ok).message, /full.*8 drivers.*another room/);
  const duplicate = await client();
  assert.deepEqual(await resume(duplicate, results[0].token), results[0]);
  const visitor = await client();
  assert.equal((await watch(visitor)).count, MAX_DRIVERS);

  // The slot belongs to the identity, not to whichever socket arrived first.
  drivers[0].disconnect();
  assert.match((await join(await client(), 'Still full')).message, /full/);
  const released = until(display, 'lobby:state', state => state.count === MAX_DRIVERS - 1);
  duplicate.disconnect();
  await released;
  const replacement = await client();
  assert.equal((await join(replacement, 'Replacement')).ok, true);
  const rejected = await resume(await client(), results[0].token);
  assert.equal(rejected.ok, false);
  assert.equal(rejected.retryable, true);
  assert.match(rejected.message, /full.*Refresh to reconnect/);

  const otherRoom = await createRoom();
  assert.equal((await join(await client({ roomId: otherRoom.id }), 'Other room')).ok, true);
  const nextSlot = until(display, 'lobby:state', state => state.count === MAX_DRIVERS - 1);
  replacement.disconnect();
  await nextSlot;
  assert.deepEqual(await resume(await client(), results[0].token), results[0]);
});

test('Racing reserves disconnected cars through countdown and racing but admits late players into spare slots', async t => {
  const { client } = await fixture(t, '');
  const ack = socket => socket.timeout(1000);
  const join = (socket, nickname) => ack(socket).emitWithAck('player:join', { nickname });
  const resume = (socket, token) => ack(socket).emitWithAck('player:resume', { token });
  const display = await client({ host: true });
  await watch(display);
  const drivers = await Promise.all(Array.from({ length: MAX_DRIVERS - 1 }, () => client()));
  const results = await Promise.all(drivers.map((socket, index) => join(socket, `Driver ${index + 1}`)));
  assert.ok(results.every(result => result.ok));

  const onGrid = until(display, 'race:state', state => state.phase === 'countdown', 5000);
  const running = until(display, 'race:state', state => state.phase === 'racing', 8500);
  assert.ok((await Promise.all(drivers.map(socket => ack(socket).emitWithAck('race:ready', true)))).every(result => result.ok));
  const grid = await onGrid;
  const car = grid.cars.find(entry => entry.nickname === results[0].nickname);
  assert.equal(grid.cars.length, MAX_DRIVERS - 1);
  const offline = until(display, 'race:state', state => state.cars.some(entry => entry.id === car.id && !entry.connected));
  drivers[0].disconnect();
  const paused = await offline;
  assert.equal(paused.paused,true);
  assert.deepEqual(paused.waitingFor,[results[0].nickname]);
  const late = await client();
  const waiting = until(late, 'race:driver', state => state.phase !== 'lobby');
  const lateIdentity = await join(late, 'Late player');
  assert.equal(lateIdentity.ok, true);
  assert.equal((await waiting).status, 'waiting');
  assert.match((await join(await client(), 'No slot')).message, /full/);
  const observer = await client();
  assert.equal((await watch(observer)).count, MAX_DRIVERS - 1);

  assert.match((await join(await client(), 'Still no slot')).message, /full/);
  const returning = await client();
  const restored = until(returning, 'race:driver', state => state.phase === 'racing' && !state.paused, 5000);
  const connectedCar = until(observer, 'race:state', state => state.cars.some(entry => entry.id === car.id && entry.connected));
  assert.deepEqual(await resume(returning, results[0].token), results[0]);
  await running;
  assert.equal((await restored).status, 'driving');
  assert.deepEqual((await connectedCar).cars.map(entry => entry.id), grid.cars.map(entry => entry.id));
});

test('all connected phones ready up before the countdown; laps, driving and reconnect stay scoped', async t => {
  const { client } = await fixture(t, '');
  const display = await client({ host: true });
  const observer = await client();
  const first = await client();
  const second = await client();
  const ack = socket => socket.timeout(1000);
  assert.deepEqual(await watch(display), { count: 0, players: [] });
  assert.deepEqual(await watch(observer), { count: 0, players: [] });
  assert.equal((await ack(display).emitWithAck('race:ready', true)).ok, false);
  assert.equal((await ack(display).emitWithAck('race:laps', 6)).ok, false);
  assert.equal((await ack(display).emitWithAck('race:laps', 2.5)).ok, false);
  assert.equal((await ack(display).emitWithAck('race:laps', 2)).ok, true);
  const turbo = await ack(first).emitWithAck('player:join', { nickname: 'Turbo' });
  assert.equal(turbo.ok, true);
  assert.equal((await ack(second).emitWithAck('player:join', { nickname: 'Nova' })).ok, true);
  await watch(first);
  assert.equal((await ack(first).emitWithAck('race:laps', 5)).ok, false);
  assert.equal((await ack(first).emitWithAck('race:ready', 'yes')).ok, false);
  const partlyReady = until(observer, 'race:state', s => s.readyCount === 1);
  assert.equal((await ack(first).emitWithAck('race:ready', true)).ok, true);
  assert.equal((await partlyReady).phase, 'lobby');
  const cancelled = until(observer, 'race:state', s => s.readyCount === 0);
  assert.equal((await ack(first).emitWithAck('race:ready', false)).ok, true);
  assert.equal((await cancelled).phase, 'lobby');
  assert.equal((await ack(first).emitWithAck('race:ready', true)).ok, true);
  const grace = until(observer, 'race:state', s => s.readyDelay === 3);
  assert.deepEqual(await ack(second).emitWithAck('race:ready', true), { ok: true });
  const queued = await grace;
  assert.equal(queued.phase, 'lobby');
  assert.deepEqual(queued.lobbyDrivers, [{ nickname: 'Turbo', ready: true }, { nickname: 'Nova', ready: true }]);
  const unqueued = until(observer, 'race:state', s => s.readyDelay === 0);
  assert.deepEqual(await ack(second).emitWithAck('race:ready', false), { ok: true });
  assert.deepEqual((await unqueued).lobbyDrivers, [{ nickname: 'Turbo', ready: true }, { nickname: 'Nova', ready: false }]);
  const observed = [];
  const collect = snapshot => observed.push(snapshot.phase);
  observer.on('race:state', collect);
  await new Promise(resolve => setTimeout(resolve, 3100));
  observer.off('race:state', collect);
  assert.deepEqual(observed, []);
  const countdown = until(observer, 'race:state', s => s.phase === 'countdown', 5000);
  const waiting = until(second, 'race:driver', s => s.status === 'ready', 5000);
  const running = until(observer, 'race:state', s => s.phase === 'racing', 8500);
  assert.deepEqual(await ack(second).emitWithAck('race:ready', true), { ok: true });
  const grid = await countdown;
  assert.equal((await waiting).status, 'ready');
  assert.deepEqual(grid.cars.map(car => car.nickname), ['Turbo', 'Nova']);
  assert.equal(grid.seconds, 3);
  assert.equal(grid.laps, 2);
  assert.equal((await ack(display).emitWithAck('race:laps', 3)).ok, false);
  assert.equal((await ack(first).emitWithAck('race:ready', false)).ok, false);
  assert.ok(!JSON.stringify(grid).includes(turbo.token));
  const game = await running;

  const late = await client();
  const lateStatus = until(late, 'race:driver', s => s.phase === 'racing');
  assert.equal((await ack(late).emitWithAck('player:join', { nickname: 'Late' })).ok, true);
  assert.equal((await lateStatus).status, 'waiting');
  const initial = game.cars[0];
  const intent = { round: game.round, steer: 0.4, pedal: 0.8 };
  observer.emit('race:drive', { ...intent, id: initial.id });
  late.emit('race:drive', intent);
  first.emit('race:drive', { ...intent, steer: 9 });
  const held = await until(observer, 'race:state', s => s.phase === 'racing');
  assert.equal(held.cars[0].x, initial.x);
  const moved = until(observer, 'race:state', s => s.cars[0].x > initial.x + 1);
  first.emit('race:drive', intent);
  assert.equal((await moved).cars.length, 2);

  const dropped = until(observer, 'race:state', s => !s.cars[0].connected);
  first.disconnect();
  const paused = await dropped;
  assert.equal(paused.cars[0].id, initial.id);
  assert.equal(paused.paused,true);
  await new Promise(resolve=>setTimeout(resolve,1100));
  const watchAgain = await client();
  const frozen = signal(watchAgain,'race:state'); await watch(watchAgain);
  assert.equal((await frozen).seconds, paused.seconds);
  assert.match((await ack(late).emitWithAck('race:lobby')).message, /Only the room host/);
  const reconnected = await client();
  const restored = until(reconnected, 'race:driver', s => s.status === 'driving');
  const backOnTrack = until(observer, 'race:state', s => s.cars[0].connected);
  assert.deepEqual(await ack(reconnected).emitWithAck('player:resume', { token: turbo.token }), turbo);
  await restored;
  const resumed = await backOnTrack;
  assert.deepEqual(resumed.cars.map(c => c.id), game.cars.map(c => c.id));
});

test('a driver losing their last connection clears readiness without a phantom driver', async t => {
  const { client } = await fixture(t, '');
  const display = await client({ host: true });
  await watch(display);
  const first = await client();
  const second = await client();
  const ack = socket => socket.timeout(1000);
  const identity = await ack(first).emitWithAck('player:join', { nickname: 'Turbo' });
  assert.equal((await ack(second).emitWithAck('player:join', { nickname: 'Nova' })).ok, true);
  const ready = until(display, 'race:state', s => s.readyCount === 1);
  assert.equal((await ack(first).emitWithAck('race:ready', true)).ok, true);
  await ready;
  const cleared = until(display, 'race:state', s => s.readyCount === 0);
  first.disconnect();
  assert.equal((await cleared).phase, 'lobby');
  const resumed = await client();
  const restored = until(resumed, 'race:driver', s => s.phase === 'lobby');
  assert.equal((await ack(resumed).emitWithAck('player:resume', { token: identity.token })).ok, true);
  assert.equal((await restored).isReady, false);
});

test('rooms isolate rosters, credentials, laps and race phases; ending one disconnects only its clients', async t => {
  const { url, io, room, createRoom, client, open } = await fixture(t, '');
  const other = await createRoom();
  assert.match(room.id, /^[a-f0-9]{8}$/);
  assert.notEqual(room.id, other.id);
  const directory = async () => (await fetch(url + '/api/racing-rooms')).json();
  assert.deepEqual(await directory(), [{ id: room.id, players: 0 }, { id: other.id, players: 0 }]);
  assert.equal((await fetch(url + '/api/racing-rooms', { method: 'POST', headers: { Origin: 'https://elsewhere.test' } })).status, 403);

  const hostA = await client({ host: true });
  const guestA = await client();
  const phoneA = await client();
  const hostB = await client({ roomId: other.id, hostToken: other.hostToken });
  const guestB = await client({ roomId: other.id, hostToken: room.hostToken });
  await watch(hostA);
  await watch(guestA);
  await watch(hostB);
  await watch(guestB);
  const ack = socket => socket.timeout(1000);
  assert.equal((await ack(guestA).emitWithAck('race:laps', 3)).ok, false);
  assert.equal((await ack(guestB).emitWithAck('room:end')).ok, false);
  const echo = until(guestA, 'race:state', s => s.laps === 3);
  assert.equal((await ack(hostA).emitWithAck('race:laps', 3)).ok, true);
  await echo;
  const joined = await ack(phoneA).emitWithAck('player:join', { nickname: 'Turbo' });
  assert.equal(joined.ok, true);
  const firstInOtherRoom = await client({ roomId: other.id });
  assert.equal((await ack(firstInOtherRoom).emitWithAck('player:resume', { token: joined.token })).ok, false);
  firstInOtherRoom.disconnect();

  // Switching leaves the first roster, then joins the new one under a separate room identity.
  const left = until(guestA, 'lobby:state', s => s.count === 0);
  phoneA.disconnect();
  await left;
  const phoneB = await client({ roomId: other.id });
  assert.equal((await ack(phoneB).emitWithAck('player:join', { nickname: 'Turbo' })).ok, true);
  const rejoinA = await client();
  assert.equal((await ack(rejoinA).emitWithAck('player:resume', { token: joined.token })).ok, true);
  assert.deepEqual(await directory(), [{ id: room.id, players: 1 }, { id: other.id, players: 1 }]);

  const countdown = until(guestA, 'race:state', s => s.phase === 'countdown', 5000);
  const hostCountdown = until(hostA, 'race:state', s => s.phase === 'countdown', 5000);
  assert.equal((await ack(rejoinA).emitWithAck('race:ready', true)).ok, true);
  assert.deepEqual(await hostCountdown, await countdown);
  const freshB = await client({ roomId: other.id });
  const bState = signal(freshB, 'race:state');
  await watch(freshB);
  const unchanged = await bState;
  assert.equal(unchanged.phase, 'lobby');
  assert.equal(unchanged.laps, 1);
  assert.deepEqual(unchanged.cars, []);

  const closures = [hostA, guestA, rejoinA].map(socket => Promise.all([
    signal(socket, 'room:closed'), signal(socket, 'disconnect'),
  ]));
  assert.equal((await ack(hostA).emitWithAck('room:end')).ok, true);
  await Promise.all(closures);
  assert.ok(!io.sockets.adapter.rooms.has(`watch:${room.id}`));
  assert.ok(hostB.connected && phoneB.connected);
  assert.deepEqual(await directory(), [{ id: other.id, players: 1 }]);
  assert.equal((await signal(open({ roomId: room.id }), 'connect_error')).message, 'ROOM_CLOSED');
});
