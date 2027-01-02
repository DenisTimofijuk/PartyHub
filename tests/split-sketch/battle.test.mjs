import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import test from 'node:test';
import { fixture, signal, until, watch } from '../support/rooms.mjs';
import { loadSketchTargets } from '../../dist/server/games/split-sketch/server/sketch-content.js';

const teams = ['red', 'blue'];
const ack = (socket, ...args) => socket.timeout(1500).emitWithAck(...args);
const settings = (socket, minutes = 7, mode = 'battle') => ack(socket, 'sketch:settings', { mode, minutes });
const submit = ({ socket, role }, id = role.roundId) =>
  ack(socket, 'sketch:submit', { roundId: id, strokes: ink(role) });
const answer = (socket, roundId, text) => ack(socket, 'sketch:answer', { roundId, text });
const ink = ({ bounds: [x, y] }) => [[[x + 3, y + 3], [x + 5, y + 7]]];
const ok = result => assert.equal(result.ok, true, result.message);
const rejected = result => assert.equal(result.ok, false);
const stateEvent = 'sketch:battle';

async function setup(t, count, durations) {
  const { client, createRoom } = await fixture(t, '', undefined, undefined, undefined, durations);
  async function roomSetup(count) {
    const room = await createRoom('/api/split-sketch-rooms');
    const connect = (host = false) => client({ auth: { game: 'split-sketch', roomId: room.id, hostToken: host ? room.hostToken : undefined } });
    const host = await connect(true);
    const display = await connect();
    let state;
    const history = [];
    display.on(stateEvent, next => { state = next; history.push(next); });
    const first = signal(display, stateEvent);
    await Promise.all([watch(host), watch(display), first]);
    const current = predicate => predicate(state) ? Promise.resolve(state) : until(display, stateEvent, predicate);
    const phase = (team, value, number) => current(view => view.phase === 'playing' && view.teams[team].phase === value
      && (number === undefined || view.teams[team].number === number));
    const players = [];
    function bind(player, socket) {
      player.socket = socket;
      socket.on('sketch:role', value => { player.role = value; player.roles.push(value); });
      socket.on('sketch:team-status', value => { player.status = value; });
    }
    async function add() {
      const player = { name: 'Player ' + (players.length + 1), roles: [] };
      bind(player, await connect());
      const reply = await ack(player.socket, 'player:join', { nickname: player.name });
      ok(reply);
      player.token = reply.token;
      players.push(player);
      return player;
    }
    async function resume(player) {
      player.socket.disconnect();
      bind(player, await connect());
      ok(await ack(player.socket, 'player:resume', { token: player.token }));
    }
    const start = () => ack(host, 'sketch:start');
    for (let i = 0; i < count; i++) await add();
    const choose = (player, team) => ack(player.socket, 'sketch:team', team);
    async function assign() {
      for (const [index, player] of players.entries()) ok(await choose(player, index < count / 2 ? 'red' : 'blue'));
    }
    async function turn(team, number) {
      const view = (await phase(team, 'drawing', number)).teams[team];
      const members = players.filter(player => player.socket.connected && player.status?.team === team);
      const roles = await Promise.all(members.map(player => player.role?.roundId === view.roundId ? player.role
        : until(player.socket, 'sketch:role', role => role?.roundId === view.roundId)));
      const guessers = members.filter((_, index) => roles[index].role === 'guesser');
      assert.equal(guessers.length, 1);
      const drawers = members.flatMap((player, index) => roles[index].role === 'drawer' ? [{ socket: player.socket, role: roles[index], player }] : []);
      return { guesser: guessers[0], drawers, id: view.roundId, target: drawers[0]?.role.target };
    }
    return { host, display, players, current, phase, add, resume, start, choose, assign, turn, history, get state() { return state; } };
  }
  return { ...await roomSetup(count), roomSetup };
}

