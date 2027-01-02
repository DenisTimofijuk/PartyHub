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
  assert.equal((await ack(host, 'sabotage:audio-ready', true)).ok, true);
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
async function nextRound(players, key) {
  for (const p of players) assert.equal((await ack(p, 'sabotage:next', { key, ready: true })).ok, true);
}
async function pick(p, key, sound = secret(p).sounds.find(sound => !secret(p).taken.includes(sound.id)).id) {
  return ack(p, 'sabotage:select', { key, sound });
}
async function play(f, key, guesser = f.players.find(p => secret(p)?.role === 'guesser')) {
  assert.equal((await ack(f.display, 'sabotage:play', { key })).ok, false);
  assert.equal((await ack(f.host, 'sabotage:play', { key })).ok, false);
  const event = signal(f.host.socket, 'sabotage:playback');
  const started = await ack(guesser, 'sabotage:play', { key });
  assert.deepEqual(started, { ok: true });
  const playback = await event;
  assert.ok(playback.clips.every(url => url.startsWith('/sound-sabotage/sounds/')));
  assert.equal((await ack(f.host, 'sabotage:played', { key, playbackId: playback.playbackId })).ok, true);
  await phase(f.display, 'guessing');
  if (!secret(guesser)?.answers) await until(guesser.socket, 'sabotage:private', v => v?.answers);
  return playback.clips;
}
function targetOf(player) {
  return content.scenarios.find(s => s.name.en === secret(player).target.en);
}

const displayName = ({ en, lt }) => en + ' / ' + lt;
function correctAnswer(guesser, target) {
  return secret(guesser).answers.find(a => displayName(a.name) === displayName(target.name));
}
function wrongAnswer(guesser, target) {
  return secret(guesser).answers.find(a => displayName(a.name) !== displayName(target.name));
}
function assertBoard(board, target) {
  const ids = board.map(s => s.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.length <= 15 && ids.length >= 9);
  assert.ok(target.soundIds.every(id => ids.includes(id)));
  const sabotage = ids.filter(id => !target.soundIds.includes(id));
  assert.equal(sabotage.length, Math.min(15 - target.soundIds.length, target.sabotageSoundIds.length));
  assert.ok(sabotage.every(id => target.sabotageSoundIds.includes(id)));
}

test('all mapped local files are served as MP3; scenario map remains private', async t => {
  const f = await room(t, 0);
  assert.equal(content.available, true);
  const music = await fetch(f.url + '/sound-sabotage/music/thinking-and-tinkering.mp3', { method: 'HEAD' });
  assert.equal(music.status, 200);
  assert.equal(music.headers.get('content-type'), 'audio/mpeg');
  assert.equal((await fetch(f.url + '/sound-sabotage/music/not-a-track.mp3', { method: 'HEAD' })).status, 404);
  assert.equal(content.scenarios.length, 10);
  assert.equal(Object.keys(content.sounds).length, 50);
  for (const target of content.scenarios) {
    const options = target.bilingualWrongAnswers;
    assert.ok(options.length >= 3);
    assert.ok(options.every(option => typeof option === 'string' && option.split(' / ').length === 2));
    for (const [index, lang] of ['en', 'lt'].entries()) {
      const labels = [target.name[lang], ...options.map(option => option.split(' / ')[index])].map(label => label.trim().toLocaleLowerCase());
      assert.ok(labels.every(Boolean));
      assert.equal(new Set(labels).size, labels.length, 'all wrong answers and target are distinct in each language');
    }
    assert.ok(!('easyModeBilingualWrongAnswers' in target) && !('hardModeBilingualWrongAnswers' in target));
    assert.equal(target.soundIds.length, 6);
    assert.ok(target.sabotageSoundIds.length >= 9);
    const ids = [...target.soundIds, ...target.sabotageSoundIds];
    assert.equal(new Set(ids).size, ids.length, 'core and sabotage sound pools are disjoint');
    assert.ok(ids.every(id => content.sounds[id]));

  }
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
    assert.ok(secret(saboteur).sounds.length >= 8);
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
    assert.ok(correctAnswer(guesser, target));
    assert.ok(secret(guesser).answers.every(a => displayName(a.name) === displayName(target.name) || target.bilingualWrongAnswers.includes(displayName(a.name))));
    assert.ok(secret(guesser).answers.every((a, i) => a.id === 'answer-' + (i + 1)), 'ids reveal no correct answer');
    assert.equal((await ack(guesser, 'sabotage:guess', { key, answer: target.id })).ok, false, 'scenario IDs are not answer IDs');
    assert.ok(secret(guesser).answers.some(s => s.name.en === secret(saboteur).decoy.en));
    assert.equal((await ack(saboteur, 'sabotage:guess', { key, answer: correctAnswer(guesser, target).id })).ok, false);
    const answer = (n % 2 ? wrongAnswer(guesser, target) : correctAnswer(guesser, target)).id;
    assert.equal((await ack(guesser, 'sabotage:guess', { key, answer })).ok, true);
    const result = await phase(display, 'result');
    assert.equal(result.round.result.outcome, n % 2 ? 'wrong' : 'correct');
    assert.deepEqual(result.round.result.saboteurs, [saboteur.nickname]);
    assert.equal(result.round.result.clips.length, 3);
    assert.deepEqual(result.round.result.target, target.name);
    assert.equal((await ack(guesser, 'sabotage:guess', { key, answer })).ok, false);
    assert.equal((await ack(host, 'sabotage:next', { key, ready: true })).ok, false);
    await nextRound(players, key);
    assert.equal((await ack(players[0], 'sabotage:next', { key, ready: true })).ok, false);
  }
  const finished = await phase(display, 'finished');
  assert.equal(targets.size, 4); assert.equal(guessers.size, 4); assert.ok(saboteurs.size < 4, 'deterministic random choice may repeat a saboteur');
  assert.deepEqual(finished.match, { rounds: 4, completed: 4, group: 2, sabotage: 2 });
  assert.equal((await ack(host, 'sabotage:lobby')).ok, true);
  assert.equal((await phase(display, 'lobby')).roster.length, 4);
  assert.equal((await ack(host, 'sabotage:start')).ok, true);
  assert.deepEqual((await phase(display, 'choosing')).match, { rounds: 4, completed: 0, group: 0, sabotage: 0 });
});

