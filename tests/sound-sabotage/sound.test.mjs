import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fixture, until, signal } from '../support/rooms.mjs';
import { loadSoundContent } from '../../dist/server/games/sound-sabotage/server/sound-content.js';

const game = 'sound-sabotage', api = '/api/sound-sabotage-rooms';
const content = loadSoundContent();
const ack = (p, event, ...args) => p.socket.timeout(1500).emitWithAck(event, ...args);
const last = p => p.states.at(-1), secret = p => p.secrets.at(-1);
async function room(t, count = 4, options = {}) {
  const f = await fixture(t, '', undefined, undefined, undefined, undefined, undefined, { random: () => .999, ...options });
  const created = await f.createRoom(api);
  async function connect(host = false, target = created) {
    const socket = await f.client({ auth: { game, roomId: target.id, hostToken: host ? target.hostToken : undefined } });
    const trace = { socket, states: [], secrets: [] };
    socket.on('sabotage:state', view => trace.states.push(view));
    socket.on('sabotage:private', view => trace.secrets.push(view));
    const watched = signal(socket, 'sabotage:state');
    socket.emit('lobby:watch'); await watched;
    return trace;
  }
  const host = await connect(true), display = await connect(), players = [];
  for (let i = 0; i < count; i++) {
    const p = await connect();
    Object.assign(p, await ack(p, 'player:join', { nickname: 'Player ' + (i + 1) }));
    assert.equal(p.ok, true); players.push(p);
  }
  return { ...f, created, host, display, players, connect };
}
async function phase(p, expected) {
  return last(p)?.phase === expected ? last(p) : until(p.socket, 'sabotage:state', s => s.phase === expected);
}
async function pick(p, key, sound = secret(p).sounds.find(sound => !secret(p).taken.includes(sound.id)).id) {
  return ack(p, 'sabotage:select', { key, sound });
}
async function play(f, key) {
  assert.equal((await ack(f.display, 'sabotage:play', { key })).ok, false);
  const started = await ack(f.host, 'sabotage:play', { key });
  assert.equal(started.ok, true);
  assert.ok(started.clips.every(url => url.startsWith('/sound-sabotage/sounds/')));
  assert.equal((await ack(f.host, 'sabotage:played', { key })).ok, true);
  await phase(f.display, 'guessing');
  return started.clips;
}
function targetOf(player) {
  return content.scenarios.find(s => s.name.en === secret(player).target.en);
}