test('battle lobby enforces authorization, two players per team, and all three durations', async t => {
  const room = await setup(t, 4);
  const { host, display, players, current, state, choose, start, assign } = room;
  assert.equal(state.mode, 'cooperative');
  assert.equal(state.minutes, 7);
  rejected(await settings(display));
  rejected(await choose(players[0], 'red'));
  rejected(await settings(host, 6));
  rejected(await ack(display, 'sketch:shuffle'));
  ok(await settings(host));
  rejected(await start());
  rejected(await choose(players[0], 'green'));
  await assign();
  ok(await choose(players[1], 'blue')); // 1 vs 3 is not a valid match.
  rejected(await start());
  ok(await ack(host, 'sketch:shuffle'));
  const ready = await current(view => view.phase === 'lobby' && view.roster.filter(player => player.team === 'red').length === 2);
  assert.equal(ready.roster.filter(player => player.team === 'blue').length, 2);
  for (const minutes of [5, 7, 10]) {
    ok(await settings(host, minutes));
    rejected(await ack(display, 'sketch:start'));
    ok(await start());
    const live = await current(view => view.phase === 'playing');
    assert.ok(live.remainingMs <= minutes * 60_000 && live.remainingMs > minutes * 60_000 - 1000);
    rejected(await settings(host));
    rejected(await ack(host, 'sketch:shuffle'));
    rejected(await choose(players[0], 'red'));
    rejected(await ack(display, 'sketch:lobby', live.gameId));
    ok(await ack(host, 'sketch:lobby', live.gameId));
    await current(view => view.phase === 'lobby');
  }
  ok(await settings(host, 7, 'cooperative'));
  const coop = signal(display, 'sketch:state');
  ok(await start());
  assert.equal((await coop).totalRounds, 4);
});