test('eight-player cap, all assigned contributors reconnect and host playback recovery', async t => {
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
  assert.equal(last(f.display).phase, 'choosing');
  assert.equal(last(f.display).round.selectedCount, 6);
  assert.equal(last(f.display).round.requiredCount, 7);
  const restoredMissing = await f.connect();
  assert.equal((await ack(restoredMissing, 'player:resume', { token: missing.token })).ok, true);
  assert.equal(secret(restoredMissing).canSelect, true);
  assert.equal((await pick(restoredMissing, key, secret(restoredMissing).sounds[6].id)).ok, true);
  const listening = await phase(f.display, 'listening');
  assert.equal(listening.round.clipCount, 7);
  const guesser = f.players.find(p => secret(p)?.role === 'guesser');
  const firstAudio = signal(f.host.socket, 'sabotage:playback');
  assert.equal((await ack(guesser, 'sabotage:play', { key })).ok, true);
  await firstAudio;
  assert.equal((await ack(guesser, 'sabotage:play', { key })).ok, false);
  const reset = until(f.display.socket, 'sabotage:state', s => s.phase === 'listening' && !s.round.playing);
  f.host.socket.disconnect(); await reset;
  assert.equal((await ack(guesser, 'sabotage:play', { key })).ok, false);
  f.host = await f.connect(true);
  assert.equal((await ack(f.host, 'sabotage:audio-ready', true)).ok, true);
  const secondAudio = signal(f.host.socket, 'sabotage:playback');
  assert.equal((await ack(guesser, 'sabotage:play', { key })).ok, true);
  await secondAudio;
  assert.equal((await ack(guesser, 'sabotage:stop', { key })).ok, true);
  assert.equal((await play(f, key)).length, 7);
  assert.equal((await ack(guesser, 'sabotage:guess', { key, answer: correctAnswer(guesser, targetOf(restore)).id })).ok, true);
  assert.equal((await phase(f.display, 'result')).match.group, 1);
});

test('missing saboteur discards all choices anonymously; next round waits for reconnect and room teardown stays isolated', async t => {
  const f = await room(t, 4, { choosingMs: 350, guessingMs: 150, skippedMs: 150 });
  const otherRoom = await f.createRoom(api), other = await f.connect(true, otherRoom);
  assert.equal((await ack(f.host, 'sabotage:start')).ok, true);
  const first = await phase(f.display, 'choosing'), key = first.round.key;
  await Promise.all(f.players.map(p => secret(p)?.key === key ? null : until(p.socket, 'sabotage:private', v => v?.key === key)));
  const saboteur = f.players.find(p => secret(p).role === 'saboteur');
  const designers = f.players.filter(p => secret(p).role === 'designer');
  const target = targetOf(designers[0]);
  for (const [i, designer] of designers.entries()) assert.equal((await pick(designer, key, secret(designer).sounds[i].id)).ok, true);
  const paused = until(f.display.socket,'sabotage:state',s=>s.round?.waitingFor?.includes(saboteur.nickname));
  saboteur.socket.disconnect();
  const frozen = await paused;
  assert.equal(frozen.round.deadline,null);
  assert.ok(frozen.round.pausedMs > 0);
  await sleep(450);
  assert.equal(last(f.display).phase,'choosing');
  const restored = await f.connect();
  const resumedClock = until(f.display.socket,'sabotage:state',s=>s.phase==='choosing' && s.round.deadline!==null);
  assert.equal((await ack(restored,'player:resume',{token:saboteur.token})).ok,true);
  await resumedClock;
  const skipped = await phase(f.display, 'skipped');
  restored.socket.disconnect();
  assert.equal(skipped.round.result, null);
  assert.equal(skipped.round.selectedCount, 0);
  assert.equal(skipped.round.clipCount, 0);
  assert.equal(skipped.match.completed, 1);
  assert.equal(skipped.match.group + skipped.match.sabotage, 0);
  assert.doesNotMatch(JSON.stringify(skipped), /"target"|"decoy"|"sounds"|"saboteur"|"answers"|"file"|"author"/i);
  assert.equal((await pick(designers[0], key, 'rooster')).ok, false);
  assert.equal((await ack(f.host, 'sabotage:play', { key })).ok, false);
  assert.equal((await ack(f.host, 'sabotage:next', { key })).ok, false);
  // With the new minimum, three humans can continue with a bot. Drop
  // to one human to exercise the wait/reconnect path instead.
  designers[1].socket.disconnect();
  // The skipped phase already clears private assignments. Identify the
  // remaining listener by their fixed nickname from the first snapshot.
  f.players.find(p => p.nickname === first.round.guesser).socket.disconnect();
  await phase(f.display, 'waiting');
  const resumed = await f.connect();
  assert.equal((await ack(resumed, 'player:resume', { token: saboteur.token })).ok, true);
  const choosing = await phase(f.display, 'choosing');
  const key2 = choosing.round.key;
  assert.notEqual(key2, key);
  assert.equal(choosing.round.number, 2);
  assert.equal(choosing.round.selectedCount, 0);
  const players = [designers[0], resumed];
  assert.equal(choosing.roster.filter(p => p.bot).length, 2);
  await Promise.all(players.map(p => secret(p)?.key === key2 ? null : until(p.socket, 'sabotage:private', v => v?.key === key2)));
  const writers = players.filter(p => secret(p).role !== 'guesser');
  assert.notEqual(targetOf(writers[0]).id, target.id);
  for (const [i, writer] of writers.entries()) assert.equal((await pick(writer, key2, secret(writer).sounds[i].id)).ok, true);
  assert.equal((await phase(f.display, 'listening')).round.clipCount, 3);
  await play(f, key2, players.find(p => secret(p)?.role === 'guesser'));
  assert.equal((await phase(f.display, 'result')).round.result.outcome, 'timeout');
  assert.equal(last(f.display).match.sabotage, 1);
  await nextRound(players, key2);
  const ended = signal(f.display.socket, 'room:closed');
  assert.equal((await ack(f.host, 'room:end')).ok, true);
  await ended; await sleep(250);
  assert.equal(last(other).phase, 'lobby');
  assert.equal(other.socket.connected, true);
});

