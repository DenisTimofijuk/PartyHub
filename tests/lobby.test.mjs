import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { io as connect } from 'socket.io-client';
import { createApp } from '../dist/server/server/app.js';
import { isPhoneOrigin } from '../dist/server/shared/join-origin.js';

async function fixture(t, origin, idleMs) {
  const { server, io } = createApp(origin, idleMs);
  const clients = [];
  t.after(async () => {
    clients.forEach(socket => socket.disconnect());
    await io.close();
  });
  const ready = once(server, 'listening');
  server.listen(0, '127.0.0.1');
  await ready;
  const url = `http://127.0.0.1:${server.address().port}`;
  async function createRoom(api = '/api/racing-rooms') {
    const response = await fetch(url + api, { method: 'POST' });
    assert.equal(response.status, 201);
    return response.json();
  }
  const room = await createRoom();
  function open({ roomId = room.id, hostToken, host = false, ...options } = {}) {
    const socket = connect(url, { forceNew: true, reconnection: false, timeout: 1500,
      auth: { roomId, hostToken: host ? room.hostToken : hostToken }, ...options });
    clients.push(socket);
    return socket;
  }
  async function client(options) {
    const socket = open(options);
    await signal(socket, 'connect');
    return socket;
  }
  return { url, io, client, open, room, createRoom };
}

function signal(socket, event) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, receive);
      reject(new Error(`Timed out waiting for ${event}`));
    }, 2000);
    function receive(value) {
      clearTimeout(timer);
      resolve(value);
    }
    socket.once(event, receive);
  });
}

async function watch(socket) {
  const next = signal(socket, 'lobby:state');
  socket.emit('lobby:watch');
  return next;
}

test('serves the built pages and assets from the Socket.IO origin', async t => {
  const { url, client, room } = await fixture(t, 'http://games.home.arpa:8080');
  const pages = await Promise.all(['/', '/micro-racing', `/micro-racing/${room.id}`, `/micro-racing/${room.id}/join`].map(path => fetch(url + path)));
  for (const page of pages) assert.equal(page.status, 200);
  const html = await pages[0].text();
  const asset = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
  assert.ok(asset);
  assert.equal((await fetch(url + asset)).headers.get('content-type'), 'text/javascript');
  assert.equal((await fetch(url + '/missing')).status, 404);
  assert.deepEqual(await (await fetch(url + '/config.json')).json(), {
    joinOrigin: 'http://games.home.arpa:8080',
  });
  const watcher = await client({ transports: ['websocket'] });
  assert.deepEqual(await watch(watcher), { count: 0, players: [] });
});

