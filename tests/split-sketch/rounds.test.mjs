import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import test from 'node:test';
import { fixture, signal, watch, until } from '../support/rooms.mjs';
import { loadSketchTargets } from '../../dist/server/games/split-sketch/server/sketch-content.js';

const api = '/api/split-sketch-rooms';
const auth = ({ id, hostToken }, host = false) => ({ auth: { game: 'split-sketch', roomId: id, hostToken: host ? hostToken : undefined } });
const ack = socket => socket.timeout(1500);
const stage = (socket, phase) => until(socket, 'sketch:state', state => state.phase === phase);
const submit = (socket, roundId, strokes) => ack(socket).emitWithAck('sketch:submit', { roundId, strokes });
const answer = (socket, roundId, text) => ack(socket).emitWithAck('sketch:answer', { roundId, text });
const untimed = ({ remainingMs, ...state }) => {
  assert.ok(remainingMs > 0);
  return state;
};
const gameFields = ({ gameId, number, totalRounds, score }) => ({ gameId, number, totalRounds, score });
const within = ({ bounds: [x, y] }, offset = 0) => [[[x + 5, y + 6 + offset], [x + 18, y + 15 + offset]]];

async function authored(name) {
  const root = new URL(`../../dist/server/games/split-sketch/server/content/${name.toLowerCase().replaceAll(' ', '-')}`, import.meta.url);
  const { nameLt, parts } = JSON.parse(await readFile(new URL(root.href + '.json'), 'utf8'));
  const svg = await readFile(new URL(root.href + '.svg'), 'utf8');
  return parts.map(part => ({
    ...part, nameLt,
    original: { paths: [...svg.match(new RegExp(`<g id="${part.id}">([\\s\\S]*?)</g>`))[1]
      .matchAll(/<path d="([^"]+)"/g)].map(match => match[1]) },
  }));
}

async function setup(t, count, durations) {
  const { url, io, client, createRoom } = await fixture(t, '', undefined, undefined, undefined, durations);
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
    const roles = active.map(({ socket }) => until(socket, 'sketch:role', role =>
      role?.role === 'guesser' && role.phase === 'drawing' || role?.role === 'drawer' && !role.submitted));
    const drawing = stage(display, 'drawing');
    assert.deepEqual(await (id ? ack(host).emitWithAck('sketch:next', id) : ack(host).emitWithAck('sketch:start')), { ok: true });
    const state = await drawing;
    const assignments = await Promise.all(roles);
    const guessers = assignments.map((role, index) => ({ role, index })).filter(({ role }) => role.role === 'guesser');
    assert.equal(guessers.length, 1);
    const [{ index, role }] = guessers;
    assert.deepEqual(untimed(role), { role: 'guesser', roundId: state.roundId, phase: 'drawing' });
    assert.deepEqual(untimed(state), { ...gameFields(state), phase: 'drawing', roundId: role.roundId, guesser: active[index].identity.nickname,
      total: active.length - 1, submitted: 0, offline: 0,
      roster: [active[index], ...active.filter((_,i)=>i!==index)].map(p=>({nickname:p.identity.nickname,connected:true})) });
    const drawers = assignments.flatMap((entry, i) => entry.role === 'drawer' ? [{ role: entry, socket: active[i].socket }] : []);
    const target = await authored(drawers[0].role.target);
    const top = [...target].sort((a, b) => b.weight - a.weight).slice(0, drawers.length).map(part => part.label).sort();
    assert.deepEqual(drawers.map(({ role }) => role.component).sort(), top);
    for (const { role } of drawers) {
      const part = target.find(part => part.label === role.component);
      assert.deepEqual(role.bounds, part.bounds);
      assert.deepEqual(role.anchors, part.anchors);
      assert.equal(role.componentLt, part.labelLt);
      assert.equal(role.targetLt, part.nameLt);
      assert.deepEqual(Object.keys(role).sort(),
        ['role', 'roundId', 'remainingMs', 'target', 'targetLt', 'component', 'componentLt', 'bounds', 'anchors', 'submitted'].sort());
      assert.equal(role.target, drawers[0].role.target);
      assert.equal(role.submitted, false);
    }
    return { guesser: active[index], drawers, state, target };
  }
  async function reveal({ guesser, drawers, state, target }, makeDrawing = within) {
    const privateReveal = until(guesser.socket, 'sketch:role', role => role?.role === 'guesser' && role.phase === 'guessing');
    const publicReveal = stage(display, 'guessing');
    const replacement = new Map();
    for (const [i, { role, socket }] of drawers.entries()) {
      const strokes = makeDrawing(role, i);
      replacement.set(role.component, { strokes });
      assert.deepEqual(await submit(socket, role.roundId, strokes), { ok: true });
    }
    assert.deepEqual(untimed(await privateReveal), { role:'guesser', roundId:state.roundId, phase:'guessing' });
    const reveal = await publicReveal;
    assert.deepEqual(untimed(reveal), { ...gameFields(state), phase:'guessing', roundId:state.roundId, guesser:state.guesser, usedDrafts:false,
      layers:target.map(part => replacement.get(part.label) ?? part.original), roster:state.roster });
    return reveal;
  }
  async function solve(turn, text = turn.drawers[0].role.target) {
    const result = stage(display, 'result');
    const correct = turn.drawers[0].role.target;
    assert.deepEqual(await answer(turn.guesser.socket, turn.state.roundId, `  ${text.toUpperCase()}  `), { ok:true, correct:true });
    const final = await result;
    assert.equal(final.answer,correct);
    assert.equal(final.answerLt,turn.drawers[0].role.targetLt);
    assert.equal(final.outcome,'correct');
    assert.equal(final.score,turn.state.score + 1);
    return final;
  }
  return { url, io, client, createRoom, room, host, display, players, addPlayer, begin, reveal, solve };
}