test('host configures both timers including unlimited; duplicate races lock one unique sound anonymously', async t => {
  const f = await room(t, 4, { choosingMs: 120, guessingMs: 120 });
  const { host, display, players } = f;
  const settings = { choosing: 0, guessing: 0, extraSaboteurBot: false, turns: 1 };
  assert.equal((await ack(display, 'sabotage:settings', settings)).ok, false);
  assert.equal((await ack(host, 'sabotage:settings', { choosing: 45, guessing: 0, extraSaboteurBot: false, turns: 1 })).ok, false);
  assert.equal((await ack(host, 'sabotage:settings', null)).ok, false);
  for (const seconds of [30, 60, 90, 120, 300, 600, 0]) {
    const changed = until(display.socket, 'sabotage:state', s => s.settings.choosing === seconds && s.settings.guessing === seconds);
    assert.equal((await ack(host, 'sabotage:settings', { choosing: seconds, guessing: seconds, extraSaboteurBot: false, turns: 1 })).ok, true);
    await changed;
  }
  assert.equal((await ack(host, 'sabotage:start')).ok, true);
  const choosing = await phase(display, 'choosing'), key = choosing.round.key;
  await Promise.all(players.map(p => secret(p)?.key === key ? null : until(p.socket, 'sabotage:private', v => v?.key === key)));
  assert.equal(choosing.round.deadline, null);
  await sleep(180);
  assert.equal(last(display).phase, 'choosing');
  assert.equal((await ack(host, 'sabotage:settings', { choosing: 60, guessing: 60, extraSaboteurBot: false, turns: 1 })).ok, false);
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
  assert.equal((await ack(guesser, 'sabotage:guess', { key, answer: correctAnswer(guesser, target).id })).ok, true);
  assert.equal((await phase(display, 'result')).match.group, 1);
  assert.equal((await ack(host, 'sabotage:lobby')).ok, true);
  assert.deepEqual((await phase(display, 'lobby')).settings, settings);
});

test('a missing ordinary contributor also discards a round; repeated timeouts advance to a scoreless finish', async t => {
  const f = await room(t, 4, { choosingMs: 250, skippedMs: 100 });
  assert.equal((await ack(f.host, 'sabotage:start')).ok, true);
  const choosing = await phase(f.display, 'choosing'), key = choosing.round.key;
  await Promise.all(f.players.map(p => secret(p)?.key === key ? null : until(p.socket, 'sabotage:private', v => v?.key === key)));
  const saboteur = f.players.find(p => secret(p).role === 'saboteur');
  const [a, b] = f.players.filter(p => secret(p).role === 'designer');
  assert.equal((await pick(saboteur, key)).ok, true);
  assert.equal((await pick(a, key, secret(a).sounds[1].id)).ok, true);
  const skipped = await phase(f.display, 'skipped');
  assert.equal(skipped.match.completed, 1);
  assert.equal(skipped.round.clipCount, 0);
  assert.equal(skipped.round.result, null);
  assert.equal((await pick(b, key, 'rooster')).ok, false);
  const complete = await phase(f.display, 'finished');
  assert.deepEqual(complete.match, { rounds: 4, completed: 4, group: 0, sabotage: 0 });
  assert.deepEqual(complete.final.awards, []);
  assert.deepEqual(complete.final.accidental, { total: 0, players: [] });
  assert.equal(f.display.states.filter(s => s.phase === 'result' || s.phase === 'listening').length, 0);
  assert.equal(new Set(f.display.states.filter(s => s.phase === 'skipped').map(s => s.round.key)).size, 4);
  assert.equal((await ack(f.host, 'sabotage:lobby')).ok, true);
  assert.equal((await phase(f.display, 'lobby')).match, null);
});

