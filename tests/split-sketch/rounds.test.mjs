import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import test from 'node:test';
import { fixture, signal, watch, until } from '../support/rooms.mjs';

const api = '/api/split-sketch-rooms';
const auth = ({ id, hostToken }, host = false) => ({ auth: { game: 'split-sketch', roomId: id, hostToken: host ? hostToken : undefined } });
const ack = socket => socket.timeout(1500);
const stage = (socket, phase) => until(socket, 'sketch:state', state => state.phase === phase);
const submit = (socket, roundId, strokes) => ack(socket).emitWithAck('sketch:submit', { roundId, strokes });
const within = ({ bounds: [x, y] }, offset = 0) => [[[x + 5, y + 6 + offset], [x + 18, y + 15 + offset]]];

async function authored(name) {
  const root = new URL(`../../dist/server/games/split-sketch/server/content/${name.toLowerCase()}`, import.meta.url);
  const { parts } = JSON.parse(await readFile(new URL(root.href + '.json'), 'utf8'));
  const svg = await readFile(new URL(root.href + '.svg'), 'utf8');
  return parts.map(part => ({
    ...part,
    original: { paths: [...svg.match(new RegExp(`<g id="${part.id}">([\\s\\S]*?)</g>`))[1]
      .matchAll(/<path d="([^"]+)"/g)].map(match => match[1]) },
  }));
}

async function setup(t, count) {
  const { url, io, client, createRoom } = await fixture(t, '');
  const room = await createRoom(api);
  const host = await client(auth(room, true));
  const display = await client(auth(room));
  await watch(host);
  await watch(display);
  const addPlayer = async (nickname, options) => {
    const socket = await client({ ...auth(room), ...options });
    const waiting = signal(socket, 'sketch:role');
    const identity = await ack(socket).emitWithAck('player:join', { nickname });
    assert.equal(identity.ok, true);
    assert.equal(await waiting, null);
    return { socket, identity };
  };
  const players = [];
  for (let i = 0; i < count; i++) players.push(await addPlayer('Player ' + (i + 1), i === 1 ? { transports: ['polling'] } : {}));
  async function begin(active = players, id) {
    const roles = active.map(({ socket }) => signal(socket, 'sketch:role'));
    const drawing = stage(display, 'drawing');
    assert.deepEqual(await (id ? ack(host).emitWithAck('sketch:next', id) : ack(host).emitWithAck('sketch:start')), { ok: true });
    const state = await drawing;
    const assignments = await Promise.all(roles);
    const guessers = assignments.map((role, index) => ({ role, index })).filter(({ role }) => role.role === 'guesser');
    assert.equal(guessers.length, 1);
    const [{ index, role }] = guessers;
    assert.deepEqual(role, { role: 'guesser', roundId: state.roundId, revealed: false });
    assert.deepEqual(state, { phase: 'drawing', roundId: role.roundId, guesser: active[index].identity.nickname,
      total: active.length - 1, submitted: 0, offline: 0 });
    const drawers = assignments.flatMap((entry, i) => entry.role === 'drawer' ? [{ role: entry, socket: active[i].socket }] : []);
    const target = await authored(drawers[0].role.target);
    const top = [...target].sort((a, b) => b.weight - a.weight).slice(0, drawers.length).map(part => part.id).sort();
    assert.deepEqual(drawers.map(({ role }) => role.component).sort(), top);
    for (const { role } of drawers) {
      const part = target.find(part => part.id === role.component);
      assert.deepEqual(role.bounds, part.bounds);
      assert.deepEqual(role.anchors, part.anchors);
      assert.equal(role.instruction, part.instruction);
      assert.equal(role.target, drawers[0].role.target);
      assert.equal(role.submitted, false);
    }
    return { guesser: active[index], drawers, state, target };
  }
  async function finish({ guesser, drawers, state, target }, makeDrawing = within) {
    const privateReveal = signal(guesser.socket, 'sketch:role');
    const publicReveal = stage(display, 'revealed');
    const replacement = new Map();
    for (const [i, { role, socket }] of drawers.entries()) {
      const strokes = makeDrawing(role, i);
      replacement.set(role.component, { strokes });
      assert.deepEqual(await submit(socket, role.roundId, strokes), { ok: true });
    }
    assert.deepEqual(await privateReveal, { role:'guesser', roundId:state.roundId, revealed:true });
    const reveal = await publicReveal;
    assert.deepEqual(reveal, { phase:'revealed', roundId:state.roundId, guesser:state.guesser,
      layers:target.map(part => replacement.get(part.id) ?? part.original) });
    return reveal;
  }
  return { url, io, client, createRoom, room, host, display, players, addPlayer, begin, finish };
}

test('two-player rounds protect roles, enforce drawing bounds and rotate after the reveal', async t => {
  const { url, client, room, host, display, players, begin, finish } = await setup(t, 2);
  const spectator = [];
  display.onAny((event, data) => { if (event.startsWith('sketch:')) spectator.push([event, data]); });
  assert.equal((await ack(display).emitWithAck('sketch:start')).ok, false);
  const turn = await begin();
  const [{ role }] = turn.drawers;
  assert.equal((await submit(display, role.roundId, within(role))).ok, false);
  assert.equal((await submit(turn.guesser.socket, role.roundId, within(role))).ok, false);
  assert.equal((await ack(host).emitWithAck('sketch:next', role.roundId)).ok, false);
  assert.equal((await submit(players[1].socket, role.roundId, [[[0,0]]])).ok, false);
  await sleep(175);
  assert.equal((await submit(players[1].socket, role.roundId, Array(65).fill([[40,40]]))).ok, false);
  await sleep(175);
  assert.equal((await submit(players[1].socket, role.roundId, [Array(1001).fill([40,40])])).ok, false);
  await sleep(175);
  assert.deepEqual(spectator, [['sketch:state', turn.state]]);

  const strokes = [Array.from({ length: 950 }, (_, i) => [role.bounds[0]+i%36, role.bounds[1]+i%34])];
  const composite = await finish(turn, () => strokes);
  assert.deepEqual(await submit(players[1].socket, role.roundId, within(role)), { ok: true });
  assert.equal((await ack(display).emitWithAck('sketch:next', role.roundId)).ok, false);

  const publicDisplay = await client(auth(room));
  const recovered = stage(publicDisplay, 'revealed');
  await watch(publicDisplay);
  assert.deepEqual(await recovered, composite);
  for (const { player, expected } of [
    { player: players[0], expected: { role:'guesser', roundId:role.roundId, revealed:true } },
    { player: players[1], expected: { ...role, submitted:true } },
  ]) {
    player.socket.disconnect();
    player.socket = await client(auth(room));
    const restored = signal(player.socket, 'sketch:role');
    assert.deepEqual(await ack(player.socket).emitWithAck('player:resume', { token:player.identity.token }), player.identity);
    assert.deepEqual(await restored, expected);
  }

  const next = await begin(players, role.roundId);
  assert.notEqual(next.guesser, turn.guesser);
  assert.equal((await submit(next.drawers[0].socket, role.roundId, within(next.drawers[0].role))).ok, false);
  await finish(next);
  assert.equal(spectator.some(([event]) => event === 'sketch:role'), false);
  assert.equal((await fetch(url+'/src/games/split-sketch/server/content/horse.svg')).status, 404);
});

test('three-player rounds freeze participants, skip offline guessers and reset without consuming a turn', async t => {
  const { client, io, createRoom, room, host, display, players, addPlayer, begin, finish } = await setup(t, 3);
  const turn = await begin();
  const late = await addPlayer('Late arrival');
  assert.equal((await submit(late.socket, turn.state.roundId, within(turn.drawers[0].role))).ok, false);
  assert.equal((await ack(display).emitWithAck('sketch:reset', turn.state.roundId)).ok, false);

  // Other rooms have independent participant histories and rejected round IDs.
  const secondRoom = await createRoom(api);
  const otherHost = await client(auth(secondRoom, true));
  const outsider = await client(auth(secondRoom));
  await watch(otherHost);
  const outsiderJoin = await ack(outsider).emitWithAck('player:join', { nickname:'A player elsewhere' });
  assert.equal(outsiderJoin.ok, true);
  assert.equal((await submit(outsider, turn.state.roundId, within(turn.drawers[0].role))).ok, false);

  const absent = until(display, 'sketch:state', state => state.phase === 'drawing' && state.offline === 1);
  const originalRole = turn.drawers.find(drawer => drawer.socket === players[1].socket).role;
  players[1].socket.disconnect();
  await absent;
  players[1].socket = await client(auth(room));
  const roleRestored = signal(players[1].socket, 'sketch:role');
  await ack(players[1].socket).emitWithAck('player:resume', { token:players[1].identity.token });
  assert.deepEqual(await roleRestored, originalRole);

  const cleared = signal(turn.guesser.socket, 'sketch:role');
  assert.equal((await ack(host).emitWithAck('sketch:reset', turn.state.roundId)).ok, true);
  assert.equal(await cleared, null);
  const lateGone = until(display, 'lobby:state', state => state.count === 3);
  late.socket.disconnect();
  await lateGone;
  const restarted = await begin();
  assert.equal(restarted.guesser, turn.guesser);
  await finish(restarted);

  const missed = until(display, 'lobby:state', state => state.count === 2);
  players[1].socket.disconnect();
  await missed;
  late.socket = await client(auth(room));
  const waiting = signal(late.socket, 'sketch:role');
  await ack(late.socket).emitWithAck('player:resume', { token:late.identity.token });
  assert.equal(await waiting, null);
  const next = await begin([players[0], players[2], late], restarted.state.roundId);
  assert.equal(next.guesser, players[2]);
  assert.ok(next.drawers.some(drawer => drawer.socket === late.socket));
  await finish(next);

  const closed = signal(late.socket, 'room:closed');
  assert.equal((await ack(host).emitWithAck('room:end')).ok, true);
  await closed;
  assert.ok(!io.sockets.adapter.rooms.has(`watch:${room.id}`));
  assert.ok(otherHost.connected && outsider.connected);
});

test('eight players each guess once before anyone repeats and replace all seven parts', async t => {
  const { host, display, players, addPlayer, begin, finish } = await setup(t, 1);
  assert.equal((await ack(host).emitWithAck('sketch:start')).ok, false);
  for (let i = 2; i <= 8; i++) players.push(await addPlayer('Player ' + (i === 2 ? 1 : i))); // Duplicate nickname, different identity.
  const extra = await addPlayer('Player 9');
  assert.equal((await ack(host).emitWithAck('sketch:start')).ok, false);
  const dropped = until(display, 'lobby:state', state => state.count === 8);
  extra.socket.disconnect();
  await dropped;

  const seen = new Set();
  let roundId;
  for (let i = 0; i < players.length; i++) {
    const turn = await begin(players, roundId);
    assert.ok(!seen.has(turn.guesser.identity.token));
    seen.add(turn.guesser.identity.token);
    const reveal = await finish(turn);
    assert.equal(reveal.layers.length, 7);
    assert.ok(reveal.layers.every(layer => 'strokes' in layer));
    roundId = reveal.roundId;
  }
  assert.equal(seen.size, 8);
  const repeated = await begin(players, roundId);
  assert.equal(repeated.guesser, players[0]);
});