test('built animal pack loads all approved targets with enough parts for every group size', async () => {
  const targets = loadSketchTargets();
  assert.deepEqual(targets.map(target => target.name).sort(), [
    'Camel', 'Cow', 'Crocodile', 'Deer', 'Dog', 'Donkey', 'Elephant', 'Fox', 'Giraffe', 'Goat',
    'Hippopotamus', 'Horse', 'Kangaroo', 'Llama', 'Monitor lizard', 'Rabbit', 'Rhinoceros', 'Sheep', 'Wolf',
  ].sort());
  for (const target of targets) {
    const parts = await authored(target.name);
    assert.deepEqual(target.parts.map(part => ({ id: part.id, paths: part.paths })),
      parts.map(part => ({ id: part.id, paths: part.original.paths })));
    assert.equal(new Set(parts.map(part => part.id)).size, parts.length);
  }
  for (let players = 2; players <= 8; players++) {
    assert.equal(targets.filter(target => target.parts.length >= players - 1).length, 19);
  }
  assert.ok(targets.find(target => target.name === 'Rhinoceros').answers.has('rhino'));
  assert.ok(!targets.find(target => target.name === 'Donkey').answers.has('horse'));
});

test('two-player game validates private answers, scores once, and replays without reconnecting', async t => {
  const { url, client, room, host, display, players, begin, reveal, solve } = await setup(t, 2);
  const spectator = [];
  display.onAny((event, data) => { if (event.startsWith('sketch:')) spectator.push([event, data]); });
  assert.equal((await ack(display).emitWithAck('sketch:start')).ok, false);
  const turn = await begin();
  assert.ok(turn.state.remainingMs > 89_000 && turn.state.remainingMs <= 90_000);
  const [{ role }] = turn.drawers;
  assert.equal((await submit(display, role.roundId, within(role))).ok, false);
  assert.equal((await submit(turn.guesser.socket, role.roundId, within(role))).ok, false);
  assert.equal((await answer(turn.guesser.socket, role.roundId, role.target)).ok, false);
  assert.equal((await ack(host).emitWithAck('sketch:next', role.roundId)).ok, false);
  assert.equal((await submit(players[1].socket, role.roundId, [[[0,0]]])).ok, false);
  await sleep(175);
  assert.equal((await submit(players[1].socket, role.roundId, Array(65).fill([[40,40]]))).ok, false);
  await sleep(175);
  assert.equal((await submit(players[1].socket, role.roundId, [Array(1001).fill([40,40])])).ok, false);
  await sleep(175);
  assert.deepEqual(spectator, [['sketch:state', turn.state]]);

  const strokes = [Array.from({ length: 950 }, (_, i) => [role.bounds[0]+i%36, role.bounds[1]+i%34])];
  const composite = await reveal(turn, () => strokes);
  assert.ok(composite.remainingMs > 29_000 && composite.remainingMs <= 30_000);
  assert.deepEqual(await submit(players[1].socket, role.roundId, within(role)), { ok: true });
  assert.equal((await ack(display).emitWithAck('sketch:next', role.roundId)).ok, false);

  const publicDisplay = await client(auth(room));
  const recovered = stage(publicDisplay, 'guessing');
  await watch(publicDisplay);
  assert.deepEqual(untimed(await recovered), untimed(composite));
  for (const { player, expected } of [
    { player: players[0], expected: { role:'guesser', roundId:role.roundId, phase:'guessing' } },
    { player: players[1], expected: { role:'drawer-waiting', roundId:role.roundId } },
  ]) {
    player.socket.disconnect();
    player.socket = await client(auth(room));
    const restored = signal(player.socket, 'sketch:role');
    assert.deepEqual(await ack(player.socket).emitWithAck('player:resume', { token:player.identity.token }), player.identity);
    const current = await restored;
    assert.deepEqual('remainingMs' in current ? untimed(current) : current, expected);
  }

  assert.equal((await answer(display,role.roundId,role.target)).ok,false);
  assert.equal((await answer(players[1].socket,role.roundId,role.target)).ok,false);
  assert.equal((await answer(players[0].socket,role.roundId,{})).ok,false);
  await sleep(275);
  assert.equal((await answer(players[0].socket,role.roundId,'a'.repeat(81))).ok,false);
  await sleep(275);
  assert.deepEqual(await answer(players[0].socket,role.roundId,'not an animal'),{ok:true,correct:false});
  assert.equal((await answer(players[0].socket,role.roundId,role.target)).ok,false); // Rate limited.
  await sleep(275);
  const ownResult = signal(players[0].socket,'sketch:role');
  const firstResult = stage(display,'result');
  const competing = await Promise.all([
    answer(players[0].socket,role.roundId,'  '+role.target.toUpperCase()+'  '),
    answer(players[0].socket,role.roundId,role.target),
  ]);
  assert.equal(competing.filter(reply=>reply.ok && reply.correct).length,1);
  const result = await firstResult;
  assert.equal(result.score,1);
  assert.deepEqual(result.layers,composite.layers);
  assert.deepEqual(await ownResult,{...gameFields(result), role:'result', roundId:role.roundId, outcome:'correct',answer:role.target,answerLt:role.targetLt});
  const next = await begin(players, role.roundId);
  assert.notEqual(next.guesser, turn.guesser);
  assert.notEqual(next.drawers[0].role.target, turn.drawers[0].role.target);
  assert.equal((await submit(next.drawers[0].socket, role.roundId, within(next.drawers[0].role))).ok, false);
  assert.equal((await answer(next.guesser.socket,role.roundId,role.target)).ok,false);
  await reveal(next);
  const final = await solve(next, next.drawers[0].role.targetLt.normalize('NFD'));
  assert.deepEqual(gameFields(final),{gameId:result.gameId,number:2,totalRounds:2,score:2});
  assert.equal((await ack(host).emitWithAck('sketch:next', next.state.roundId)).ok,false);
  const lobby = stage(display,'lobby');
  assert.equal((await ack(host).emitWithAck('sketch:lobby',final.gameId)).ok,true);
  assert.deepEqual(await lobby,{phase:'lobby'});
  const replay = await begin();
  assert.equal(replay.guesser, turn.guesser);
  assert.notEqual(replay.state.gameId,final.gameId);
  assert.equal(replay.state.score,0);
  assert.equal(replay.state.number,1);
  assert.equal(spectator.some(([event]) => event === 'sketch:role'), false);
  for (const path of ['server/content/horse.svg', 'server/content/monitor-lizard.json', 'preview/']) {
    assert.equal((await fetch(url+'/src/games/split-sketch/' + path)).status, 404);
  }
});