test('independent configured durations become real server deadlines in each phase', async t => {
  const f = await room(t);
  const settings = { choosing: 120, guessing: 90, extraSaboteurBot: false, turns: 1 };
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

test('bots fill empty seats at boundaries; reconnecting players do not replace them mid-round', async t => {
  const f = await room(t, 4);
  assert.equal((await ack(f.host, 'sabotage:start')).ok, true);
  const first = await phase(f.display, 'choosing'), key = first.round.key;
  await Promise.all(f.players.map(p => secret(p)?.key === key ? null : until(p.socket, 'sabotage:private', v => v?.key === key)));
  const writers = f.players.filter(p => secret(p).role !== 'guesser');
  for (const [i, writer] of writers.entries()) assert.equal((await pick(writer, key, secret(writer).sounds[i].id)).ok, true);
  await phase(f.display, 'listening'); await play(f, key);
  const guesser = f.players.find(p => secret(p).role === 'guesser');
  assert.equal((await ack(guesser, 'sabotage:guess', { key, answer: correctAnswer(guesser, targetOf(writers[0])).id })).ok, true);
  await phase(f.display, 'result');
  const absent = f.players[3];
  absent.socket.disconnect();
  await until(f.display.socket, 'sabotage:state', s => s.roster.some(p => !p.online));
  await nextRound(f.players.filter(p => p !== absent), key);
  const second = await phase(f.display, 'choosing');
  assert.equal(second.round.requiredCount, 3);
  assert.equal(second.roster.filter(p => p.bot).length, 1);
  const restored = await f.connect();
  assert.equal((await ack(restored, 'player:resume', { token: absent.token })).ok, true);
  assert.equal(secret(restored), null);
  const key2 = second.round.key;
  assert.equal((await ack(restored, 'sabotage:select', { key: key2, sound: 'rooster' })).ok, false);
  const stillConnected = f.players.filter(p => p !== absent);
  await Promise.all(stillConnected.map(p => secret(p)?.key === key2 ? null : until(p.socket, 'sabotage:private', v => v?.key === key2)));
  for (const [i, writer] of stillConnected.filter(p => secret(p).role !== 'guesser').entries()) {
    assert.equal((await pick(writer, key2, secret(writer).sounds[i].id)).ok, true);
  }
  assert.equal((await phase(f.display, 'listening')).round.clipCount, 3);
});

test('only the listener controls TV playback, repeated replays preserve remaining guessing time and stale leases cannot complete', async t => {
  const f = await room(t, 4, { guessingMs: 2000 });
  assert.equal((await ack(f.host, 'sabotage:start')).ok, true);
  const choosing = await phase(f.display, 'choosing'), key = choosing.round.key;
  await Promise.all(f.players.map(p => secret(p)?.key === key ? null : until(p.socket, 'sabotage:private', v => v?.key === key)));
  const guesser = f.players.find(p => secret(p).role === 'guesser');
  const writers = f.players.filter(p => p !== guesser);
  // Additional displays and phones must never receive playback file URLs.
  const leaked = [];
  for (const p of [f.display, ...f.players]) p.socket.on('sabotage:playback', v => leaked.push(v));
  for (const [i, writer] of writers.entries()) assert.equal((await pick(writer, key, secret(writer).sounds[i].id)).ok, true);
  await phase(f.display, 'listening');
  assert.equal((await ack(writers[0], 'sabotage:play', { key })).ok, false);
  assert.equal((await ack(guesser, 'sabotage:audio-ready', true)).ok, false);
  const initial = await play(f, key, guesser);
  let remaining = last(f.display).round.deadline - Date.now();
  let previousLease = 0;
  for (let i = 0; i < 3; i++) {
    const next = signal(f.host.socket, 'sabotage:playback');
    assert.equal((await ack(guesser, 'sabotage:play', { key })).ok, true);
    const playback = await next;
    assert.deepEqual(playback.clips, initial);
    if (last(f.display).round.deadline !== null) await until(f.display.socket, 'sabotage:state', s => s.round?.playing && s.round.deadline === null);
    assert.equal(last(f.display).round.deadline, null);
    assert.ok(playback.playbackId > previousLease);
    assert.equal((await ack(f.host, 'sabotage:played', { key, playbackId: previousLease })).ok, false);
    assert.equal((await ack(writers[0], 'sabotage:stop', { key })).ok, false);
    assert.equal((await ack(guesser, 'sabotage:played', { key, playbackId: playback.playbackId })).ok, false);
    if (i === 0) { await sleep(2200); assert.equal(last(f.display).phase, 'guessing'); assert.equal((await ack(guesser, 'sabotage:stop', { key })).ok, true); }
    else assert.equal((await ack(f.host, 'sabotage:played', { key, playbackId: playback.playbackId })).ok, true);
    previousLease = playback.playbackId;
    if (last(f.display).round.deadline === null) await until(f.display.socket, 'sabotage:state', s => !s.round?.playing && s.round?.deadline !== null);
    const resumed = last(f.display).round.deadline - Date.now();
    assert.ok(resumed > 0 && Math.abs(resumed - remaining) < 150);
    remaining = resumed;
    assert.equal(last(f.display).phase, 'guessing');
  }
  assert.equal(leaked.length, 0);
  const failureEvent = signal(f.host.socket, 'sabotage:playback');
  assert.equal((await ack(guesser, 'sabotage:play', { key })).ok, true);
  const failed = await failureEvent;
  assert.equal((await ack(f.host, 'sabotage:playback-failed', failed)).ok, true);
  if (last(f.display).audioReady) await until(f.display.socket, 'sabotage:state', s => !s.audioReady);
  assert.equal(last(f.display).audioReady, false);
  assert.ok(last(f.display).round.deadline > Date.now());
  assert.equal((await ack(guesser, 'sabotage:play', { key })).ok, false);
  assert.equal((await ack(f.host, 'sabotage:audio-ready', true)).ok, true);
  const playbackEvent = signal(f.host.socket, 'sabotage:playback');
  assert.equal((await ack(guesser, 'sabotage:play', { key })).ok, true);
  const active = await playbackEvent;
  assert.equal((await ack(guesser, 'sabotage:guess', { key, answer: correctAnswer(guesser, targetOf(writers[0])).id })).ok, true);
  const result = await phase(f.display, 'result');
  assert.equal(result.round.playing, false);
  assert.equal(result.match.group, 1);
  assert.equal((await ack(f.host, 'sabotage:played', active)).ok, false);
  assert.equal((await ack(guesser, 'sabotage:play', { key })).ok, false);
});

test('two and three human matches fill four seats, use role-aware unique bot sounds, and rotate only human listeners', async t => {
  for (const [count, random] of [[2, () => .999], [3, () => 0]]) {
    const f = await room(t, count, { random });
    const { host, display, players } = f;
    assert.equal((await ack(host, 'sabotage:start')).ok, true);
    const guessers = new Set();
    for (let n = 0; n < count; n++) {
      const choosing = await phase(display, 'choosing'), key = choosing.round.key;
      assert.equal(choosing.match.rounds, count);
      assert.equal(choosing.roster.filter(p => p.bot).length, 4 - count);
      assert.equal(choosing.roster.filter(p => p.online).length, 4);
      assert.equal(choosing.round.requiredCount, 3);
      assert.equal(choosing.round.selectedCount, 0);
      assert.doesNotMatch(JSON.stringify(choosing), /"target"|"decoy"|"sounds"|"saboteur"|"answers"|"file"|"author"/i);
      await Promise.all(players.map(p => secret(p)?.key === key ? null : until(p.socket, 'sabotage:private', v => v?.key === key)));
      const guesser = players.find(p => secret(p).role === 'guesser');
      const writers = players.filter(p => p !== guesser);
      const target = targetOf(writers[0]);
      const saboteur = writers.find(p => secret(p).role === 'saboteur');
      assert.equal(Boolean(saboteur), count === 3);
      guessers.add(guesser.nickname);
      for (const [i, writer] of writers.entries()) assert.equal((await pick(writer, key, secret(writer).sounds[i].id)).ok, true);
      const listening = await phase(display, 'listening');
      assert.equal(listening.round.clipCount, 3);
      assert.equal(listening.round.selectedCount, 3);
      const clips = await play(f, key, guesser);
      assert.equal(new Set(clips).size, 3);
      assert.equal((await ack(guesser, 'sabotage:guess', { key, answer: correctAnswer(guesser, target).id })).ok, true);
      const result = await phase(display, 'result');
      const botClips = result.round.result.clips.filter(c => choosing.roster.some(p => p.bot && p.nickname === c.author));
      assert.equal(botClips.length, 4 - count);
      assert.equal(result.round.result.clips.filter(c => c.sabotage).length, 1);
      const targetLabels = target.soundIds.map(id => content.sounds[id].label.en);
      for (const clip of botClips) {
        if (clip.sabotage) {
          assert.ok(target.sabotageSoundIds.includes(clip.soundId));
        } else assert.ok(targetLabels.includes(clip.label.en));
      }
      await nextRound(players, key);
    }
    assert.equal(guessers.size, count);
    assert.deepEqual((await phase(display, 'finished')).match, { rounds: count, completed: count, group: count, sabotage: 0 });
    assert.equal((await ack(host, 'sabotage:lobby')).ok, true);
    assert.equal((await phase(display, 'lobby')).roster.filter(p => p.bot).length, 0);
    assert.equal((await ack(host, 'sabotage:start')).ok, true);
    assert.equal((await phase(display, 'choosing')).roster.filter(p => p.bot).length, 4 - count);
  }
});

test('one human cannot start; bots do not rescue a missing human submission', async t => {
  const f = await room(t, 1, { choosingMs: 180, skippedMs: 100 });
  assert.equal((await ack(f.host, 'sabotage:start')).ok, false);
  const second = await f.connect();
  assert.equal((await ack(second, 'player:join', { nickname: 'Second' })).ok, true);
  assert.equal((await ack(f.host, 'sabotage:start')).ok, true);
  const choosing = await phase(f.display, 'choosing');
  assert.equal(choosing.roster.filter(p => p.bot).length, 2);
  assert.equal(choosing.round.selectedCount, 0);
  const skipped = await phase(f.display, 'skipped');
  assert.equal(skipped.round.clipCount, 0);
  assert.equal(skipped.round.result, null);
  assert.equal(skipped.match.group + skipped.match.sabotage, 0);
});

test('player count scales distinct saboteurs, optional checkbox adds a guaranteed bot, and preserves single round scoring', async t => {
  for (const [count, extraSaboteurBot] of [2, 3, 4, 5, 6, 7, 8].flatMap(n => [[n, false], [n, true]])) {
    const expected = (count >= 6 ? 2 : 1) + Number(extraSaboteurBot);
    const f = await room(t, count);
    const settings = { choosing: 0, guessing: 0, extraSaboteurBot, turns: 1 };
    assert.equal((await ack(f.players[0], 'sabotage:settings', settings)).ok, false);
    for (const value of ['true', 1, null, undefined]) {
      assert.equal((await ack(f.host, 'sabotage:settings', { ...settings, extraSaboteurBot: value })).ok, false);
    }
    assert.equal((await ack(f.host, 'sabotage:settings', settings)).ok, true);
    assert.equal((await ack(f.host, 'sabotage:start')).ok, true);
    const choosing = await phase(f.display, 'choosing'), key = choosing.round.key;
    assert.deepEqual(choosing.settings, settings);
    assert.equal(choosing.round.saboteurCount, expected);
    const bots = Math.max(0, 4 - count) + Number(extraSaboteurBot);
    assert.equal(choosing.roster.filter(p => p.bot).length, bots);
    assert.equal(choosing.round.requiredCount, count + bots - 1);
    assert.doesNotMatch(JSON.stringify(choosing), /"target"|"decoy"|"saboteurs"|"answers"|"file"|"author"/i);
    assert.equal((await ack(f.host, 'sabotage:settings', { ...settings, extraSaboteurBot: false, turns: 1 })).ok, false);
    await Promise.all(f.players.map(p => secret(p)?.key === key ? null : until(p.socket, 'sabotage:private', v => v?.key === key)));
    const guesser = f.players.find(p => secret(p).role === 'guesser');
    const writers = f.players.filter(p => p !== guesser), target = targetOf(writers[0]);
    const saboteurs = writers.filter(p => secret(p).role === 'saboteur');
    assert.ok(saboteurs.every(p => secret(p).decoy.en === secret(saboteurs[0]).decoy.en));
    assert.ok(writers.filter(p => secret(p).role === 'designer').every(p => secret(p).decoy === undefined));
    assert.ok(secret(writers[0]).sounds.length >= count + bots - 1);
    for (const [i, writer] of writers.entries()) assert.equal((await pick(writer, key, secret(writer).sounds[i].id)).ok, true);
    const listening = await phase(f.display, 'listening');
    assert.equal(listening.round.clipCount, count + bots - 1);
    const clips = await play(f, key, guesser);
    assert.equal(new Set(clips).size, listening.round.clipCount);
    if (!secret(guesser)?.answers) await until(guesser.socket, 'sabotage:private', s => s?.answers);
    const wrong = wrongAnswer(guesser, target);
    assert.equal((await ack(guesser, 'sabotage:guess', { key, answer: wrong.id })).ok, true);
    const result = await phase(f.display, 'result');
    assert.equal(result.round.result.saboteurs.length, expected);
    assert.equal(result.round.result.clips.filter(c => c.sabotage).length, expected);
    if (extraSaboteurBot) assert.ok(result.round.result.clips.some(c => c.sabotage && choosing.roster.some(p => p.bot && p.nickname === c.author)));
    assert.equal(result.match.sabotage, 1);
  }
});

test('same target can present different configured answer sets with shuffled neutral IDs', async t => {
  // Seed the random generator anew for each match; gather outcomes for
  // repeated targets rather than assuming a specific shuffle order.
  let seed = 42;
  const random = () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 2**32; };
  const f = await room(t, 2, { random });
  const seen = new Map(), correctIds = new Set();
  assert.equal((await ack(f.host, 'sabotage:settings', { choosing: 0, guessing: 0, extraSaboteurBot: true, turns: 1 })).ok, true);
  for (let n = 0; n < 16; n++) {
    assert.equal((await ack(f.host, 'sabotage:start')).ok, true);
    const choosing = await phase(f.display, 'choosing'), key = choosing.round.key;
    await Promise.all(f.players.map(p => secret(p)?.key === key ? null : until(p.socket, 'sabotage:private', v => v?.key === key)));
    const guesser = f.players.find(p => secret(p).role === 'guesser');
    const writer = f.players.find(p => p !== guesser), target = targetOf(writer);
    const board = secret(writer).sounds;
    assert.equal((await pick(writer, key)).ok, true);
    await phase(f.display, 'listening'); await play(f, key, guesser);
    if (!secret(guesser)?.answers) await until(guesser.socket, 'sabotage:private', s => s?.answers);
    correctIds.add(correctAnswer(guesser, target).id);
    const answers = secret(guesser).answers.map(a => displayName(a.name));
    assert.equal(new Set(answers).size, 4);
    assert.ok(answers.includes(displayName(target.name)));
    assert.ok(answers.every(name => name === displayName(target.name) || target.bilingualWrongAnswers.includes(name)));
    assertBoard(board, target);
    const variants = seen.get(target.id) ?? new Set();
    variants.add(answers.sort().join(',')); seen.set(target.id, variants);
    assert.equal((await ack(f.host, 'sabotage:lobby')).ok, true);
    await phase(f.display, 'lobby');
  }
  assert.ok([...seen.values()].some(set => set.size > 1));
  assert.ok(correctIds.size > 1, 'correct answer positions vary');
});

test('next round voting is unanimous, reversible, reconnect-safe and not host-controlled', async t => {
  const f = await room(t, 3);
  assert.equal((await ack(f.host, 'sabotage:start')).ok, true);
  const choosing = await phase(f.display, 'choosing'), key = choosing.round.key;
  await Promise.all(f.players.map(p => secret(p)?.key === key ? null : until(p.socket, 'sabotage:private', v => v?.key === key)));
  const guesser = f.players.find(p => secret(p).role === 'guesser');
  const writers = f.players.filter(p => p !== guesser);
  for (const [i, writer] of writers.entries()) assert.equal((await pick(writer, key, secret(writer).sounds[i].id)).ok, true);
  await phase(f.display, 'listening'); await play(f, key, guesser);
  assert.equal((await ack(guesser, 'sabotage:guess', { key, answer: correctAnswer(guesser, targetOf(writers[0])).id })).ok, true);
  const result = await phase(f.display, 'result');
  assert.equal(result.round.nextRequired, 3);
  assert.equal(result.round.nextReady, 0);
  assert.equal((await ack(f.host, 'sabotage:next', { key, ready: true })).ok, false);
  assert.equal((await ack(f.display, 'sabotage:next', { key, ready: true })).ok, false);
  const [a, b, c] = f.players;
  assert.equal((await ack(a, 'sabotage:next', { key, ready: true })).ok, true);
  assert.equal((await ack(a, 'sabotage:next', { key, ready: true })).ok, true);
  if (last(f.display).round.nextReady !== 1) await until(f.display.socket, 'sabotage:state', s => s.round?.nextReady === 1);
  assert.equal(last(f.display).phase, 'result');
  a.socket.disconnect();
  await until(f.display.socket, 'sabotage:state', s => s.round?.nextRequired === 2);
  const resumed = await f.connect();
  assert.equal((await ack(resumed, 'player:resume', { token: a.token })).ok, true);
  assert.equal(secret(resumed).nextReady, true);
  assert.equal((await ack(resumed, 'sabotage:next', { key, ready: false })).ok, true);
  assert.equal((await ack(b, 'sabotage:next', { key, ready: true })).ok, true);
  assert.equal((await ack(c, 'sabotage:next', { key, ready: true })).ok, true);
  assert.equal(last(f.display).phase, 'result');
  // With the only unready human offline, the remaining votes are unanimous.
  resumed.socket.disconnect();
  const next = await phase(f.display, 'choosing');
  assert.notEqual(next.round.key, key);
  assert.equal(next.round.nextReady, 0);
  assert.equal(next.roster.filter(p => p.bot).length, 2);
  assert.equal((await ack(b, 'sabotage:next', { key, ready: true })).ok, false);
});

test('configurable turns rotate fairly, recycle target pool, and publish human-only awards at finish', async t => {
  const f = await room(t, 4);
  const settings = { choosing: 0, guessing: 0, extraSaboteurBot: true, turns: 3 };
  for (const turns of [0, 6, 100, '3', null]) {
    assert.equal((await ack(f.host, 'sabotage:settings', { ...settings, turns })).ok, false);
  }
  assert.equal((await ack(f.display, 'sabotage:settings', settings)).ok, false);
  assert.equal((await ack(f.host, 'sabotage:settings', settings)).ok, true);
  assert.equal((await ack(f.host, 'sabotage:start')).ok, true);
  const targets = [], listeners = [], successful = new Map(), correct = new Map();
  let replayListener, replayTotal = 0, earliest;
  for (let n = 0; n < 12; n++) {
    const choosing = await phase(f.display, 'choosing'), key = choosing.round.key;
    assert.equal(choosing.match.rounds, 12);
    assert.equal(choosing.round.number, n + 1);
    assert.equal(choosing.final, null);
    await Promise.all(f.players.map(p => secret(p)?.key === key ? null : until(p.socket, 'sabotage:private', v => v?.key === key)));
    const guesser = f.players.find(p => secret(p).role === 'guesser');
    const writers = f.players.filter(p => p !== guesser);
    const target = targetOf(writers[0]);
    targets.push(target.id); listeners.push(guesser.nickname);
    if (n === 0) {
      earliest = writers[0].nickname;
      assert.equal((await ack(f.host, 'sabotage:settings', { ...settings, turns: 1 })).ok, false);
    } else await sleep(120);
    for (const writer of writers) {
      assert.equal((await pick(writer, key)).ok, true);
      await sleep(120);
    }
    await phase(f.display, 'listening'); await play(f, key, guesser);
    if (!secret(guesser)?.answers) await until(guesser.socket, 'sabotage:private', s => s?.answers);
    if (n === 0) {
      replayListener = guesser.nickname;
      // Stopping a replay does not count; two successful replays do.
      const cancelled = signal(f.host.socket, 'sabotage:playback');
      assert.equal((await ack(guesser, 'sabotage:play', { key })).ok, true);
      const old = await cancelled;
      assert.equal((await ack(guesser, 'sabotage:stop', { key })).ok, true);
      assert.equal((await ack(f.host, 'sabotage:played', old)).ok, false);
      for (let i = 0; i < 2; i++) {
        const requested = signal(f.host.socket, 'sabotage:playback');
        assert.equal((await ack(guesser, 'sabotage:play', { key })).ok, true);
        const clip = await requested;
        assert.equal((await ack(f.host, 'sabotage:played', clip)).ok, true);
        assert.equal((await ack(f.host, 'sabotage:played', clip)).ok, false);
        replayTotal++;
      }
    }
    const answer = (n % 2 === 0 ? correctAnswer(guesser, target) : wrongAnswer(guesser, target)).id;
    assert.equal((await ack(guesser, 'sabotage:guess', { key, answer })).ok, true);
    const result = await phase(f.display, 'result');
    assert.equal(result.final, null);
    if (n % 2 === 0) correct.set(guesser.nickname, (correct.get(guesser.nickname) ?? 0) + 1);
    else for (const name of result.round.result.saboteurs.filter(name => f.players.some(p => p.nickname === name))) {
      successful.set(name, (successful.get(name) ?? 0) + 1);
    }
    await nextRound(f.players, key);
  }
  const done = await phase(f.display, 'finished');
  assert.deepEqual(done.match, { rounds: 12, completed: 12, group: 6, sabotage: 6 });
  for (let i = 0; i < 12; i += 4) assert.equal(new Set(listeners.slice(i, i + 4)).size, 4);
  assert.equal(new Set(targets.slice(0, 10)).size, 10);
  assert.notEqual(targets[9], targets[10]);
  assert.equal(new Set(targets.slice(10)).size, 2);
  const awards = Object.fromEntries(done.final.awards.map(a => [a.kind, a]));
  assert.ok(awards.speed.names.includes(earliest));
  assert.deepEqual(awards.replays.names, [replayListener]);
  assert.equal(awards.replays.value, replayTotal);
  for (const [kind, counts] of [['listener', correct], ['sabotage', successful]]) {
    const max = Math.max(...counts.values());
    assert.equal(awards[kind].value, max);
    assert.deepEqual(new Set(awards[kind].names), new Set([...counts].filter(([,n]) => n === max).map(([name]) => name)));
  }
  assert.ok(done.final.awards.every(a => a.names.every(name => f.players.some(p => p.nickname === name))));
  const extra = await f.connect();
  assert.deepEqual(last(extra).final, done.final);
  assert.equal((await ack(f.host, 'sabotage:lobby')).ok, true);
  const lobby = await phase(f.display, 'lobby');
  assert.equal(lobby.final, null);
  assert.deepEqual(lobby.settings, settings);
  assert.equal((await ack(f.host, 'sabotage:start')).ok, true);
  assert.equal((await phase(f.display, 'choosing')).match.completed, 0);
  assert.equal(last(f.display).final, null);
});

test('both extra-bot settings use the reviewed answer pool; round review exposes exactly the options and accidental picks only after reveal', async t => {
  for (const extraSaboteurBot of [false, true]) {
    const f = await room(t, 4);
    const settings = { choosing: 0, guessing: 0, extraSaboteurBot, turns: 1 };
    assert.equal((await ack(f.host, 'sabotage:settings', settings)).ok, true);
    assert.equal((await ack(f.host, 'sabotage:start')).ok, true);
    const accidental = new Map();
    for (let n = 0; n < 4; n++) {
      const choosing = await phase(f.display, 'choosing'), key = choosing.round.key;
      await Promise.all(f.players.map(p => secret(p)?.key === key ? null : until(p.socket, 'sabotage:private', v => v?.key === key)));
      const guesser = f.players.find(p => secret(p).role === 'guesser');
      const writers = f.players.filter(p => p !== guesser);
      const target = targetOf(writers[0]);
      const soundboard = secret(writers[0]).sounds;
      assert.ok(soundboard.every(s => Object.keys(s).length === 2), 'no core/decoy classifications on phones');
      assertBoard(soundboard, target);
      assert.equal(choosing.round.result, null);
      const used = new Set();
      const saboteur = writers.find(p => secret(p).role === 'saboteur');
      const intendedDecoy = secret(saboteur).decoy;
      const designers = writers.filter(p => p !== saboteur);
      const confusing = designers[0];
      const offTarget = soundboard.find(s => !target.soundIds.includes(s.id));
      assert.ok(offTarget);
      assert.equal((await pick(confusing, key, offTarget.id)).ok, true);
      used.add(offTarget.id);
      accidental.set(confusing.nickname, (accidental.get(confusing.nickname) ?? 0) + 1);
      const core = soundboard.find(s => target.soundIds.includes(s.id));
      assert.equal((await pick(designers[1], key, core.id)).ok, true);
      used.add(core.id);
      const misleading = soundboard.find(s => !used.has(s.id) && !target.soundIds.includes(s.id)) ??
        soundboard.find(s => !used.has(s.id));
      assert.equal((await pick(saboteur, key, misleading.id)).ok, true);
      const listening = await phase(f.display, 'listening');
      assert.equal(listening.round.result, null);
      await play(f, key, guesser);
      if (!secret(guesser)?.answers) await until(guesser.socket, 'sabotage:private', s => s?.answers);
      const answers = secret(guesser).answers;
      assert.equal(last(f.display).round.result, null);
      const pool = target.bilingualWrongAnswers;
      assert.ok(answers.every(a => displayName(a.name) === displayName(target.name) || pool.includes(displayName(a.name))));
      assert.equal(answers.filter(a => displayName(a.name) !== displayName(target.name)).length, 3);
      assert.ok(answers.every(a => Object.keys(a).length === 2), 'no answer annotations before reveal');
      const correctAnswerId = correctAnswer(guesser, target).id;
      const chosen = n % 2 ? wrongAnswer(guesser, target) : correctAnswer(guesser, target);
      assert.equal((await ack(guesser, 'sabotage:guess', { key, answer: chosen.id })).ok, true);
      const state = await phase(f.display, 'result');
      const result = state.round.result;
      assert.equal(state.final, null);
      assert.deepEqual(result.answerOptions.map(({id,name}) => ({id,name})), answers);
      assert.equal(result.answerOptions.find(a => a.correct).id, correctAnswerId);
      assert.equal(result.answerOptions.find(a => a.chosen).id, chosen.id);
      assert.deepEqual(result.answerOptions.find(a => a.decoy).name, intendedDecoy);
      assert.deepEqual(result.soundOptions.map(({id,label}) => ({id,label})), soundboard);
      assert.equal(result.soundOptions.filter(s => s.used).length, result.clips.length);
      assert.deepEqual(new Set(result.clips.map(c => c.soundId)), new Set(result.soundOptions.filter(s => s.used).map(s => s.id)));
      assert.ok(result.clips.every(c => c.label.en === content.sounds[c.soundId].label.en));
      assert.ok(result.soundOptions.every(s => s.onTarget === target.soundIds.includes(s.id)));
      assert.ok(result.clips.every(c => c.onTarget === target.soundIds.some(id => content.sounds[id].label.en === c.label.en)));
      assert.deepEqual(result.clips.filter(c => c.accidental).map(c => c.author), [confusing.nickname]);
      assert.equal(result.clips.find(c => c.author === designers[1].nickname).accidental, false);
      assert.ok(result.clips.filter(c => c.sabotage).every(c => !c.accidental));
      if (n === 0) {
        const observer = await f.connect();
        assert.deepEqual(last(observer).round.result, result);
      }
      await nextRound(f.players, key);
    }
    const done = await phase(f.display, 'finished');
    assert.equal(done.final.accidental.total, 4);
    assert.deepEqual(new Map(done.final.accidental.players.map(p => [p.nickname, p.count])), accidental);
    const award = done.final.awards.find(a => a.kind === 'confusion');
    const max = Math.max(...accidental.values());
    assert.equal(award.value, max);
    assert.deepEqual(new Set(award.names), new Set([...accidental].filter(([,n]) => n === max).map(([name]) => name)));
    assert.equal((await ack(f.host, 'sabotage:lobby')).ok, true);
    assert.equal((await phase(f.display, 'lobby')).final, null);
  }
});

test('extra-bot setting leaves guessing and soundboard algorithms unchanged and bots prefer their own sound pools', async t => {
  let first;
  for (const extraSaboteurBot of [false, true]) {
    const f = await room(t, 2, { random: () => .999 });
    assert.equal((await ack(f.host, 'sabotage:settings', { choosing: 0, guessing: 0, extraSaboteurBot, turns: 1 })).ok, true);
    assert.equal((await ack(f.host, 'sabotage:start')).ok, true);
    const choosing = await phase(f.display, 'choosing'), key = choosing.round.key;
    await Promise.all(f.players.map(p => secret(p)?.key === key ? null : until(p.socket, 'sabotage:private', v => v?.key === key)));
    const guesser = f.players.find(p => secret(p).role === 'guesser');
    const writer = f.players.find(p => p !== guesser), target = targetOf(writer);
    const board = secret(writer).sounds;
    assertBoard(board, target);
    if (first) assert.deepEqual({ target: target.id, board }, { target: first.target, board: first.board }, 'same target and random choices produce the same board with either extra-bot setting');
    else first = { target: target.id, board };
    // Both sound pools remain available after the human's pick.
    assert.equal((await pick(writer, key, target.soundIds[0])).ok, true);
    await phase(f.display, 'listening'); await play(f, key, guesser);
    const answers = secret(guesser).answers;
    if (first.answers) assert.deepEqual(answers, first.answers, 'extra bot does not change guessing options');
    else first.answers = answers;
    const pool = target.bilingualWrongAnswers;
    assert.ok(answers.every(a => displayName(a.name) === displayName(target.name) || pool.includes(displayName(a.name))));
    assert.equal((await ack(guesser, 'sabotage:guess', { key, answer: correctAnswer(guesser, target).id })).ok, true);
    const result = (await phase(f.display, 'result')).round.result;
    for (const clip of result.clips.filter(c => c.author.startsWith('Bot '))) {
      assert.ok((clip.sabotage ? target.sabotageSoundIds : target.soundIds).includes(clip.soundId), clip.author + ' chose from its preferred pool');
    }
  }
});


test('published saboteur count is fixed for the round and rescales at the next boundary', async t => {
  const f = await room(t, 6);
  assert.equal((await ack(f.host, 'sabotage:settings', { choosing: 0, guessing: 0, extraSaboteurBot: true, turns: 1 })).ok, true);
  assert.equal((await ack(f.host, 'sabotage:start')).ok, true);
  const choosing = await phase(f.display, 'choosing'), key = choosing.round.key;
  assert.equal(choosing.round.saboteurCount, 3);
  await Promise.all(f.players.map(p => secret(p)?.key === key ? null : until(p.socket, 'sabotage:private', v => v?.key === key)));
  const guesser = f.players.find(p => secret(p).role === 'guesser');
  const writers = f.players.filter(p => p !== guesser);
  const target = targetOf(writers[0]);
  for (const [i, writer] of writers.entries()) assert.equal((await pick(writer, key, secret(writer).sounds[i].id)).ok, true);
  await phase(f.display, 'listening'); await play(f, key, guesser);
  const absent = writers[0];
  const offline = until(f.display.socket, 'sabotage:state', s => s.roster.some(p => !p.online));
  absent.socket.disconnect();
  assert.equal((await offline).round.saboteurCount, 3);
  assert.equal((await ack(guesser, 'sabotage:guess', { key, answer: correctAnswer(guesser, target).id })).ok, true);
  const revealed = await phase(f.display, 'result');
  assert.equal(revealed.round.result.saboteurs.length, 3);
  await nextRound(f.players.filter(p => p !== absent), key);
  const second = await phase(f.display, 'choosing');
  assert.equal(second.round.saboteurCount, 2);
  assert.equal(second.roster.filter(p => p.bot).length, 1);
  const restored = await f.connect();
  assert.equal((await ack(restored, 'player:resume', { token: absent.token })).ok, true);
  assert.equal(secret(restored), null);
  assert.equal(last(f.display).round.saboteurCount, 2);
});

test('listener disconnect freezes their guessing clock and preserves answer options', async t => {
  const f = await room(t,2,{guessingMs:400});
  assert.equal((await ack(f.host,'sabotage:start')).ok,true);
  const choosing = await phase(f.display,'choosing'), key=choosing.round.key;
  await Promise.all(f.players.map(p=>secret(p)?.key===key?null:until(p.socket,'sabotage:private',v=>v?.key===key)));
  const guesser = f.players.find(p=>secret(p).role==='guesser');
  const writer = f.players.find(p=>p!==guesser), target=targetOf(writer);
  assert.equal((await pick(writer,key)).ok,true);
  await phase(f.display,'listening'); await play(f,key,guesser);
  const options=secret(guesser).answers;
  const waiting=until(f.display.socket,'sabotage:state',s=>s.round?.waitingFor?.includes(guesser.nickname));
  guesser.socket.disconnect();
  const paused=await waiting;
  assert.equal(paused.phase,'guessing'); assert.ok(paused.round.pausedMs>0);
  assert.equal(paused.round.deadline,null);
  await sleep(500);
  assert.equal(last(f.display).phase,'guessing');
  const restored=await f.connect();
  const resume=until(f.display.socket,'sabotage:state',s=>s.phase==='guessing' && s.round.deadline!==null);
  assert.equal((await ack(restored,'player:resume',{token:guesser.token})).ok,true);
  assert.equal((await resume).round.key,key);
  assert.deepEqual(secret(restored).answers,options);
  assert.equal((await ack(restored,'sabotage:guess',{key,answer:correctAnswer(restored,target).id})).ok,true);
  assert.equal((await phase(f.display,'result')).match.group,1);
});