test('counts distinct joined identities, updates watchers, and restores a disconnected player', async t => {
  const { client } = await fixture(t, '');
  const display = await client({ host: true });
  const player = await client();
  const second = await client();
  assert.deepEqual(await watch(display), { count: 0, players: [] });

  let next = signal(display, 'lobby:state');
  const first = await player.timeout(1000).emitWithAck('player:join', { nickname: '  Turbo  ' });
  assert.equal(first.ok, true);
  assert.match(first.token, /^[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(await next, { count: 1, players: ['Turbo'] });
  assert.deepEqual(await player.timeout(1000).emitWithAck('player:join', { nickname: 'Duplicate' }), first);

  const refresh = await client();
  assert.deepEqual(await refresh.timeout(1000).emitWithAck('player:resume', { token: first.token }), first);
  const observer = await client();
  assert.deepEqual(await watch(observer), { count: 1, players: ['Turbo'] });
  player.disconnect();
  next = signal(display, 'lobby:state');
  const other = await second.timeout(1000).emitWithAck('player:join', { nickname: 'Nova' });
  assert.equal(other.ok, true);
  assert.notEqual(other.token, first.token);
  assert.deepEqual(await next, { count: 2, players: ['Turbo', 'Nova'] });

  next = signal(display, 'lobby:state');
  refresh.disconnect();
  assert.deepEqual(await next, { count: 1, players: ['Nova'] });
  const reconnected = await client();
  next = signal(display, 'lobby:state');
  assert.deepEqual(await reconnected.timeout(1000).emitWithAck('player:resume', { token: first.token }), first);
  assert.deepEqual(await next, { count: 2, players: ['Turbo', 'Nova'] });
  next = signal(display, 'lobby:state');
  second.disconnect();
  assert.deepEqual(await next, { count: 1, players: ['Turbo'] });
  next = signal(display, 'lobby:state');
  reconnected.disconnect();
  assert.deepEqual(await next, { count: 0, players: [] });
});

test('rejects invalid joins and reconnect credentials without adding players', async t => {
  const { client } = await fixture(t, '');
  for (const payload of [null, { nickname: 9 }, { nickname: '  ' }, { nickname: 'x'.repeat(25) },
    { nickname: 'a\u0000b' }]) {
    const socket = await client();
    assert.equal((await socket.timeout(1000).emitWithAck('player:join', payload)).ok, false);
    socket.disconnect();
  }
  const socket = await client();
  assert.equal((await socket.timeout(1000).emitWithAck('player:resume', { token: 'A'.repeat(43) })).ok, false);
  assert.deepEqual(await watch(socket), { count: 0, players: [] });
});

test('refuses loopback, wildcard and non-origin URLs for phone links', () => {
  for (const value of ['http://localhost:3000', 'http://127.2.3.4', 'http://[::1]:3000',
    'http://0.0.0.0', 'http://[::]', 'http://user:pass@games.local',
    'https://games.local/path', 'https://games.local?query=yes', 'file:///']) {
    assert.equal(isPhoneOrigin(value), false, value);
  }
  assert.equal(isPhoneOrigin('http://games.home.arpa:8080'), true);
  assert.equal(isPhoneOrigin('http://192.168.1.5:3000'), true);
  assert.throws(() => createApp('http://localhost:3000'), /PARTYHUB_JOIN_ORIGIN/);
});

function until(socket, event, predicate, timeout = 2500) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, receive);
      reject(new Error(`Timed out waiting for ${event}`));
    }, timeout);
    function receive(value) {
      if (!predicate(value)) return;
      clearTimeout(timer);
      socket.off(event, receive);
      resolve(value);
    }
    socket.on(event, receive);
  });
}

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
  assert.equal((await dropped).cars[0].id, initial.id);
  assert.match((await ack(late).emitWithAck('race:lobby')).message, /Only the room host/);
  assert.match((await ack(display).emitWithAck('race:lobby')).message, /Wait until the race ends/);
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

test('an abandoned room expires and releases connected viewers', async t => {
  const { url, client, room } = await fixture(t, '', 350);
  const host = await client({ host: true });
  const guest = await client();
  await watch(guest);
  const expired = signal(guest, 'room:closed');
  const disconnected = signal(guest, 'disconnect');
  host.disconnect();
  await Promise.all([expired, disconnected]);
  const rooms = await (await fetch(url + '/api/racing-rooms')).json();
  assert.ok(!rooms.some(candidate => candidate.id === room.id));
});