test('three-player rounds freeze participants, skip offline guessers and reset without consuming a turn', async t => {
  const { client, io, createRoom, room, host, display, players, addPlayer, begin, reveal, solve } = await setup(t, 3);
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
  assert.deepEqual(untimed(await roleRestored), untimed(originalRole));

  const cleared = signal(turn.guesser.socket, 'sketch:role');
  assert.equal((await ack(host).emitWithAck('sketch:reset', turn.state.roundId)).ok, true);
  assert.equal(await cleared, null);
  const lateGone = until(display, 'lobby:state', state => state.count === 3);
  late.socket.disconnect();
  await lateGone;
  const restarted = await begin();
  assert.equal(restarted.guesser, turn.guesser);
  await reveal(restarted);
  await solve(restarted);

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
  await reveal(next);
  await solve(next);

  const closed = signal(late.socket, 'room:closed');
  assert.equal((await ack(host).emitWithAck('room:end')).ok, true);
  await closed;
  assert.ok(!io.sockets.adapter.rooms.has(`watch:${room.id}`));
  assert.ok(otherHost.connected && outsider.connected);
});

test('eight players each guess once, replace all seven parts, and see eight distinct animals', async t => {
  const { host, display, players, addPlayer, begin, reveal, solve } = await setup(t, 1);
  assert.equal((await ack(host).emitWithAck('sketch:start')).ok, false);
  for (let i = 2; i <= 8; i++) players.push(await addPlayer('Player ' + (i === 2 ? 1 : i))); // Duplicate nickname, different identity.
  const extra = await addPlayer('Player 9');
  assert.equal((await ack(host).emitWithAck('sketch:start')).ok, false);
  const dropped = until(display, 'lobby:state', state => state.count === 8);
  extra.socket.disconnect();
  await dropped;

  const seen = new Set();
  const animals = new Set();
  let roundId;
  for (let i = 0; i < players.length; i++) {
    const turn = await begin(players, roundId);
    assert.ok(!seen.has(turn.guesser.identity.token));
    seen.add(turn.guesser.identity.token);
    animals.add(turn.drawers[0].role.target);
    const composite = await reveal(turn);
    assert.equal(composite.layers.length, 7);
    assert.ok(composite.layers.every(layer => 'strokes' in layer));
    await solve(turn);
    roundId = composite.roundId;
  }
  assert.equal(seen.size, 8);
  assert.equal(animals.size, 8);
  assert.equal((await ack(host).emitWithAck('sketch:next', roundId)).ok,false);
});