test('2v2 runs independently, restores both roles, and keeps draws and answers private', async t => {
  const room = await setup(t, 4, { drawing: 1200, guessing: 625, result: 120, battle: 3200 });
  const { host, display, current, phase, players, choose, start, assign, turn, add, resume, history } = room;
  const spectator = [];
  display.onAny((event, data) => { if (event === 'sketch:role' || event === 'sketch:team-status') spectator.push(data); });
  ok(await settings(host));
  await assign();
  ok(await start());
  const red = await turn('red', 1), blue = await turn('blue', 1);
  assert.notEqual(red.target, blue.target);
  const first = await current(view => view.phase === 'playing' && teams.every(team => view.teams[team].phase === 'drawing'));
  for (const view of Object.values(first.teams)) {
    assert.equal('layers' in view || 'answer' in view || 'answerLt' in view || 'target' in view || 'targetLt' in view, false);
  }
  for (const team of [red, blue]) {
    const { role, socket } = team.drawers[0];
    assert.deepEqual(Object.keys(team.guesser.role).sort(), ['phase', 'remainingMs', 'role', 'roundId'].sort());
    assert.equal(role.submitted, false);
    const target = loadSketchTargets().find(target => target.name === role.target);
    assert.equal(role.targetLt, target.nameLt);
    assert.equal(role.componentLt, target.parts.find(part => part.label === role.component).labelLt);
    assert.deepEqual(Object.keys(role).sort(),
      ['role', 'roundId', 'remainingMs', 'target', 'targetLt', 'component', 'componentLt', 'bounds', 'anchors', 'submitted'].sort());
    assert.ok(socket.connected);
  }
  rejected(await submit(red.drawers[0], blue.id));
  rejected(await ack(host, 'sketch:reset', red.id));
  rejected(await ack(host, 'sketch:next', red.id));
  rejected(await answer(red.guesser.socket, blue.id, blue.target));
  const late = await add();
  assert.deepEqual(late.status, { phase: 'playing', team: null });
  assert.equal(late.role, null);
  rejected(await choose(late, 'red'));

  const drawing = red.drawers[0];
  const saved = ink(drawing.role);
  drawing.socket.emit('sketch:draft', { roundId: red.id, strokes: saved });
  ok(await ack(drawing.socket, 'player:resume', { token: drawing.player.token })); // Validate the draft reached the server.
  await resume(drawing.player);
  assert.equal(drawing.player.status.team, 'red');
  const { remainingMs, draft, ...restored } = drawing.player.role;
  const { remainingMs: before, ...original } = drawing.role;
  assert.ok(remainingMs > 0 && remainingMs <= before);
  assert.deepEqual(restored, original);
  assert.deepEqual(draft, saved);
  assert.equal(drawing.player.role.roundId, red.id);
  ok(await submit({ socket: drawing.player.socket, role: drawing.player.role }));
  const firstGuess = await phase('red', 'guessing', 1);
  assert.equal(firstGuess.teams.blue.phase, 'drawing');
  assert.equal('answer' in firstGuess.teams.red || 'answerLt' in firstGuess.teams.red, false);
  await resume(red.guesser);
  assert.equal(red.guesser.role.phase, 'guessing');
  assert.equal(red.guesser.role.roundId, red.id);
  assert.equal(red.guesser.status.team, 'red');
  assert.deepEqual(await answer(red.guesser.socket, red.id, 'private wrong guess'), { ok: true, correct: false });
  await sleep(260);
  const answerLt = drawing.role.targetLt;
  const typed = `  ${answerLt.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase()}  `;
  const ownResult = until(red.guesser.socket, 'sketch:role', role => role?.role === 'result' && role.roundId === red.id);
  const attempts = await Promise.all([answer(red.guesser.socket, red.id, typed), answer(red.guesser.socket, red.id, typed)]);
  assert.equal(attempts.filter(result => result.ok && result.correct).length, 1);
  const redResult = await phase('red', 'result', 1);
  assert.equal(redResult.teams.red.answer, red.target);
  assert.equal(redResult.teams.red.answerLt, answerLt);
  assert.equal((await ownResult).answerLt, answerLt);
  assert.equal(redResult.teams.red.score, 1);
  assert.equal(redResult.teams.blue.score, 0);
  const redNext = await turn('red', 2);
  assert.equal(redNext.guesser, drawing.player);
  assert.notEqual(redNext.target, red.target);
  assert.notEqual(redNext.target, blue.target);
  rejected(await answer(red.guesser.socket, red.id, red.target));
  assert.equal(players[2].roles.some(role => role?.answer === red.target || role?.target === red.target || role?.answerLt === answerLt || role?.targetLt === answerLt), false);
  assert.equal(players[3].roles.some(role => role?.answer === red.target || role?.target === red.target || role?.answerLt === answerLt || role?.targetLt === answerLt), false);

  const blueGuessing = await phase('blue', 'guessing', 1);
  assert.equal(blueGuessing.teams.blue.usedDrafts, true);
  assert.deepEqual(blueGuessing.teams.blue.layers.filter(layer => 'strokes' in layer), [{ strokes: [] }]);
  const blueResult = await phase('blue', 'result', 1);
  assert.equal(blueResult.teams.blue.outcome, 'guessing-timeout');
  assert.equal(blueResult.teams.blue.answerLt, blue.drawers[0].role.targetLt);
  assert.equal(blueResult.teams.blue.score, 0);
  const blueNext = await turn('blue', 2);
  assert.equal(blueNext.guesser, blue.drawers[0].player);
  assert.notEqual(blueNext.target, blue.target);
  const final = await current(view => view.phase === 'finished');
  assert.deepEqual(final.scores, { red: 1, blue: 0 });
  assert.deepEqual(final.members, {
    red: players.slice(0, 2).map(player => player.name),
    blue: players.slice(2, 4).map(player => player.name),
  });
  assert.deepEqual(spectator, []);
  assert.equal(JSON.stringify(history).includes('private wrong guess'), false);
  ok(await ack(host, 'sketch:lobby', final.gameId));
  await current(view => view.phase === 'lobby');
  ok(await ack(host, 'sketch:shuffle')); // The late arrival makes five connected players.
  const reshuffled = await current(view => view.phase === 'lobby' && view.roster.every(player => player.team));
  assert.deepEqual(teams.map(team => reshuffled.roster.filter(player => player.team === team).length).sort(), [2, 3]);
});