test('Picture rooms reuse membership and authorization without joining the Racing game', async t => {
  const { url, io, room, createRoom, client, open } = await fixture(t, '');
  const api = '/api/codenames-rooms';
  const directory = async (endpoint = api) => (await fetch(url + endpoint)).json();
  const first = await createRoom(api);
  const second = await createRoom(api);
  const game = 'codenames-pictures';
  const inRoom = (target, hostToken) => ({ auth: { game, roomId: target.id, hostToken } });
  const ack = socket => socket.timeout(1000);
  assert.equal(new Set([first.id, second.id, room.id]).size, 3);
  for (const path of ['/codenames-pictures', `/codenames-pictures/${first.id}`, `/codenames-pictures/${first.id}/join`]) {
    assert.equal((await fetch(url + path)).status, 200);
  }
  assert.equal((await fetch(url + api, { method: 'POST', headers: { Origin: 'https://elsewhere.test' } })).status, 403);
  assert.equal((await signal(open(inRoom(room, room.hostToken)), 'connect_error')).message, 'ROOM_CLOSED');
  assert.equal((await signal(open({ roomId: first.id, hostToken: first.hostToken }), 'connect_error')).message, 'ROOM_CLOSED');

  const raceHost = await client({ host: true });
  const hostA = await client(inRoom(first, first.hostToken));
  const displayA = await client(inRoom(first));
  const hostB = await client(inRoom(second, second.hostToken));
  const wrongHost = await client(inRoom(second, first.hostToken));
  const phoneA = await client(inRoom(first));
  assert.deepEqual(await watch(hostB), { count: 0, players: [] });
  assert.deepEqual(await watch(raceHost), { count: 0, players: [] });

  const raceEvents = [];
  hostA.onAny(event => { if (event.startsWith('race:')) raceEvents.push(event); });
  phoneA.onAny(event => { if (event.startsWith('race:')) raceEvents.push(event); });
  const seenA = signal(hostA, 'lobby:state');
  hostA.emit('lobby:watch');
  assert.deepEqual(await seenA, { count: 0, players: [] });
  assert.deepEqual(await watch(displayA), { count: 0, players: [] });
  const onHost = signal(hostA, 'lobby:state');
  const onPublicDisplay = signal(displayA, 'lobby:state');
  const identity = await ack(phoneA).emitWithAck('player:join', { nickname: 'Scout', team: 'red' });
  assert.equal(identity.ok, true);
  assert.deepEqual(await onHost, { count: 1, players: ['Scout'] });
  assert.deepEqual(await onPublicDisplay, { count: 1, players: ['Scout'] });
  await assert.rejects(hostA.timeout(100).emitWithAck('race:laps', 3), /timed out/);
  assert.deepEqual(raceEvents, []);
  assert.equal((await ack(raceHost).emitWithAck('race:laps', 3)).ok, true);
  assert.equal((await ack(displayA).emitWithAck('room:end')).ok, false);
  assert.equal((await ack(wrongHost).emitWithAck('room:end')).ok, false);

  const dropped = signal(displayA, 'lobby:state');
  phoneA.disconnect();
  assert.deepEqual(await dropped, { count: 0, players: [] });
  const wrongRoom = await client(inRoom(second));
  assert.equal((await ack(wrongRoom).emitWithAck('player:resume', { token: identity.token })).ok, false);
  const switched = await client(inRoom(second));
  assert.equal((await ack(switched).emitWithAck('player:join', { nickname: 'Other room', team: 'blue' })).ok, true);
  const fresh = await client(inRoom(first));
  const resumed = signal(displayA, 'lobby:state');
  assert.deepEqual(await ack(fresh).emitWithAck('player:resume', { token: identity.token }), identity);
  assert.deepEqual(await resumed, { count: 1, players: ['Scout'] });
  assert.deepEqual(await directory(), [{ id: first.id, players: 1 }, { id: second.id, players: 1 }]);
  assert.deepEqual(await directory('/api/racing-rooms'), [{ id: room.id, players: 0 }]);

  const closed = [hostA, displayA, fresh].map(socket => Promise.all([
    signal(socket, 'room:closed'), signal(socket, 'disconnect'),
  ]));
  assert.equal((await ack(hostA).emitWithAck('room:end')).ok, true);
  await Promise.all(closed);
  assert.ok(!io.sockets.adapter.rooms.has(`watch:${first.id}`));
  assert.ok(hostB.connected && switched.connected && raceHost.connected);
  assert.deepEqual(await directory(), [{ id: second.id, players: 1 }]);
  assert.equal((await signal(open(inRoom(first)), 'connect_error')).message, 'ROOM_CLOSED');
});