test('all mapped local files are served as MP3; scenario map remains private', async t => {
  const f = await room(t, 0);
  assert.equal(content.available, true);
  assert.equal(content.scenarios.length, 10);
  assert.equal(Object.keys(content.sounds).length, 50);
  assert.equal(new Set(Object.values(content.sounds).map(s => s.file)).size, 50);
  for (const [id, s] of Object.entries(content.sounds)) {
    const response = await fetch(f.url + '/sound-sabotage/sounds/' + s.file, { method: 'HEAD' });
    assert.equal(response.status, 200, id);
    assert.equal(response.headers.get('content-type'), 'audio/mpeg');
  }
  for (const path of ['/sound-sabotage', '/sound-sabotage/' + f.created.id, '/sound-sabotage/' + f.created.id + '/join']) {
    assert.equal((await fetch(f.url + path)).status, 200);
  }
  assert.equal((await fetch(f.url + '/sound-sabotage/server/content/scenarios.json')).status, 404);
  assert.equal((await fetch(f.url + '/sound-sabotage/sounds/missing.mp3')).status, 404);
});
test('four-player full match rotates roles, isolates secrets, rejects stale inputs and replays', async t => {
  const f = await room(t);
  const { host, display, players } = f;
  assert.equal((await ack(display, 'sabotage:start')).ok, false);
  assert.equal((await ack(host, 'sabotage:start')).ok, true);
  const targets = new Set(), guessers = new Set(), saboteurs = new Set();
  for (let n = 0; n < 4; n++) {
    const choosing = await phase(display, 'choosing');
    const key = choosing.round.key;
    // Wait for the private snapshot, which follows public state.
    await Promise.all(players.map(p => secret(p)?.key === key ? null : until(p.socket, 'sabotage:private', v => v?.key === key)));
    const guesser = players.find(p => secret(p).role === 'guesser');
    const saboteur = players.find(p => secret(p).role === 'saboteur');
    const designers = players.filter(p => secret(p).role === 'designer');
    const target = targetOf(saboteur);
    targets.add(target.id); guessers.add(guesser.nickname); saboteurs.add(saboteur.nickname);
    assert.equal(designers.length, 2);
    assert.deepEqual(secret(guesser), { key, role: 'guesser' });
    assert.equal(secret(designers[0]).decoy, undefined);
    assert.equal(secret(saboteur).sounds.length, 10);
    assert.deepEqual(secret(designers[0]).sounds, secret(saboteur).sounds);
    assert.equal(host.secrets.length + display.secrets.length, 0);
    assert.doesNotMatch(JSON.stringify(choosing), /"target"|"decoy"|"sounds"|"saboteur"|"answers"|"file"/i);
    assert.equal((await ack(guesser, 'sabotage:select', { key, sound: secret(saboteur).sounds[0].id })).ok, false);
    assert.equal((await pick(saboteur, key, 'unknown')).ok, false);
    assert.equal((await pick(saboteur, key)).ok, true);
    assert.equal((await pick(saboteur, key)).ok, false);
    for (const [i, designer] of designers.entries()) assert.equal((await pick(designer, key, secret(designer).sounds[i + 1].id)).ok, true);
    const listening = await phase(display, 'listening');
    assert.equal(listening.round.clipCount, 3);
    assert.equal(listening.round.result, null);
    assert.equal((await ack(guesser, 'sabotage:guess', { key, answer: target.id })).ok, false);
    assert.equal((await play(f, key)).length, 3);
    if (!secret(guesser)?.answers) await until(guesser.socket, 'sabotage:private', s => s?.answers);
    assert.equal(secret(guesser).answers.length, 4);
    assert.equal(secret(guesser).target, undefined);
    assert.ok(secret(guesser).answers.some(s => s.id === target.relatedScenarioId));
    assert.equal((await ack(saboteur, 'sabotage:guess', { key, answer: target.id })).ok, false);
    const answer = n % 2 ? target.relatedScenarioId : target.id;
    assert.equal((await ack(guesser, 'sabotage:guess', { key, answer })).ok, true);
    const result = await phase(display, 'result');
    assert.equal(result.round.result.outcome, n % 2 ? 'wrong' : 'correct');
    assert.equal(result.round.result.saboteur, saboteur.nickname);
    assert.equal(result.round.result.clips.length, 3);
    assert.deepEqual(result.round.result.target, target.name);
    assert.equal((await ack(guesser, 'sabotage:guess', { key, answer })).ok, false);
    assert.equal((await ack(host, 'sabotage:next', { key })).ok, true);
    assert.equal((await ack(host, 'sabotage:next', { key })).ok, false);
  }
  const finished = await phase(display, 'finished');
  assert.equal(targets.size, 4); assert.equal(guessers.size, 4); assert.equal(saboteurs.size, 4);
  assert.deepEqual(finished.match, { rounds: 4, completed: 4, group: 2, sabotage: 2 });
  assert.equal((await ack(host, 'sabotage:lobby')).ok, true);
  assert.equal((await phase(display, 'lobby')).roster.length, 4);
  assert.equal((await ack(host, 'sabotage:start')).ok, true);
  assert.deepEqual((await phase(display, 'choosing')).match, { rounds: 4, completed: 0, group: 0, sabotage: 0 });
});

test('eight-player cap, private reconnect, offline contributor completion and host playback recovery', async t => {
  const f = await room(t, 8);
  const extra = await f.connect();
  assert.equal((await ack(extra, 'player:join', { nickname: 'Nine' })).ok, false);
  assert.equal((await ack(f.host, 'sabotage:start')).ok, true);
  const state = await phase(f.display, 'choosing'), key = state.round.key;
  await Promise.all(f.players.map(p => secret(p)?.key === key ? null : until(p.socket, 'sabotage:private', v => v?.key === key)));
  const writers = f.players.filter(p => secret(p).role !== 'guesser');
  const first = writers.find(p => secret(p).role === 'saboteur');
  const missing = writers.find(p => secret(p).role === 'designer');
  assert.equal((await pick(first, key)).ok, true);
  const selection = secret(first);
  first.socket.disconnect(); missing.socket.disconnect();
  const restore = await f.connect();
  assert.equal((await ack(restore, 'player:resume', { token: first.token })).ok, true);
  assert.equal(secret(restore).selected, selection.selected);
  assert.deepEqual(secret(restore).target, selection.target);
  for (const [i, writer] of writers.filter(p => p !== first && p !== missing).entries()) assert.equal((await pick(writer, key, secret(writer).sounds[i + 1].id)).ok, true);
  const listening = await phase(f.display, 'listening');
  assert.equal(listening.round.clipCount, 6);
  assert.equal((await ack(f.host, 'sabotage:play', { key })).ok, true);
  assert.equal((await ack(f.host, 'sabotage:play', { key })).ok, false);
  const reset = until(f.display.socket, 'sabotage:state', s => s.phase === 'listening' && !s.round.playing);
  f.host.socket.disconnect(); await reset;
  assert.equal((await ack(f.host = await f.connect(true), 'sabotage:play', { key })).ok, true);
  assert.equal((await ack(f.host, 'sabotage:stop', { key })).ok, true);
  assert.equal((await play(f, key)).length, 6);
  const guesser = f.players.find(p => secret(p)?.role === 'guesser');
  assert.equal((await ack(guesser, 'sabotage:guess', { key, answer: targetOf(restore).id })).ok, true);
  assert.equal((await phase(f.display, 'result')).match.group, 1);
});