test('unequal manual teams get one guesser and the right number of drawers per side', async t => {
  const { host, players, current, phase, add, choose, start, turn } =
    await setup(t, 5, { drawing: 5000, guessing: 3500 });
  ok(await settings(host));
  for (const [i, player] of players.slice(0, 4).entries()) ok(await choose(player, i < 2 ? 'red' : 'blue'));
  rejected(await start()); // A connected player still has no team.
  ok(await choose(players[4], 'blue'));

  ok(await start());
  const first = await current(view => view.phase === 'playing');
  const [red, blue] = await Promise.all([turn('red', 1), turn('blue', 1)]);
  assert.deepEqual([red.drawers.length, blue.drawers.length], [1, 2]);
  assert.notEqual(red.target, blue.target);
  ok(await submit(red.drawers[0]));
  const guessing = await phase('red', 'guessing', 1);
  assert.equal(guessing.teams.blue.phase, 'drawing');
  assert.equal((await answer(red.guesser.socket, red.id, red.target)).correct, true);
  assert.equal((await phase('red', 'result', 1)).teams.red.score, 1);
  ok(await ack(host, 'sketch:lobby', first.gameId));

  for (let i = 0; i < 3; i++) ok(await choose(await add(), 'blue'));
  ok(await start());
  const [small, large] = await Promise.all([turn('red', 1), turn('blue', 1)]);
  assert.deepEqual([small.drawers.length, large.drawers.length], [1, 5]);
  assert.equal(new Set(large.drawers.map(({ role }) => role.component)).size, 5);
  assert.notEqual(small.target, large.target);
});

test('3v3 keeps offline drawers and drafts, skips offline guessers, and resumes from a wait', async t => {
  const { host, current, phase, players, start, assign, turn, resume } =
    await setup(t, 6, { drawing: 780, guessing: 850, result: 85, battle: 6000 });
  ok(await settings(host));
  await assign();
  ok(await start());
  const red = await turn('red', 1);
  assert.equal(red.drawers.length, 2);
  assert.deepEqual(red.drawers.map(({ role }) => role.component).sort(),
    [...loadSketchTargets().find(target => target.name === red.target).parts].sort((a, b) => b.weight - a.weight)
      .slice(0, 2).map(part => part.label).sort());
  const [disconnected, manual] = red.drawers;
  const [[first, last]] = ink(disconnected.role);
  const draft = [[first, last, first]];
  disconnected.socket.emit('sketch:draft', { roundId: red.id, strokes: draft });
  ok(await ack(disconnected.socket, 'player:resume', { token: disconnected.player.token }));
  disconnected.socket.disconnect();
  ok(await submit(manual));
  const reveal = (await phase('red', 'guessing', 1)).teams.red;
  assert.equal(reveal.usedDrafts, true);
  assert.deepEqual(reveal.layers.filter(layer => 'strokes' in layer).map(layer => layer.strokes.length), [1, 1]);
  assert.ok(reveal.layers.some(layer => JSON.stringify(layer.strokes) === JSON.stringify(draft)));
  ok(await answer(red.guesser.socket, red.id, red.target));
  const second = await turn('red', 2);
  assert.equal(second.guesser, manual.player);
  assert.equal(second.drawers.length, 1); // The other fixed teammate is still assigned a part.
  const secondView = await current(view => view.phase === 'playing' && view.teams.red.phase === 'drawing'
    && view.teams.red.number === 2 && view.teams.red.offline === 1);
  assert.equal(secondView.teams.red.total, 2);
  const onlyDrawer = second.drawers[0].player;
  onlyDrawer.socket.disconnect(); // Leave only the current guesser connected.
  const waiting = await phase('red', 'waiting', 3);
  assert.ok(waiting.remainingMs < secondView.remainingMs);
  assert.equal(waiting.teams.red.score, 1);
  await resume(disconnected.player);
  const third = await turn('red', 3);
  assert.equal(third.guesser, disconnected.player);
  assert.equal(disconnected.player.status.team, 'red');
  assert.equal(third.drawers.length, 1);
  await resume(onlyDrawer);
  assert.equal(onlyDrawer.role.role, 'drawer');
  assert.equal(onlyDrawer.role.roundId, third.id);
  assert.equal(onlyDrawer.role.target, third.target);
  assert.equal(players[3].status.team, 'blue');
  ok(await ack(host, 'sketch:lobby', waiting.gameId));
});