test('a Picture room expires when its host leaves even while a public display watches', async t => {
  const { url, io, client, createRoom } = await fixture(t, '', 350);
  const api = '/api/codenames-rooms';
  const { id, hostToken } = await createRoom(api);
  const auth = { game: 'codenames-pictures', roomId: id };
  const host = await client({ auth: { ...auth, hostToken } });
  const display = await client({ auth });
  await watch(display);
  const closed = Promise.all([signal(display, 'room:closed'), signal(display, 'disconnect')]);
  host.disconnect();
  await closed;
  assert.ok(!io.sockets.adapter.rooms.has(`watch:${id}`));
  assert.deepEqual(await (await fetch(url + api)).json(), []);
});

test('Codenames setup authorizes atomic self-claims, readiness, role changes and offline replacement', async t => {
  const { client, createRoom } = await fixture(t, '');
  const api = '/api/codenames-rooms';
  const room = await createRoom(api);
  const other = await createRoom(api);
  const open = target => client({ auth: { game: 'codenames-pictures', roomId: target.id } });
  const ack = socket => socket.timeout(1000);
  const display = await open(room);
  const remote = await open(other);
  const redA = await open(room);
  const redB = await open(room);
  const blueA = await open(room);
  const blueB = await open(room);

  const mine = [];
  display.on('pictures:assignment', value => mine.push(value));
  let state;
  display.on('pictures:setup', setup => { state = setup; });
  let remoteUpdates = 0;
  remote.on('pictures:setup', () => remoteUpdates++);
  await watch(display);
  await watch(remote);
  await flushDisplay(remote);

  async function flushDisplay(socket) {
    // A round trip on the display drains previous packets without changing its state.
    await ack(socket).emitWithAck('pictures:team', 'red');
  }
  assert.equal(remoteUpdates, 1);
  assert.equal((await ack(display).emitWithAck('pictures:spymaster', true)).ok, false);
  assert.equal((await ack(display).emitWithAck('pictures:team', 'blue')).ok, false);
  assert.equal((await ack(display).emitWithAck('player:join', { nickname: 'No team' })).ok, false);
  assert.equal((await ack(redA).emitWithAck('pictures:spymaster', true)).ok, false);

  async function join(socket, nickname, team) {
    const own = signal(socket, 'pictures:assignment');
    const result = await ack(socket).emitWithAck('player:join', { nickname, team });
    assert.equal(result.ok, true);
    assert.deepEqual(await own, { team, role: 'operative' });
    return { socket, nickname, token: result.token };
  }
  const a = await join(redA, 'Red A', 'red');
  const b = await join(redB, 'Red B', 'red');
  await join(blueA, 'Blue A', 'blue');
  await join(blueB, 'Blue B', 'blue');

  const redClaimed = until(display, 'pictures:setup', s => s.red.ready);
  const claims = await Promise.all([a, b].map(({socket}) => ack(socket).emitWithAck('pictures:spymaster', true)));
  assert.equal(claims.filter(result => result.ok).length, 1);
  assert.match(claims.find(result => !result.ok).message, /already has a connected spymaster/);
  const [winner, otherRed] = claims[0].ok ? [a, b] : [b, a];
  const redBefore = await redClaimed;
  assert.equal(redBefore.red.players.filter(p => p.role === 'spymaster').length, 1);
  assert.equal(redBefore.blue.ready, false);

  // There is no client-supplied target or team for role actions.
  assert.equal((await ack(blueB).emitWithAck('pictures:spymaster', { team: 'red', claim: true })).ok, false);
  assert.equal((await ack(blueB).emitWithAck('pictures:team', 'green')).ok, false);
  const ready = until(display, 'pictures:setup', s => s.red.ready && s.blue.ready);
  assert.deepEqual(await ack(blueA).emitWithAck('pictures:spymaster', true), { ok: true });
  const publicSetup = await ready;
  assert.deepEqual(Object.keys(publicSetup).sort(), ['blue', 'phase', 'red']);
  assert.deepEqual(Object.keys(publicSetup.red.players[0]).sort(), ['connected', 'nickname', 'role']);

  async function resume(player, role) {
    const socket = await open(room);
    const own = signal(socket, 'pictures:assignment');
    assert.equal((await ack(socket).emitWithAck('player:resume', { token: player.token })).ok, true);
    assert.deepEqual(await own, { team: 'red', role });
    return socket;
  }
  const duplicate = await resume(winner, 'spymaster');
  winner.socket.disconnect();
  await flushDisplay(display);
  assert.equal(state.red.players.length, 2);
  assert.equal(state.red.ready, true);

  const dropped = until(display, 'pictures:setup', s => s.red.players.some(p => p.role === 'spymaster' && !p.connected));
  duplicate.disconnect();
  assert.equal((await dropped).red.ready, false);
  const returning = until(display, 'pictures:setup', s => s.red.ready);
  const restored = await resume(winner, 'spymaster');
  assert.equal((await returning).red.players.filter(p => p.role === 'spymaster').length, 1);
  const droppedAgain = until(display, 'pictures:setup', s => !s.red.ready);
  restored.disconnect();
  await droppedAgain;

  const replaced = until(display, 'pictures:setup', s => s.red.players.some(p => p.nickname === otherRed.nickname && p.role === 'spymaster'));
  assert.equal((await ack(otherRed.socket).emitWithAck('pictures:spymaster', true)).ok, true);
  assert.equal((await replaced).red.ready, false);
  const restaffed = until(display, 'pictures:setup', s => s.red.ready);
  const former = await resume(winner, 'operative');
  assert.equal((await restaffed).red.players.filter(p => p.role === 'spymaster').length, 1);
  assert.equal((await ack(former).emitWithAck('pictures:spymaster', false)).ok, true); // cannot release the current spy
  await flushDisplay(display);
  assert.equal(state.red.ready, true);

  const steppedDown = until(display, 'pictures:setup', s => !s.red.ready && s.red.players.every(p => p.role === 'operative'));
  assert.equal((await ack(otherRed.socket).emitWithAck('pictures:spymaster', false)).ok, true);
  await steppedDown;
  const claimed = until(display, 'pictures:setup', s => s.red.ready);
  assert.equal((await ack(former).emitWithAck('pictures:spymaster', true)).ok, true);
  await claimed;
  const switched = until(display, 'pictures:setup', s => s.blue.players.some(p => p.nickname === winner.nickname));
  const own = signal(former, 'pictures:assignment');
  assert.equal((await ack(former).emitWithAck('pictures:team', 'blue')).ok, true);
  assert.deepEqual(await own, { team: 'blue', role: 'operative' });
  assert.equal((await switched).red.ready, false);
  assert.ok(state.blue.ready);
  assert.equal(state.blue.players.filter(p => p.role === 'spymaster').length, 1);
  assert.equal((await ack(remote).emitWithAck('player:resume', { token: winner.token })).ok, false);
  assert.equal(remoteUpdates, 1);
  assert.deepEqual(mine, []);
});

