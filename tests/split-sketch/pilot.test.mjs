import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import test from 'node:test';
import { fixture, signal, watch, until } from '../support/rooms.mjs';

const api = '/api/split-sketch-rooms';
const auth = ({ id, hostToken }, host = false) => ({ auth: { game: 'split-sketch', roomId: id, hostToken: host ? hostToken : undefined } });
const ack = socket => socket.timeout(1500);
const join = (socket, nickname) => ack(socket).emitWithAck('player:join', { nickname });
const stage = (socket, phase) => until(socket, 'sketch:state', state => state.phase === phase);
const submit = (socket, roundId, strokes) => ack(socket).emitWithAck('sketch:submit', { roundId, strokes });
const within = ({ bounds: [x, y] }) => [[[x + 5, y + 6], [x + 18, y + 15]]];

async function authored(name) {
  const path = new URL(`../../dist/server/games/split-sketch/server/content/${name}`, import.meta.url);
  const { parts } = JSON.parse(await readFile(new URL(path.href + '.json'), 'utf8'));
  const svg = await readFile(new URL(path.href + '.svg'), 'utf8');
  return parts.map(part => ({
    id: part.id,
    layer: { paths: [...svg.match(new RegExp(`<g id="${part.id}">([\\s\\S]*?)</g>`))[1]
      .matchAll(/<path d="([^"]+)"/g)].map(match => match[1]) },
  }));
}

test('the drawing pilot reveals only the ordered composite, restores identity, and alternates targets', async t => {
  const { url, client, createRoom } = await fixture(t, '');
  const room = await createRoom(api);
  const host = await client(auth(room, true));
  const display = await client(auth(room));
  const player = await client({ ...auth(room), transports: ['polling'] });
  const spectatorEvents = [];
  display.onAny((event, data) => { if (event.startsWith('sketch:')) spectatorEvents.push([event, data]); });
  await watch(host);
  await watch(display);
  assert.equal((await ack(host).emitWithAck('sketch:start')).ok, false);
  assert.equal((await ack(display).emitWithAck('sketch:start')).ok, false);
  const identity = await join(player, 'One');
  assert.equal(identity.ok, true);

  const horseAssignment = signal(player, 'sketch:assignment');
  const progress = stage(display, 'drawing');
  assert.deepEqual(await ack(host).emitWithAck('sketch:start'), { ok: true });
  const horse = await horseAssignment;
  assert.equal(horse.target, 'Horse');
  assert.equal(horse.component, 'head-neck');
  assert.deepEqual(await progress, { phase:'drawing', roundId:horse.roundId, submitted:0, total:1, offline:0 });
  assert.equal(spectatorEvents.length, 2); // Lobby and progress only.
  assert.equal((await submit(display, horse.roundId, within(horse))).ok, false);
  assert.equal((await submit(player, horse.roundId, [[[0,0]]])).ok, false);
  await sleep(175);
  assert.equal((await submit(player, horse.roundId, Array(65).fill([[40,40]]))).ok, false);
  await sleep(175);
  assert.equal((await submit(player, horse.roundId, [Array(1001).fill([40,40])])).ok, false);
  await sleep(175);

  // Exceeds the old 1 KiB transport ceiling, exercising the real polling envelope.
  const strokes = [Array.from({ length: 950 }, (_, i) => [48 + i % 36, 44 + i % 34])];
  const horseReveal = stage(display, 'revealed');
  assert.deepEqual(await submit(player, horse.roundId, strokes), { ok: true });
  const composite = await horseReveal;
  assert.deepEqual(composite.layers, (await authored('horse')).map(({ id, layer }) => id === horse.component ? { strokes } : layer));
  assert.deepEqual(await submit(player, horse.roundId, within(horse)), { ok: true });

  player.disconnect();
  const resumed = await client(auth(room));
  const saved = signal(resumed, 'sketch:assignment');
  assert.deepEqual(await ack(resumed).emitWithAck('player:resume', { token: identity.token }), identity);
  assert.deepEqual(await saved, { ...horse, submitted: true });
  const anotherDisplay = await client(auth(room));
  const restored = stage(anotherDisplay, 'revealed');
  await watch(anotherDisplay);
  assert.deepEqual(await restored, composite);
  const cleared = signal(resumed, 'sketch:assignment');
  assert.equal((await ack(host).emitWithAck('sketch:reset', horse.roundId)).ok, true);
  assert.equal(await cleared, null);

  const second = await client(auth(room));
  assert.equal((await join(second, 'Two')).ok, true);
  const third = await client(auth(room));
  assert.equal((await join(third, 'Three')).ok, true);
  assert.equal((await ack(host).emitWithAck('sketch:start')).ok, false);
  const dropped = until(display, 'lobby:state', lobby => lobby.count === 2);
  third.disconnect();
  await dropped;

  const firstAssignment = signal(resumed, 'sketch:assignment');
  const secondAssignment = signal(second, 'sketch:assignment');
  assert.equal((await ack(host).emitWithAck('sketch:start')).ok, true);
  const [a, b] = await Promise.all([firstAssignment, secondAssignment]);
  assert.equal(a.target, 'Elephant');
  assert.equal(a.component, 'head-trunk');
  assert.equal(b.component, 'body');
  assert.equal(a.roundId, b.roundId);
  assert.notEqual(a.roundId, horse.roundId);
  assert.equal((await submit(resumed, horse.roundId, within(a))).ok, false);
  assert.equal((await ack(display).emitWithAck('sketch:reset', a.roundId)).ok, false);

  const late = await client(auth(room));
  const noAssignment = signal(late, 'sketch:assignment');
  await join(late, 'Late');
  assert.equal(await noAssignment, null);
  assert.equal((await submit(late, a.roundId, within(a))).ok, false);

  const seen = until(display, 'sketch:state', state => state.phase === 'drawing' && state.submitted === 1);
  assert.deepEqual(await submit(resumed, a.roundId, within(a)), { ok: true });
  assert.deepEqual(await seen, { phase:'drawing', roundId:a.roundId, submitted:1, total:2, offline:0 });
  const elephantReveal = stage(display, 'revealed');
  assert.deepEqual(await submit(second, b.roundId, within(b)), { ok: true });
  assert.deepEqual((await elephantReveal).layers, (await authored('elephant')).map(({ id, layer }) =>
    id === a.component ? { strokes: within(a) } : id === b.component ? { strokes: within(b) } : layer));
  assert.equal(spectatorEvents.filter(([event]) => event === 'sketch:assignment').length, 0);
  assert.equal((await fetch(url + '/src/games/split-sketch/server/content/horse.svg')).status, 404);
});

test('host can cancel when a drawer leaves, without touching another room', async t => {
  const { io, client, createRoom } = await fixture(t, '');
  const a = await createRoom(api);
  const b = await createRoom(api);
  const hostA = await client(auth(a, true));
  const hostB = await client(auth(b, true));
  const playerA = await client(auth(a));
  const playerB = await client(auth(b));
  await watch(hostA);
  await watch(hostB);
  const identity = await join(playerA, 'A');
  await join(playerB, 'B');
  const assignmentA = signal(playerA, 'sketch:assignment');
  const assignmentB = signal(playerB, 'sketch:assignment');
  assert.equal((await ack(hostA).emitWithAck('sketch:start')).ok, true);
  assert.equal((await ack(hostB).emitWithAck('sketch:start')).ok, true);
  const [first, second] = await Promise.all([assignmentA, assignmentB]);
  assert.equal((await submit(playerB, first.roundId, within(first))).ok, false);

  const offline = until(hostA, 'sketch:state', state => state.phase === 'drawing' && state.offline === 1);
  playerA.disconnect();
  await offline;
  const reconnected = await client(auth(a));
  const restored = signal(reconnected, 'sketch:assignment');
  assert.deepEqual(await ack(reconnected).emitWithAck('player:resume', { token: identity.token }), identity);
  assert.deepEqual(await restored, first);
  const lobby = stage(hostA, 'lobby');
  assert.equal((await ack(hostA).emitWithAck('sketch:reset', first.roundId)).ok, true);
  await lobby;
  assert.equal((await submit(reconnected, first.roundId, within(first))).ok, false);

  const closed = signal(reconnected, 'room:closed');
  assert.equal((await ack(hostA).emitWithAck('room:end')).ok, true);
  await closed;
  assert.ok(!io.sockets.adapter.rooms.has(`watch:${a.id}`));
  assert.ok(hostB.connected && playerB.connected);
  const reveal = stage(hostB, 'revealed');
  assert.equal((await submit(playerB, second.roundId, within(second))).ok, true);
  await reveal;
});