test('4v4 assigns three distinct components per side and isolates a concurrent room', async t => {
  const { host, display, current, roomSetup, start, assign, turn } =
    await setup(t, 8, { drawing: 4000, guessing: 1000, result: 100, battle: 6500 });
  ok(await settings(host));
  await assign();
  ok(await start());
  const red = await turn('red', 1), blue = await turn('blue', 1);
  assert.notEqual(red.target, blue.target);
  for (const match of [red, blue]) {
    const picks = match.drawers.map(({ role }) => role.component).sort();
    const target = loadSketchTargets().find(candidate => candidate.name === match.target);
    assert.deepEqual(picks, [...target.parts].sort((a, b) => b.weight - a.weight).slice(0, 3).map(part => part.label).sort());
    assert.equal(new Set(picks).size, 3);
  }
  const other = await roomSetup(4);
  ok(await settings(other.host));
  await other.assign();
  ok(await other.start());
  const unrelated = await other.turn('red', 1);
  rejected(await submit(unrelated.drawers[0], red.id));
  const closed = signal(display, 'room:closed');
  ok(await ack(host, 'room:end'));
  await closed;
  ok(await submit(unrelated.drawers[0]));
  const stillRunning = await other.phase('red', 'guessing', 1);
  assert.equal(stillRunning.teams.red.roundId, unrelated.id);
  assert.equal(stillRunning.teams.blue.phase, 'drawing');
  assert.equal(other.display.connected, true);
  assert.equal((await current(view => view.phase === 'playing')).teams.red.roundId, red.id);
});

test('global deadline ends drawing, guessing and result intervals without late scoring or advancement', async t => {
  const { host, current, phase, history, start, assign, turn } =
    await setup(t, 4, { drawing: 2500, guessing: 1000, result: 1000, battle: 550 });
  ok(await settings(host));
  await assign();
  // First match: red is still drawing while blue is guessing when the global clock wins.
  ok(await start());
  const red = await turn('red', 1), blue = await turn('blue', 1);
  ok(await submit(blue.drawers[0]));
  const guessing = await phase('blue', 'guessing', 1);
  assert.equal(guessing.teams.red.phase, 'drawing');
  assert.ok(guessing.teams.blue.remainingMs <= guessing.remainingMs + 1);
  const final = await current(view => view.phase === 'finished');
  assert.deepEqual(final.scores, { red: 0, blue: 0 });
  rejected(await answer(blue.guesser.socket, blue.id, blue.target));
  rejected(await submit(red.drawers[0]));
  const frozen = history.length;
  await sleep(45);
  assert.equal(history.length, frozen);

  // Replay: red scores once. Its result delay would finish after the match.
  ok(await ack(host, 'sketch:lobby', final.gameId));
  await current(view => view.phase === 'lobby');
  ok(await start());
  const replay = await turn('red', 1);
  assert.equal(replay.guesser, red.guesser);
  assert.notEqual(replay.id, red.id);
  const replayLive = await current(view => view.phase === 'playing');
  assert.notEqual(replayLive.gameId, final.gameId);
  assert.equal(replayLive.teams.red.score, 0);
  ok(await submit(replay.drawers[0]));
  await phase('red', 'guessing', 1);
  ok(await answer(replay.guesser.socket, replay.id, replay.target));
  const result = await phase('red', 'result', 1);
  assert.ok(result.teams.red.remainingMs <= result.remainingMs + 1);
  const end = await current(view => view.phase === 'finished');
  assert.deepEqual(end.scores, { red: 1, blue: 0 });
  rejected(await answer(replay.guesser.socket, replay.id, replay.target));
  rejected(await ack(host, 'sketch:next', replay.id));
  const stopped = history.length;
  await sleep(700);
  assert.equal(history.length, stopped); // No result interval or local due callback advanced the match.
});