test('only the ready room host can start Codenames once, locking existing assignments and joins', async t => {
  const { client, createRoom } = await fixture(t, '');
  const api = '/api/codenames-rooms';
  const room = await createRoom(api);
  const other = await createRoom(api);
  const open = (target, hostToken) => client({ auth: { game: 'codenames-pictures', roomId: target.id, hostToken } });
  const ack = socket => socket.timeout(1000);
  const start = socket => ack(socket).emitWithAck('pictures:start');
  function watchPictures(socket) {
    const next = signal(socket, 'pictures:setup');
    socket.emit('lobby:watch');
    return next;
  }
  async function join(socket, nickname, team) {
    const result = await ack(socket).emitWithAck('player:join', { nickname, team });
    assert.equal(result.ok, true);
    return result.token;
  }

  const host = await open(room, room.hostToken);
  const observer = await open(room, other.hostToken);
  const otherHost = await open(other, other.hostToken);
  const raceHost = await client({ host: true });
  assert.equal((await watchPictures(host)).phase, 'setup');
  assert.equal((await watchPictures(observer)).phase, 'setup');
  assert.equal((await watchPictures(otherHost)).phase, 'setup');
  assert.match((await start(observer)).message, /Only the host display/);
  assert.match((await start(host)).message, /Both teams must be ready/);
  await watch(raceHost);
  await assert.rejects(raceHost.timeout(100).emitWithAck('pictures:start'), /timed out/);

  const redSpy = await open(room);
  const redOp = await open(room);
  const blueSpy = await open(room);
  const blueOp = await open(room);
  const spyToken = await join(redSpy, 'Scout', 'red');
  await join(redOp, 'Ruby', 'red');
  const opToken = await join(blueOp, 'Ocean', 'blue');
  await join(blueSpy, 'Sky', 'blue');
  assert.equal((await ack(redSpy).emitWithAck('pictures:spymaster', true)).ok, true);
  const ready = until(host, 'pictures:setup', s => s.red.ready && s.blue.ready);
  assert.equal((await ack(blueSpy).emitWithAck('pictures:spymaster', true)).ok, true);
  await ready;
  assert.match((await start(redSpy)).message, /Only the host display/);

  const noLongerReady = until(host, 'pictures:setup', s => !s.blue.ready);
  blueOp.disconnect();
  assert.equal((await noLongerReady).phase, 'setup');
  assert.match((await start(host)).message, /Both teams must be ready/);
  const blueBack = await open(room);
  const readyAgain = until(host, 'pictures:setup', s => s.blue.ready);
  assert.equal((await ack(blueBack).emitWithAck('player:resume', { token: opToken })).ok, true);
  await readyAgain;

  // A second authorized display can race the request, but the transition only happens once.
  const secondHost = await open(room, room.hostToken);
  await watchPictures(secondHost);
  await watchPictures(redOp);
  const phaseEvents = [];
  observer.on('pictures:setup', s => phaseEvents.push(s.phase));
  const synced = [host, observer, redOp].map(socket => until(socket, 'pictures:setup', s => s.phase === 'playing'));
  const started = await Promise.all([start(host), start(secondHost)]);
  assert.equal(started.filter(result => result.ok).length, 1);
  assert.match(started.find(result => !result.ok).message, /already started/);
  const [publicSetup, secondView, phoneView] = await Promise.all(synced);
  assert.deepEqual(publicSetup, secondView);
  assert.deepEqual(publicSetup, phoneView);
  assert.match((await start(host)).message, /already started/);
  assert.match((await start(observer)).message, /Only the host display/);
  assert.deepEqual(phaseEvents, ['playing']);

  const late = await open(room);
  const lateView = await watchPictures(late);
  assert.equal(lateView.phase, 'playing');
  assert.match((await ack(late).emitWithAck('player:join', { nickname: 'Late', team: 'red' })).message, /already started/);
  assert.match((await ack(redOp).emitWithAck('pictures:team', 'blue')).message, /locked/);
  assert.match((await ack(redSpy).emitWithAck('pictures:spymaster', false)).message, /locked/);

  const offline = until(observer, 'pictures:setup', s => s.red.players.some(p => p.nickname === 'Scout' && !p.connected));
  redSpy.disconnect();
  const dropped = await offline;
  assert.equal(dropped.phase, 'playing');
  assert.deepEqual(dropped.red.players.find(p => p.nickname === 'Scout'), { nickname: 'Scout', role: 'spymaster', connected: false });
  assert.match((await ack(redOp).emitWithAck('pictures:spymaster', true)).message, /locked/);

  const returning = await open(room);
  const assignment = signal(returning, 'pictures:assignment');
  const online = until(observer, 'pictures:setup', s => s.red.players.some(p => p.nickname === 'Scout' && p.connected));
  assert.equal((await ack(returning).emitWithAck('player:resume', { token: spyToken })).ok, true);
  assert.deepEqual(await assignment, { team: 'red', role: 'spymaster' });
  assert.deepEqual(await online, publicSetup);

  const otherPhone = await open(other);
  assert.equal((await watchPictures(otherPhone)).phase, 'setup');
  await join(otherPhone, 'New room', 'blue');
  assert.equal((await ack(raceHost).emitWithAck('race:laps', 3)).ok, true);
  const closed = signal(observer, 'room:closed');
  assert.equal((await ack(host).emitWithAck('room:end')).ok, true);
  await closed;
  assert.ok(otherHost.connected && otherPhone.connected && raceHost.connected);
});