test('mandatory selection after deadline, reconnect waiting boundary and isolated teardown', async t => {
  const f = await room(t, 4, { choosingMs: 200, guessingMs: 150 });
  const otherRoom = await f.createRoom(api), other = await f.connect(true, otherRoom);
  assert.equal((await ack(f.host, 'sabotage:start')).ok, true);
  const first = await phase(f.display, 'choosing'), key = first.round.key;
  await Promise.all(f.players.map(p => secret(p)?.key === key ? null : until(p.socket, 'sabotage:private', v => v?.key === key)));
  const saboteur = f.players.find(p => secret(p).role === 'saboteur');
  const designer = f.players.find(p => secret(p).role === 'designer');
  const wait = until(f.display.socket, 'sabotage:state', s => s.round?.mandatoryPending);
  saboteur.socket.disconnect();
  const pending = await wait;
  assert.equal(pending.phase, 'choosing');
  assert.equal(pending.round.deadline, null);
  assert.equal(pending.round.selectedCount, 0);
  assert.equal(pending.match.group + pending.match.sabotage, 0);
  assert.equal((await pick(designer, key)).ok, false);
  assert.equal(secret(designer).mandatory, undefined);
  assert.equal(secret(designer).canSelect, false);
  assert.equal((await ack(f.host, 'sabotage:play', { key })).ok, false);
  const resumed = await f.connect();
  assert.equal((await ack(resumed, 'player:resume', { token: saboteur.token })).ok, true);
  assert.equal(secret(resumed).mandatory, true);
  assert.equal(secret(resumed).canSelect, true);
  assert.equal((await pick(resumed, key)).ok, true);
  await phase(f.display, 'listening');
  await play(f, key);
  await phase(f.display, 'result');
  assert.equal(last(f.display).round.result.outcome, 'timeout');
  assert.equal(last(f.display).match.sabotage, 1);
  f.players[f.players.indexOf(saboteur)] = Object.assign(resumed, { token: saboteur.token, nickname: saboteur.nickname });
  f.players[3].socket.disconnect();
  await until(f.display.socket, 'sabotage:state', s => s.roster.some(p => !p.online));
  assert.equal((await ack(f.host, 'sabotage:next', { key })).ok, true);
  await phase(f.display, 'waiting');
  const joined = await f.connect();
  assert.equal((await ack(joined, 'player:resume', { token: f.players[3].token })).ok, true);
  const choosing = await phase(f.display, 'choosing');
  const key2 = choosing.round.key;
  const players = [...f.players.slice(0, 3), joined];
  await Promise.all(players.map(p => secret(p)?.key === key2 ? null : until(p.socket, 'sabotage:private', v => v?.key === key2)));
  const writer = players.find(p => secret(p).role === 'saboteur');
  assert.equal((await pick(writer, key2)).ok, true);
  assert.equal((await phase(f.display, 'listening')).round.clipCount, 1);
  await play(f, key2);
  assert.equal((await phase(f.display, 'result')).round.result.outcome, 'timeout');
  assert.equal(last(f.display).match.sabotage, 2);
  assert.equal((await ack(f.host, 'sabotage:next', { key: key2 })).ok, true);
  const ended = signal(f.display.socket, 'room:closed');
  assert.equal((await ack(f.host, 'room:end')).ok, true);
  await ended; await sleep(250);
  assert.equal(last(other).phase, 'lobby');
  assert.equal(other.socket.connected, true);
});