test('team target history exhausts the unused pool without taking the opponent reservation', async t => {
  const { host, current, phase, start, assign, turn } =
    await setup(t, 4, { drawing: 8000, guessing: 1500, result: 25, battle: 10_000 });
  ok(await settings(host));
  await assign();
  ok(await start());
  const blue = await turn('blue', 1);
  const seen = new Set();
  for (let number = 1; number <= 19; number++) {
    const red = await turn('red', number);
    assert.notEqual(red.target, blue.target);
    assert.equal(seen.has(red.target), number === 19);
    seen.add(red.target);
    ok(await submit(red.drawers[0]));
    await phase('red', 'guessing', number);
    ok(await answer(red.guesser.socket, red.id, red.target));
  }
  const ended = await current(view => view.phase === 'playing' && view.teams.red.score === 19);
  assert.equal(seen.size, 18);
  ok(await ack(host, 'sketch:lobby', ended.gameId));
  await current(view => view.phase === 'lobby');
  ok(await start());
  const fresh = await turn('red', 1);
  const freshBlue = await turn('blue', 1);
  assert.notEqual(fresh.target, freshBlue.target);
  assert.deepEqual(Object.values((await current(view => view.phase === 'playing')).teams).map(view => view.score), [0, 0]);
});

test('a target remains reserved while its answer is still on the other team’s panel', async t => {
  const { host, current, phase, start, assign, turn } =
    await setup(t, 4, { drawing: 2500, guessing: 800, result: 380, battle: 2500 });
  ok(await settings(host));
  await assign();
  ok(await start());
  const red = await turn('red', 1), blue = await turn('blue', 1);
  ok(await submit(red.drawers[0]));
  await phase('red', 'guessing', 1);
  ok(await answer(red.guesser.socket, red.id, red.target));
  await sleep(145);
  ok(await submit(blue.drawers[0]));
  await phase('blue', 'guessing', 1);
  ok(await answer(blue.guesser.socket, blue.id, blue.target));
  const overlap = await current(view => view.phase === 'playing' && view.teams.red.phase === 'drawing'
    && view.teams.red.number === 2 && view.teams.blue.phase === 'result');
  assert.equal(overlap.teams.blue.answer, blue.target);
  const next = await turn('red', 2);
  assert.notEqual(next.target, blue.target);
  assert.notEqual(next.target, red.target);
});

test('live team rosters publish connection changes during guessing without changing seats', async t => {
  const room = await setup(t, 4, { drawing: 10_000, guessing: 10_000, battle: 20_000 });
  await settings(room.host);
  await room.assign();
  ok(await room.start());
  const red = await room.turn('red', 1);
  ok(await submit(red.drawers[0]));
  const before = await room.phase('red', 'guessing', 1);
  const seat = red.guesser.name;
  assert.deepEqual(before.roster.red.find(player => player.nickname === seat), { nickname: seat, connected: true });
  assert.equal(before.roster.blue.length, 2);

  red.guesser.socket.disconnect();
  const offline = await room.current(view => view.phase === 'playing'
    && view.roster.red.some(player => player.nickname === seat && !player.connected));
  assert.equal(offline.teams.red.phase, 'guessing');
  assert.equal(offline.teams.red.roundId, red.id);
  assert.deepEqual(offline.roster.blue, before.roster.blue);

  await room.resume(red.guesser);
  const back = await room.current(view => view.phase === 'playing'
    && view.roster.red.some(player => player.nickname === seat && player.connected));
  assert.deepEqual(back.roster.red, before.roster.red);
  assert.equal(back.teams.red.roundId, red.id);
  ok(await answer(red.guesser.socket, red.id, red.target));
});

test('a paused team guesser cannot extend the competitive deadline or block the other team', async t => {
  const room = await setup(t,4,{drawing:1200,guessing:1000,result:150,battle:1000});
  const {host,current,phase,assign,start,turn} = room;
  ok(await settings(host)); await assign(); ok(await start());
  const red=await turn('red',1), blue=await turn('blue',1);
  ok(await submit(red.drawers[0])); ok(await submit(blue.drawers[0]));
  await phase('red','guessing',1);
  red.guesser.socket.disconnect();
  const waiting=await current(s=>s.phase==='playing' && s.teams.red.paused===true);
  assert.equal(waiting.teams.red.roundId,red.id);
  ok(await answer(blue.guesser.socket,blue.id,blue.target));
  assert.deepEqual((await current(s=>s.phase==='finished')).scores,{red:0,blue:1});
});