test('drawing deadline uses private drafts (including blanks) and always starts guessing', async t => {
  const { client, room, host, display, players, begin, reveal, solve } = await setup(t, 3, { drawing: 550, guessing: 350 });
  const first = await begin();
  assert.ok(first.state.remainingMs <= 550);
  const automatic = stage(display, 'guessing');
  const [submitted, sketching] = first.drawers;
  const manual = within(submitted.role);
  const saved = within(sketching.role, 3);
  const name = sketching.role.target;
  const id = first.state.roundId;
  const guesserEvents = [];
  first.guesser.socket.onAny((event, data) => { if (event === 'sketch:role') guesserEvents.push(data); });

  submitted.socket.emit('sketch:draft', { roundId:id, strokes:within(submitted.role, 5) });
  assert.deepEqual(await submit(submitted.socket,id,manual),{ok:true});
  // A new draft cannot replace a manual submission.
  submitted.socket.emit('sketch:draft', { roundId:id, strokes:[] });
  sketching.socket.emit('sketch:draft', { roundId:id, strokes:saved });
  sketching.socket.emit('sketch:draft', { roundId:id, strokes:[[[0,0]]] }); // Outside assigned bounds.
  sketching.socket.emit('sketch:draft', { roundId:'old-round', strokes:[] });
  first.guesser.socket.emit('sketch:draft', { roundId:id, strokes:[] });
  const savedRole = signal(sketching.socket,'sketch:role');
  const player = players.find(p => p.socket === sketching.socket);
  await ack(player.socket).emitWithAck('player:resume',{token:player.identity.token}); // Same-socket barrier.
  const role = await savedRole;
  assert.deepEqual(role.draft,saved);
  assert.equal(role.submitted,false);
  assert.deepEqual(guesserEvents,[]);

  const offline = until(display,'sketch:state',state=>state.phase==='drawing' && state.offline===1);
  player.socket.disconnect();
  const drawing = await offline;
  assert.equal(drawing.submitted,1);
  assert.equal('layers' in drawing,false);
  assert.equal('answer' in drawing,false);
  const composite = await automatic;
  assert.equal(composite.usedDrafts,true);
  assert.equal(composite.score,0);
  assert.equal(composite.remainingMs > 0 && composite.remainingMs <= 350,true);
  assert.equal('answer' in composite,false);
  assert.deepEqual(composite.layers,first.target.map(part=>part.label===submitted.role.component
    ? {strokes:manual} : part.label===sketching.role.component ? {strokes:saved} : part.original));
  player.socket = await client(auth(room));
  const resumedRole = signal(player.socket,'sketch:role');
  await ack(player.socket).emitWithAck('player:resume',{token:player.identity.token});
  assert.deepEqual(await resumedRole,{role:'drawer-waiting',roundId:id});
  assert.equal((await submit(player.socket,id,within(sketching.role,6))).ok,false);
  const result1 = await solve(first);
  assert.equal(result1.answer,name);
  assert.deepEqual(result1.layers,composite.layers);

  const second = await begin(players,id);
  assert.equal(second.guesser,players[1]);
  const blankReveal = stage(display,'guessing');
  const cleared = second.drawers[0];
  cleared.socket.emit('sketch:draft',{roundId:second.state.roundId,strokes:within(cleared.role)});
  cleared.socket.emit('sketch:draft',{roundId:second.state.roundId,strokes:[]});
  // One drawer cleared their canvas; the other never drew. Neither part uses original art.
  const blank = await blankReveal;
  assert.equal(blank.usedDrafts,true);
  const drawnParts = new Set(second.drawers.map(drawer=>drawer.role.component));
  assert.deepEqual(blank.layers,second.target.map(part=>drawnParts.has(part.label) ? {strokes:[]} : part.original));
  const result2 = await stage(display,'result');
  assert.equal(result2.outcome,'guessing-timeout');
  assert.equal(result2.score,1);
  assert.deepEqual(result2.layers,blank.layers);
  assert.equal((await answer(second.guesser.socket,result2.roundId,result2.answer)).ok,false);

  const third = await begin(players,result2.roundId);
  assert.equal(third.guesser,players[2]);
  await reveal(third);
  const final = await solve(third);
  assert.deepEqual(gameFields(final),{gameId:result1.gameId,number:3,totalRounds:3,score:2});
  assert.equal((await ack(host).emitWithAck('sketch:next',final.roundId)).ok,false);
});