test('host configures both timers including unlimited; duplicate races lock one unique sound anonymously', async t => {
  const f = await room(t, 4, { choosingMs: 120, guessingMs: 120 });
  const { host, display, players } = f;
  const settings = { choosing: 0, guessing: 0 };
  assert.equal((await ack(display, 'sabotage:settings', settings)).ok, false);
  assert.equal((await ack(host, 'sabotage:settings', { choosing: 45, guessing: 0 })).ok, false);
  assert.equal((await ack(host, 'sabotage:settings', null)).ok, false);
  for (const seconds of [30, 60, 90, 120, 300, 600, 0]) {
    const changed = until(display.socket, 'sabotage:state', s => s.settings.choosing === seconds && s.settings.guessing === seconds);
    assert.equal((await ack(host, 'sabotage:settings', { choosing: seconds, guessing: seconds })).ok, true);
    await changed;
  }
  assert.equal((await ack(host, 'sabotage:start')).ok, true);
  const choosing = await phase(display, 'choosing'), key = choosing.round.key;
  await Promise.all(players.map(p => secret(p)?.key === key ? null : until(p.socket, 'sabotage:private', v => v?.key === key)));
  assert.equal(choosing.round.deadline, null);
  await sleep(180);
  assert.equal(last(display).phase, 'choosing');
  assert.equal(last(display).round.mandatoryPending, false);
  assert.equal((await ack(host, 'sabotage:settings', { choosing: 60, guessing: 60 })).ok, false);
  const writers = players.filter(p => secret(p).role !== 'guesser');
  const guesser = players.find(p => secret(p).role === 'guesser');
  const id = secret(writers[0]).sounds[0].id;
  const replies = await Promise.all([pick(writers[0], key, id), pick(writers[1], key, id)]);
  assert.equal(replies.filter(x => x.ok).length, 1);
  const loser = replies[0].ok ? writers[1] : writers[0];
  const winner = replies[0].ok ? writers[0] : writers[1];
  if (!secret(loser).taken.includes(id)) await until(loser.socket, 'sabotage:private', s => s?.taken?.includes(id));
  assert.equal(secret(loser).canSelect, true);
  assert.equal(secret(loser).selected, undefined);
  assert.equal(secret(winner).selected, id);
  assert.equal(last(display).round.selectedCount, 1);
  assert.equal(last(display).roster.some(p => 'submitted' in p), false);
  assert.equal(JSON.stringify(last(display)).includes(id), false);
  assert.equal(secret(guesser).taken, undefined);
  assert.equal((await pick(loser, key, id)).ok, false);
  assert.equal((await pick(loser, key, secret(loser).sounds[1].id)).ok, true);
  assert.equal((await pick(writers[2], key, secret(writers[2]).sounds[2].id)).ok, true);
  await phase(display, 'listening');
  const clips = await play(f, key);
  assert.equal(new Set(clips).size, 3);
  assert.equal(last(display).round.deadline, null);
  await sleep(180);
  assert.equal(last(display).phase, 'guessing');
  const target = targetOf(winner);
  assert.equal((await ack(guesser, 'sabotage:guess', { key, answer: target.id })).ok, true);
  assert.equal((await phase(display, 'result')).match.group, 1);
  assert.equal((await ack(host, 'sabotage:lobby')).ok, true);
  assert.deepEqual((await phase(display, 'lobby')).settings, settings);
});

test('selection clock expiry with a committed saboteur releases distinct available sounds', async t => {
  const f = await room(t, 4, { choosingMs: 300, guessingMs: 500 });
  assert.equal((await ack(f.host, 'sabotage:start')).ok, true);
  const choosing = await phase(f.display, 'choosing'), key = choosing.round.key;
  await Promise.all(f.players.map(p => secret(p)?.key === key ? null : until(p.socket, 'sabotage:private', v => v?.key === key)));
  const saboteur = f.players.find(p => secret(p).role === 'saboteur'), designer = f.players.find(p => secret(p).role === 'designer');
  assert.equal((await pick(saboteur, key)).ok, true);
  const listening = await phase(f.display, 'listening');
  assert.equal(listening.round.clipCount, 1);
  assert.equal(listening.round.mandatoryPending, false);
  assert.equal((await pick(designer, key, 'rooster')).ok, false);
});

test('independent configured durations become real server deadlines in each phase', async t => {
  const f = await room(t);
  const settings = { choosing: 120, guessing: 90 };
  assert.equal((await ack(f.host, 'sabotage:settings', settings)).ok, true);
  assert.equal((await ack(f.host, 'sabotage:start')).ok, true);
  const choosing = await phase(f.display, 'choosing');
  assert.ok(choosing.round.deadline - choosing.serverNow <= 120_000 && choosing.round.deadline - choosing.serverNow > 119_900);
  const key = choosing.round.key;
  await Promise.all(f.players.map(p => secret(p)?.key === key ? null : until(p.socket, 'sabotage:private', v => v?.key === key)));
  for (const [i, writer] of f.players.filter(p => secret(p).role !== 'guesser').entries()) {
    assert.equal((await pick(writer, key, secret(writer).sounds[i].id)).ok, true);
  }
  await phase(f.display, 'listening'); await play(f, key);
  const guessing = last(f.display);
  assert.ok(guessing.round.deadline - guessing.serverNow <= 90_000 && guessing.round.deadline - guessing.serverNow > 89_900);
  assert.deepEqual(guessing.settings, settings);
});
