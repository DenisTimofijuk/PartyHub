import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../../dist/server/server/app.js';
import { isPhoneOrigin } from '../../dist/server/shared/join-origin.js';
import { fixture, signal, watch } from '../support/rooms.mjs';

test('serves the built pages and assets from the Socket.IO origin', async t => {
  const { url, client, room } = await fixture(t, 'http://games.home.arpa:8080');
  const pages = await Promise.all(['/', '/micro-racing', `/micro-racing/${room.id}`, `/micro-racing/${room.id}/join`].map(path => fetch(url + path)));
  for (const page of pages) assert.equal(page.status, 200);
  const html = await pages[0].text();
  const asset = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
  assert.ok(asset);
  assert.equal((await fetch(url + asset)).headers.get('content-type'), 'text/javascript');
  for (const [path, type] of [
    ...['micro-racing', 'codenames-pictures', 'split-sketch', 'clue-lantern', 'sound-sabotage', 'music-timeline'].map(id => [`/game-covers/${id}.webp`, 'image/webp']),
    ['/game-library/nunito.woff', 'font/woff'],
    ['/game-library/kalam.woff', 'font/woff'],
    ...['room', 'table', 'leaves', 'vine'].map(id => [`/game-library/${id}.webp`, 'image/webp']),
    ['/game-library/shelf.svg', 'image/svg+xml'],
    ['/game-library/string-lights.svg', 'image/svg+xml'],
  ]) {
    const response = await fetch(url + path, { method: 'HEAD' });
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get('content-type'), type);
  }
  assert.equal((await fetch(url + '/game-library/not-bundled.svg')).status, 404);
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