test('cancel and end clear live deadlines without affecting another room', async t => {
  const { io, client, createRoom, host, display, players, begin, reveal, solve } = await setup(t, 2,
    { drawing: 500, guessing: 850 });
  const turn = await begin();
  const oldGuessing = await reveal(turn);
  const oldDeadline = performance.now() + oldGuessing.remainingMs;
  const canceled = stage(display,'lobby');
  assert.equal((await ack(host).emitWithAck('sketch:reset',turn.state.roundId)).ok,true);
  assert.deepEqual(await canceled,{phase:'lobby',resume:gameFields(turn.state)});
  await sleep(250);
  const restarted = await begin();
  assert.equal(restarted.guesser,turn.guesser);
  assert.notEqual(restarted.drawers[0].role.target, turn.drawers[0].role.target);
  await reveal(restarted);
  await sleep(Math.max(0, oldDeadline + 30 - performance.now()));
  const scored = await solve(restarted);
  assert.equal(scored.score,1);
  const second = await begin(players,restarted.state.roundId);
  const active = stage(display,'lobby');
  assert.equal((await ack(host).emitWithAck('sketch:reset',second.state.roundId)).ok,true);
  assert.deepEqual((await active).resume,{...gameFields(second.state),score:1});
  const fresh = await begin();
  assert.equal(fresh.guesser,second.guesser);
  await reveal(fresh);

  const otherRoom = await createRoom(api);
  const otherHost = await client(auth(otherRoom,true));
  await watch(otherHost);
  for (const nickname of ['Other A','Other B']) {
    const other = await client(auth(otherRoom));
    assert.equal((await ack(other).emitWithAck('player:join',{nickname})).ok,true);
  }

  const otherDrawing = stage(otherHost,'drawing');
  assert.equal((await ack(otherHost).emitWithAck('sketch:start')).ok,true);
  const otherRound = await otherDrawing;
  const reset = stage(display,'lobby');
  assert.equal((await ack(host).emitWithAck('sketch:lobby',fresh.state.gameId)).ok,true);
  assert.deepEqual(await reset,{phase:'lobby'});
  const replay = await begin();
  assert.equal(replay.state.score,0);
  assert.equal(replay.guesser,players[0]);
  assert.equal((await ack(host).emitWithAck('sketch:lobby',fresh.state.gameId)).ok,false);
  const ourId = io.sockets.sockets.get(host.id).data.roomId;
  const closed = signal(display,'room:closed');
  const otherReveal = stage(otherHost,'guessing');
  assert.equal((await ack(host).emitWithAck('room:end')).ok,true);
  await closed;
  assert.equal((await otherReveal).roundId,otherRound.roundId);
  assert.ok(otherHost.connected);
  assert.ok(!io.sockets.adapter.rooms.has(`watch:${ourId}`));
});

test('a disconnected current guesser freezes guessing time and resumes the same composite', async t => {
  const {client,room,display,begin,reveal,solve} = await setup(t,2,{drawing:1000,guessing:400});
  const turn = await begin();
  const open = await reveal(turn);
  const waiting = until(display,'sketch:state',s=>s.phase==='guessing' && s.paused);
  turn.guesser.socket.disconnect();
  const paused = await waiting;
  assert.equal(paused.roundId,open.roundId);
  assert.deepEqual(paused.layers,open.layers);
  assert.ok(paused.roster.some(p=>p.nickname===open.guesser && !p.connected));
  await sleep(550);
  const watcher = await client(auth(room));
  const held = until(watcher,'sketch:state',s=>s.paused);
  await watch(watcher);
  assert.equal((await held).remainingMs,paused.remainingMs);
  turn.guesser.socket = await client(auth(room));
  const resumed = until(display,'sketch:state',s=>s.phase==='guessing' && !s.paused);
  assert.equal((await ack(turn.guesser.socket).emitWithAck('player:resume',{token:turn.guesser.identity.token})).ok,true);
  assert.equal((await resumed).roundId,open.roundId);
  assert.equal((await solve(turn)).score,1);
});