test('Codenames sends one stable room key only to authenticated spymaster sockets', async t => {
  const { client, createRoom, open: openSocket } = await fixture(t, '');
  const api = '/api/codenames-rooms';
  const room = await createRoom(api);
  const other = await createRoom(api);
  const auth = (target, hostToken) => ({ auth: { game: 'codenames-pictures', roomId: target.id, hostToken } });
  const open = (target, hostToken) => client(auth(target, hostToken));
  const ack = socket => socket.timeout(1000);
  const start = socket => ack(socket).emitWithAck('pictures:start');
  function watchPictures(socket) {
    const next = signal(socket, 'pictures:setup');
    socket.emit('lobby:watch');
    return next;
  }
  async function join(socket, nickname, team) {
    const result = await ack(socket).emitWithAck('player:join', { nickname, team });
    assert.deepEqual(result, { ok: true, nickname, token: result.token });
    assert.match(result.token, /^[A-Za-z0-9_-]{43}$/);
    return result.token;
  }
  const packets = new Map();
  function observe(socket) {
    const events = [];
    socket.onAny((event, ...payload) => events.push([event, payload]));
    packets.set(socket, events);
    return socket;
  }
  async function flush(socket) {
    // The rejection is a round trip on this same socket, ordering earlier events.
    const result = await ack(socket).emitWithAck('pictures:team', 'blue');
    assert.deepEqual(result, { ok: false, message: 'Teams and roles are locked.' });
  }

  const host = observe(await open(room, room.hostToken));
  const tv = observe(await open(room));
  const redOp = observe(await open(room));
  const blueOp = observe(await open(room));
  const otherDisplay = observe(await open(other, other.hostToken));
  const otherPhone = observe(await open(other));
  const redSpy = observe(await open(room));
  const blueSpy = observe(await open(room));
  await Promise.all([...packets.keys()].map(watchPictures));

  const redToken = await join(redSpy, 'Scout', 'red');
  const blueToken = await join(blueSpy, 'Sky', 'blue');
  const operativeToken = await join(redOp, 'Ruby', 'red');
  await join(blueOp, 'Ocean', 'blue');
  await join(otherPhone, 'Scout', 'red');
  assert.deepEqual(await ack(otherPhone).emitWithAck('pictures:spymaster', true), { ok: true });
  assert.equal((await start(host)).ok, false);
  assert.deepEqual(await ack(redSpy).emitWithAck('pictures:spymaster', true), { ok: true });
  assert.deepEqual(await ack(blueSpy).emitWithAck('pictures:spymaster', true), { ok: true });
  for (const spy of [redSpy, blueSpy]) assert.equal(packets.get(spy).some(([event]) => event === 'pictures:key'), false);

  const incomingRed = signal(redSpy, 'pictures:key');
  const incomingBlue = signal(blueSpy, 'pictures:key');
  assert.deepEqual(await start(host), { ok: true });
  const key = await incomingRed;
  assert.deepEqual(await incomingBlue, key);
  assert.deepEqual(Object.keys(key).sort(), ['cells', 'startingTeam']);
  assert.ok(['red', 'blue'].includes(key.startingTeam));
  assert.equal(key.cells.length, 20);
  assert.match((await start(host)).message, /already started/);
  await flush(redSpy);
  await flush(blueSpy);
  assert.equal(packets.get(redSpy).filter(([event]) => event === 'pictures:key').length, 1);
  assert.equal(packets.get(blueSpy).filter(([event]) => event === 'pictures:key').length, 1);

  const lateTV = observe(await open(room));
  assert.equal((await watchPictures(lateTV)).phase, 'playing');
  const resumedRed = observe(await open(room));
  const resumedBlue = observe(await open(room));
  const resumedOp = observe(await open(room));
  redSpy.disconnect();
  blueSpy.disconnect();
  redOp.disconnect();
  async function resume(socket, token, nickname) {
    assert.deepEqual(await ack(socket).emitWithAck('player:resume', { token }), { ok: true, token, nickname });
  }
  const redAgain = signal(resumedRed, 'pictures:key');
  const blueAgain = signal(resumedBlue, 'pictures:key');
  await resume(resumedRed, redToken, 'Scout');
  await resume(resumedBlue, blueToken, 'Sky');
  await resume(resumedOp, operativeToken, 'Ruby');
  assert.deepEqual(await redAgain, key);
  assert.deepEqual(await blueAgain, key);
  // A socket already authenticated as an operative cannot switch identities by resuming again.
  assert.deepEqual(await ack(resumedOp).emitWithAck('player:resume', { token: redToken }),
    { ok: true, token: operativeToken, nickname: 'Ruby' });
  const anotherHost = observe(await open(room, room.hostToken));
  await resume(anotherHost, redToken, 'Scout'); // The display socket must not be sent the key.
  assert.equal((await ack(otherDisplay).emitWithAck('player:resume', { token: redToken })).ok, false);
  assert.equal((await start(otherDisplay)).ok, false);

  const callers = [host, tv, lateTV, anotherHost, blueOp, resumedOp];
  await Promise.all(callers.map(flush));
  const closed = signal(lateTV, 'room:closed');
  assert.deepEqual(await ack(host).emitWithAck('room:end'), { ok: true });
  await closed;
  assert.equal((await signal(openSocket(auth(room)), 'connect_error')).message, 'ROOM_CLOSED');
  assert.equal(otherDisplay.connected && otherPhone.connected, true);
  await ack(otherPhone).emitWithAck('pictures:team', 'red');

  for (const socket of [...callers, redOp, otherDisplay, otherPhone]) {
    const events = packets.get(socket);
    assert.ok(events.length > 0);
    for (const [event, [payload]] of events) {
      switch (event) {
        case 'lobby:state':
          assert.deepEqual(Object.keys(payload).sort(), ['count', 'players']);
          assert.ok(payload.players.every(name => typeof name === 'string'));
          break;
        case 'pictures:setup':
          assert.deepEqual(Object.keys(payload).sort(), ['blue', 'phase', 'red']);
          for (const team of [payload.blue, payload.red]) {
            assert.deepEqual(Object.keys(team).sort(), ['players', 'ready']);
            for (const player of team.players) {
              assert.deepEqual(Object.keys(player).sort(), ['connected', 'nickname', 'role']);
              assert.ok(['operative', 'spymaster'].includes(player.role));
            }
          }
          break;
        case 'pictures:assignment':
          assert.deepEqual(Object.keys(payload).sort(), ['role', 'team']);
          break;
        case 'room:role':
          assert.equal(typeof payload, 'boolean');
          break;
        case 'room:closed':
          assert.equal(payload, undefined);
          break;
        default:
          assert.fail(`Unexpected event on non-spymaster socket: ${event}`);
      }
    }
  }
});
