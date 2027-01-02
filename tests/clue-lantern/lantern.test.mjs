import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fixture, signal, until } from '../support/rooms.mjs';
import { cleanGuess, lanternWords, matchesAnswer, normalizeWord } from '../../dist/server/games/clue-lantern/server/lantern-words.js';

const game = 'clue-lantern';
const api = '/api/clue-lantern-rooms';
const ack = (socket, event, ...args) => socket.timeout(1500).emitWithAck(event, ...args);
const pause = () => sleep(130); // Game actions are rate-limited per socket.
const state = (socket, predicate = () => true) => until(socket, 'lantern:state', predicate);
async function room(t, options = {}, count = 3) {
  const f = await fixture(t, '', undefined, undefined, undefined, undefined, { random: () => .999, ...options });
  async function open(target, host = false) {
    const socket = await f.client({ auth: { game, roomId: target.id, hostToken: host ? target.hostToken : undefined } });
    const trace = { socket, public: [], private: [] };
    socket.on('lantern:state', snapshot => trace.public.push(snapshot));
    socket.on('lantern:private', snapshot => trace.private.push(snapshot));
    const watched = state(socket);
    socket.emit('lobby:watch');
    await watched;
    return trace;
  }
  const created = await f.createRoom(api);
  const host = await open(created, true);
  const display = await open(created);
  const people = [];
  for (let i = 0; i < count; i++) {
    const player = await open(created);
    Object.assign(player, await ack(player.socket, 'player:join', { nickname: ['Aistė', 'Jūratė', 'Ąžuolas'][i] ?? `Player ${i + 1}` }));
    assert.equal(player.ok, true);
    people.push(player);
  }
  return { ...f, created, host, display, people, open };
}
const latest = (client, type = 'public') => client[type].at(-1);
async function start(f, settings) {
  if (settings) {
    assert.equal((await ack(f.host.socket, 'lantern:settings', settings)).ok, true);
    await pause();
  }
  const next = state(f.display.socket, s => s.phase === 'writing');
  const assigned = f.people.filter(player => player.socket.connected)
    .map(player => until(player.socket, 'lantern:private', snapshot => snapshot !== null));
  assert.equal((await ack(f.host.socket, 'lantern:start')).ok, true);
  const [writing] = await Promise.all([next, ...assigned]);
  return writing;
}
const defaultSettings = { mode: 'cooperative', minutes: 7, turns: 2, writing: 45, guessing: 45, difficulty: 'mixed' };
const sendClues = (player, key, ...clues) => ack(player.socket, 'lantern:clues', { key, clues });
const edit = (client, round, revision, request) =>
  ack(client.socket, 'lantern:review-edit', { key: round.key, revision, ...request });
const approve = (client, round, revision = 0, approved = true) =>
  ack(client.socket, 'lantern:review-approve', { key: round.key, revision, approved });
const vote = (client, key, ready = true) => ack(client.socket, 'lantern:next-vote', { key, ready });
async function voteTogether(players, key) {
  const replies = await Promise.all(players.map(player => vote(player, key)));
  assert.ok(replies.every(reply => reply.ok), JSON.stringify(replies));
}
const finishReview = (client, round) => ack(client.socket, 'lantern:review-finish', { key: round.key });
const writerReview = (client, revision) =>
  until(client.socket, 'lantern:private', snapshot => snapshot?.review?.revision === revision);
function firstWord(id, count) {
  const index = lanternWords.findIndex(word => word.id === id);
  assert.ok(index > 0);
  let draw = 0;
  return () => draw++ === count - 1 + lanternWords.length - 1 - index ? 0 : .999999;
}


test('every production label and alias passes the real guess validator and exact matcher', () => {
  assert.equal(lanternWords.length, 606);
  assert.equal(new Set(lanternWords.map(word => word.category)).size, 9);
  for (const difficulty of ['easy', 'mixed', 'hard'])
    assert.ok(lanternWords.filter(word => difficulty === 'mixed' || word.difficulty === difficulty).length >= 24);

  const ids = new Set(), targets = new Map(), owners = new Map();
  for (const word of lanternWords) {
    assert.match(word.lt, /^\p{L}+$/u, `Multiword or malformed Lithuanian target: ${word.lt}`);
    assert.match(word.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.ok(!ids.has(word.id), `Duplicate ID: ${word.id}`);
    ids.add(word.id);
    assert.ok(['easy', 'hard'].includes(word.difficulty));
    for (const key of new Set([normalizeWord(word.en), normalizeWord(word.lt)])) {
      assert.ok(key && !targets.has(key), `Duplicate or missing target: ${word.id} / ${key}`);
      targets.set(key, word.id);
    }
    const seen = new Set();
    for (const answer of word.accepted) {
      const key = normalizeWord(answer);
      assert.ok(!seen.has(key), `Redundant alias: ${word.id} / ${answer}`);
      seen.add(key);
      // Cross-concept collisions are errors. There are no shared accepted spellings in this deck.
      assert.ok(!owners.has(key), `Ambiguous answer ${answer}: ${owners.get(key)} / ${word.id}`);
      owners.set(key, word.id);
    }
    for (const answer of [word.en, word.lt, ...word.accepted]) {
      assert.equal(answer, answer.trim(), `Malformed entry: ${word.id}`);
      for (const spelling of [answer, answer.normalize('NFD'), normalizeWord(answer).toUpperCase()]) {
        const input = cleanGuess(`  ${spelling.replaceAll(' ', '  ')}  `);
        assert.ok(input && matchesAnswer(word, input), `Unplayable answer: ${word.id} / ${spelling}`);
      }
    }
  }
  assert.equal(normalizeWord('  Šviežias   Žodis  '), 'sviezias zodis');
  assert.equal(normalizeWord('Me\u0307nulis'), 'menulis');
  assert.equal(cleanGuess('Katė 123'), null);
  const byId = id => lanternWords.find(word => word.id === id);
  for (const [id, input] of [['cinema', 'kino teatras'], ['cinema', 'MOVIE THEATRE'],
    ['magnifying-glass', 'didinamasis  stiklas'], ['remote-control', 'pultelis'],
    ['remote-control', 'NUOTOLINIO VALDYMO PULTAS'], ['lawyer', 'TEISININKE'],
    ['pharmacy', "CHEMIST'S SHOP"], ['hide-and-seek', 'Hide and seek'], ['aurora', 'poliarine pasvaiste'],
    ['whistle', 'SVILPUKAS'], ['flashlight', 'Electric torch'], ['town-hall', 'Rotuse']]) {
    assert.ok(matchesAnswer(byId(id), cleanGuess(input)), `${id} should accept ${input}`);
  }
  for (const [id, input] of [['blueberry', 'Mėlynė'], ['stoat', 'Šiaurinis elnias'],
    ['strait', 'Valstybės siena'], ['transistor', 'Elektros grandinė'], ['whistle', 'Laptop'],
    ['flashlight', 'Nešiojamas kompiuteris'], ['remote-control', 'Telefonas']]) {
    assert.ok(!matchesAnswer(byId(id), cleanGuess(input)), `${id} should reject ${input}`);
  }
});

test('round secrets stay private and all unique clues appear together before a bilingual guess', async t => {
  const f = await room(t, {}, 4);
  const [guesser, a, b, c] = f.people;
  assert.equal((await ack(f.display.socket, 'lantern:start')).ok, false);
  assert.equal((await ack(f.host.socket, 'lantern:settings', { ...defaultSettings, writing: 31 })).ok, false);
  await pause();
  const writing = await start(f);
  assert.deepEqual(writing.settings, defaultSettings);
  const { key, deadline } = writing.round;
  assert.deepEqual(latest(guesser, 'private'), { key, role: 'guesser' });
  assert.deepEqual(latest(a, 'private').target, { en: 'Cat', lt: 'Katė' });
  assert.equal(latest(a, 'private').slots, 2);
  assert.equal(f.host.private.length + f.display.private.length, 0);
  assert.doesNotMatch(JSON.stringify(writing), /Katė|"cat"|accepted|target/i);
  assert.equal((await sendClues(guesser, key, 'Black', 'Pet')).ok, false);
  assert.equal((await sendClues(a, key, ' Kate ', 'Pet')).ok, false);
  await pause();
  assert.equal((await sendClues(a, key, 'secret word', 'Pet')).ok, false);
  assert.equal(latest(a).round.deadline, deadline);
  await pause();
  assert.equal((await sendClues(a, key, 'Žara', 'zara')).ok, false);
  await pause();
  assert.equal((await sendClues(a, key, 'Žara', 'Night')).ok, true);
  const joined = await f.open(f.created);
  const restored = signal(joined.socket, 'lantern:private');
  a.socket.disconnect();
  assert.equal((await ack(joined.socket, 'player:resume', { token: a.token })).ok, true);
  assert.deepEqual((await restored).submitted, ['Žara', 'Night']);
  assert.equal(latest(joined).round.deadline, deadline);
  assert.equal((await sendClues(joined, key, 'Pet', 'Whiskers')).ok, false);
  assert.equal((await sendClues(b, key, 'zara', 'Crater')).ok, true);
  const reviewing = state(f.display.socket, s => s.phase === 'review');
  const privateReview = writerReview(c, 0);
  assert.equal((await sendClues(c, key, 'Tides', 'Orbit')).ok, true);
  const review = await reviewing;
  assert.equal(review.round.deadline, null);
  const repeated = (await privateReview).review.groups.find(group => group.repeated);
  assert.deepEqual(repeated.words, ['Žara', 'zara']);
  assert.equal(repeated.manual, false);
  assert.equal((await edit(b, review.round, 0, { action: 'split', id: repeated.id })).ok, false);
  await pause();
  const guessing = state(f.display.socket, s => s.phase === 'guessing');
  for (const writer of [joined, b, c]) assert.equal((await approve(writer, review.round)).ok, true);
  const open = await guessing;
  assert.deepEqual([...open.round.cards].sort(), ['Crater', 'Night', 'Orbit', 'Tides']);
  assert.deepEqual(latest(guesser).round.cards, open.round.cards);
  assert.doesNotMatch(JSON.stringify(open.round), /authors|Žara|zara|target|Katė/);
  assert.equal((await ack(c.socket, 'lantern:guess', { key, guess: 'Cat' })).ok, false);
  assert.equal((await ack(guesser.socket, 'lantern:guess', { key, guess: '123' })).ok, false);
  assert.equal(latest(guesser).round.deadline, open.round.deadline);
  const guessAgain = await f.open(f.created);
  const restoredGuess = signal(guessAgain.socket, 'lantern:private');
  guesser.socket.disconnect();
  assert.equal((await ack(guessAgain.socket, 'player:resume', { token: guesser.token })).ok, true);
  assert.deepEqual(await restoredGuess, { key, role: 'guesser' });
  assert.ok(latest(guessAgain).round.deadline >= open.round.deadline);
  assert.ok(latest(guessAgain).round.deadline - open.round.deadline < 1000);
  assert.deepEqual(latest(guessAgain).round.cards, open.round.cards);
  const result = state(f.display.socket, s => s.phase === 'result');
  assert.equal((await ack(guessAgain.socket, 'lantern:guess', { key, guess: ' KATE ' })).ok, true);
  const resolved = await result;
  assert.deepEqual(resolved.round.result.target, { en: 'Cat', lt: 'Katė' });
  assert.equal(resolved.round.result.guess, 'KATE');
  assert.equal(resolved.round.result.earned, 1);
  assert.equal(resolved.match.score, 1);
  assert.deepEqual(resolved.round.result.clues.find(v => v.text === 'Žara'), {
    text: 'Žara', clues: [{ text: 'Žara', author: 'Jūratė' }, { text: 'zara', author: 'Ąžuolas' }], manual: false, eliminated: true,
  });
  await pause();
  assert.equal((await ack(guessAgain.socket, 'lantern:guess', { key, guess: 'Cat' })).ok, false);
});

test('all repeats, disconnect, partial/empty writing deadline and final score progress once', async t => {
  const f = await room(t, { writingMs: 760, guessingMs: 520 });
  const first = await start(f, { ...defaultSettings, turns: 1 });
  const [a, b, c] = f.people;
  const key = first.round.key;
  const reviewed = state(f.display.socket, s => s.phase === 'review');
  assert.equal((await sendClues(b, key, 'Žara', 'Night')).ok, true);
  assert.equal((await sendClues(c, key, 'Zara', 'night')).ok, true);
  const review = await reviewed;
  await sleep(850);
  assert.equal(latest(f.display).phase, 'review');
  assert.equal(latest(f.display).round.deadline, null);
  const opened = state(f.display.socket, s => s.phase === 'result');
  for (const writer of [b, c]) assert.equal((await approve(writer, review.round)).ok, true);
  const result = await opened;
  assert.equal(result.round.result.outcome, 'all-eliminated');
  assert.equal(result.round.result.earned, 0);
  assert.equal(result.round.deadline, null);
  assert.deepEqual(result.round.cards, []);
  assert.ok(result.round.result.clues.every(v => v.eliminated && v.clues.length === 2));
  assert.equal((await ack(a.socket, 'lantern:guess', { key, guess: 'Cat' })).ok, false);

  await pause();
  const secondRound = state(f.display.socket, s => s.phase === 'writing');
  await voteTogether(f.people, key);
  const second = await secondRound;
  assert.notEqual(second.round.guesser, first.round.guesser);
  assert.equal((await sendClues(a, key, 'Pet', 'Black')).ok, false);
  await pause();
  assert.equal((await sendClues(a, second.round.key, 'Pet', 'Black')).ok, true);
  const partialReview = state(f.display.socket, s => s.phase === 'review');
  b.socket.disconnect(); c.socket.disconnect();
  const reviewOfPartial = await partialReview;
  const partial = state(f.display.socket, s => s.phase === 'guessing');
  assert.equal((await approve(a, reviewOfPartial.round)).ok, true);
  const phase = await partial;
  assert.deepEqual([...phase.round.cards].sort(), ['Black', 'Pet']);
  assert.ok(phase.round.pausedMs > 0);
  assert.equal(phase.round.deadline, null);
  await sleep(600);
  assert.equal(latest(f.display).phase, 'guessing');
  const resumed = await f.open(f.created);
  const resumedGuess = state(f.display.socket, s => s.phase === 'guessing' && s.round.deadline !== null);
  assert.equal((await ack(resumed.socket, 'player:resume', { token: b.token })).ok, true);
  await resumedGuess;
  const timeout = await state(f.display.socket, s => s.phase === 'result');
  assert.equal(timeout.round.result.outcome, 'timeout');
  assert.equal(timeout.match.score, 0);
  assert.equal((await ack(resumed.socket, 'lantern:guess', { key: second.round.key, guess: 'Dog' })).ok, false);

  const thirdRound = state(f.display.socket, s => s.phase === 'writing');
  await pause();
  await voteTogether([a, resumed], second.round.key);
  const third = await thirdRound;
  const empty = await state(f.display.socket, s => s.phase === 'result');
  assert.equal(empty.round.result.outcome, 'empty');
  assert.deepEqual(empty.round.result.clues, []);
  assert.equal(new Set([first, second, third].map(s => s.round.guesser)).size, 3);
  assert.equal(new Set([result, timeout, empty].map(s => s.round.result.target.en)).size, 3);
  const finished = state(f.display.socket, s => s.phase === 'finished');
  await voteTogether([a, resumed], third.round.key);
  const summary = await finished;
  assert.equal(summary.match.score, 0);
  assert.equal(summary.match.correct, 0);
  assert.equal(summary.match.rounds, 3);
  const lobby = state(f.display.socket, s => s.phase === 'lobby');
  await pause();
  assert.equal((await ack(f.host.socket, 'lantern:lobby')).ok, true);
  assert.equal((await lobby).roster.length, 2);
  const other = await f.open(f.created);
  assert.equal((await ack(other.socket, 'player:resume', { token: c.token })).ok, true);
  await pause();
  const replay = await start({ ...f, people: [a, resumed, other] });
  assert.equal(replay.match.score, 0);
  assert.equal(replay.roster.length, 3);
  assert.ok(replay.round.key > third.round.key);
});

test('eight-player match is room-isolated with one clue per writer and room teardown', async t => {
  const f = await room(t, {}, 8);
  const alternate = await f.createRoom(api);
  const hostB = await f.open(alternate, true);
  const rogue = await f.open(f.created);
  assert.equal((await ack(rogue.socket, 'player:join', { nickname: 'Overflow' })).ok, false);
  const first = await start(f, { ...defaultSettings, difficulty: 'hard', turns: 3 });
  assert.equal(first.match.rounds, 24);
  assert.equal(latest(hostB).phase, 'lobby');
  assert.equal(hostB.private.length, 0);
  assert.equal(f.people.filter(p => latest(p, 'private')?.slots === 1).length, 7);
  const alien = await f.open(alternate);
  assert.equal((await ack(alien.socket, 'player:resume', { token: f.people[0].token })).ok, false);
  const [guesser, ...writers] = f.people;
  const { key } = first.round;
  const review = state(f.display.socket, s => s.phase === 'review');
  for (const [i, writer] of writers.entries()) {
    assert.equal((await sendClues(writer, key, ['Yew', 'Owl', 'Pine', 'Fox', 'Leaf', 'Ant', 'Nest'][i])).ok, true);
  }
  await review;
  assert.equal(latest(hostB).phase, 'lobby');
  assert.equal((await finishReview(f.display, first.round)).ok, false);
  await pause();
  const opened = state(f.display.socket, s => s.phase === 'guessing');
  assert.equal((await finishReview(f.host, first.round)).ok, true);
  assert.equal((await opened).round.cards.length, 7);
  const pass = state(f.display.socket, s => s.phase === 'result');
  assert.equal((await ack(guesser.socket, 'lantern:guess', { key, guess: null })).ok, true);
  assert.equal((await pass).round.result.outcome, 'pass');
  await pause();
  const writing = state(f.display.socket, s => s.phase === 'writing');
  await voteTogether(f.people, key);
  await writing;
  const closed = signal(f.display.socket, 'room:closed');
  assert.equal((await ack(f.host.socket, 'room:end')).ok, true);
  await closed;
  assert.equal((await (await fetch(f.url + api)).json()).some(room => room.id === f.created.id), false);
  assert.equal((await (await fetch(f.url + api)).json()).some(room => room.id === alternate.id), true);
  assert.ok(hostB.socket.connected);
});

test('Football review groups Lithuanian word families, preserves exact originals and isolates private review', async t => {
  const f = await room(t, { random: firstWord('football', 3) });
  const [g, a, b] = f.people;
  const { round } = await start(f);
  assert.deepEqual(latest(a, 'private').target, { en: 'Football', lt: 'Futbolas' });
  assert.equal((await sendClues(a, round.key, 'bega', 'kamuolys')).ok, true);
  const initial = writerReview(a, 0);
  assert.equal((await sendClues(b, round.key, 'begioja', 'kamuoliai')).ok, true);
  const review = (await initial).review;
  assert.equal(review.groups.length, 4);
  assert.ok(review.groups.every(group => !group.repeated));
  assert.equal(latest(f.display).phase, 'review');
  assert.equal(latest(f.display).round.deadline, null);
  assert.deepEqual(latest(f.display).round.cards, []);
  const secret = /bega|begioja|kamuol|football|futbolas|revision|groups|target/i;
  for (const client of [g, f.host, f.display]) {
    assert.doesNotMatch(JSON.stringify(latest(client)), secret);
    assert.doesNotMatch(JSON.stringify(client.private), secret);
    assert.equal((await edit(client, round, 0, { action: 'group', ids: [0, 2] })).ok, false);
  }
  g.socket.disconnect();
  const g2 = await f.open(f.created);
  const gPrivate = signal(g2.socket, 'lantern:private');
  assert.equal((await ack(g2.socket, 'player:resume', { token: g.token })).ok, true);
  assert.deepEqual(await gPrivate, { key: round.key, role: 'guesser' });
  assert.doesNotMatch(JSON.stringify(latest(g2)), secret);
  assert.equal((await approve(g2, round)).ok, false);
  await pause();
  assert.equal((await ack(g2.socket, 'lantern:guess', { key: round.key, guess: 'Football' })).ok, false);

  assert.equal((await approve(a, round)).ok, true);
  assert.equal(latest(f.display).roster.find(p => p.nickname === a.nickname).approved, true);
  await pause();
  assert.equal((await approve(a, round, 0, false)).ok, true);
  assert.equal(latest(f.display).roster.find(p => p.nickname === a.nickname).approved, false);
  await pause();
  assert.equal((await approve(a, round)).ok, true);
  await pause();
  const seen = [writerReview(a, 1), writerReview(b, 1)];
  const edits = await Promise.all([edit(b, round, 0, { action: 'group', ids: [0, 2, 3] }),
    edit(a, round, 0, { action: 'group', ids: [1, 2] })]);
  assert.equal(edits.filter(reply => reply.ok).length, 1);
  const [afterA, afterB] = await Promise.all(seen);
  assert.deepEqual(afterA.review, afterB.review);
  assert.equal(afterA.review.approved, false);
  assert.ok(latest(f.display).roster.every(p => !p.approved));
  const firstGroup = afterA.review.groups.find(group => group.manual);
  await pause();
  assert.equal((await approve(a, round, 0)).ok, false);
  const combined = writerReview(b, 2);
  assert.equal((await edit(b, round, 1, { action: 'group', ids: afterB.review.groups.map(group => group.id) })).ok, true);
  assert.deepEqual((await combined).review.groups[0].words, ['bega', 'kamuolys', 'begioja', 'kamuoliai']);
  assert.ok(firstGroup.words.length >= 2);
  await pause();
  const restored = writerReview(a, 3);
  assert.equal((await edit(a, round, 2, { action: 'split', id: 0 })).ok, true);
  assert.equal((await restored).review.groups.length, 4);
  await pause();
  assert.equal((await edit(a, round, 3, { action: 'group', ids: [0, 2] })).ok, true);
  const both = writerReview(a, 5);
  assert.equal((await edit(b, round, 4, { action: 'group', ids: [1, 3] })).ok, true);
  assert.deepEqual((await both).review.groups.map(group => group.words), [['bega', 'begioja'], ['kamuolys', 'kamuoliai']]);

  await pause();
  assert.equal((await approve(a, round, 5)).ok, true);
  a.socket.disconnect();
  const a2 = await f.open(f.created);
  const resumed = writerReview(a2, 5);
  assert.equal((await ack(a2.socket, 'player:resume', { token: a.token })).ok, true);
  assert.equal((await resumed).review.approved, true);
  assert.equal((await approve(a2, round, 5, false)).ok, true);
  assert.equal((await approve(b, round, 5)).ok, true);
  assert.equal(latest(f.display).phase, 'review');
  const open = state(f.display.socket, s => s.phase === 'result');
  a2.socket.disconnect();
  const skipped = (await open).round;
  assert.equal(skipped.deadline, null);
  assert.deepEqual(skipped.cards, []);
  assert.equal(f.display.public.some(snapshot => snapshot.phase === 'guessing'), false);
  assert.equal((await ack(g2.socket, 'lantern:guess', { key: round.key, guess: 'Futbolas' })).ok, false);
  const final = skipped.result;
  assert.equal(final.outcome, 'all-eliminated');
  assert.equal(final.earned, 0);
  assert.ok(final.clues.every(group => group.manual && group.eliminated));
  assert.deepEqual(final.clues.map(group => group.clues), [
    [{ text: 'bega', author: 'Jūratė' }, { text: 'begioja', author: 'Ąžuolas' }],
    [{ text: 'kamuolys', author: 'Jūratė' }, { text: 'kamuoliai', author: 'Ąžuolas' }],
  ]);
});

const battleSettings = { ...defaultSettings, mode: 'battle' };
const battleState = (f, predicate) => state(f.display.socket, s => s.battle && predicate(s.battle, s));
const teamOf = (f, team) => latest(f.display).roster.filter(p => p.team === team);
const choose = (player, team) => ack(player.socket, 'lantern:team', team);
async function setupBattle(f, redSize) {
  assert.equal((await ack(f.host.socket, 'lantern:settings', battleSettings)).ok, true);
  await Promise.all(f.people.map((player, index) => choose(player, index < redSize ? 'red' : 'blue')));
  await pause();
  const started = battleState(f, b => b.teams.red?.phase === 'writing');
  const roles = f.people.map(player => until(player.socket, 'lantern:private', snapshot => snapshot !== null));
  assert.equal((await ack(f.host.socket, 'lantern:start')).ok, true);
  const [snapshot] = await Promise.all([started, ...roles]);
  return snapshot.battle;
}
const guess = (player, round, answer) => ack(player.socket, 'lantern:guess', { key: round.key, guess: answer });
const targetOf = writer => latest(writer, 'private').target;
async function restore(f, player) {
  player.socket.disconnect();
  const restored = await f.open(f.created);
  const privateState = signal(restored.socket, 'lantern:private');
  Object.assign(restored, await ack(restored.socket, 'player:resume', { token: player.token }));
  assert.equal(restored.ok, true);
  await privateState;
  return restored;
}

test('Team Battle lobby validates authorization, durations, shuffle balance, late arrivals and locked membership', async t => {
  const f = await room(t, {}, 5);
  assert.deepEqual(latest(f.display).settings, defaultSettings);
  assert.equal((await choose(f.people[0], 'red')).ok, false);
  assert.equal((await ack(f.host.socket, 'lantern:settings', { ...battleSettings, minutes: 6 })).ok, false);
  await pause();
  assert.equal((await ack(f.host.socket, 'lantern:settings', battleSettings)).ok, true);
  assert.equal((await ack(f.display.socket, 'lantern:shuffle')).ok, false);
  await pause();
  assert.equal((await ack(f.host.socket, 'lantern:start')).ok, false);
  await pause();
  const shuffled = [f.display, ...f.people].map(client => state(client.socket, s => s.roster.every(player => player.team)));
  assert.equal((await ack(f.host.socket, 'lantern:shuffle')).ok, true);
  await Promise.all(shuffled);
  assert.deepEqual([teamOf(f, 'red').length, teamOf(f, 'blue').length].sort(), [2, 3]);
  const mover = f.people.find(p => latest(p).team === 'red');
  const moved = await restore(f, mover);
  assert.equal(latest(moved).team, 'red');
  assert.equal((await choose(moved, 'purple')).ok, false);
  await pause();
  const started = battleState(f, b => b.teams.red?.phase === 'writing');
  assert.equal((await ack(f.host.socket, 'lantern:start')).ok, true);
  const match = (await started).battle;
  assert.ok(Math.abs(match.deadline - latest(f.display).serverNow - 420_000) < 1000);
  assert.equal((await choose(moved, 'blue')).ok, false);
  await pause();
  assert.equal((await ack(f.host.socket, 'lantern:shuffle')).ok, false);
  const late = await f.open(f.created);
  assert.equal((await ack(late.socket, 'player:join', { nickname: 'Late player' })).ok, false);
  assert.equal(late.private.length, 0);
});

for (const [redSize, blueSize] of [[2, 2], [3, 3], [4, 4], [2, 3], [2, 6]]) {
  test(`Team Battle ${redSize}v${blueSize}: own roles, clue counts, target privacy and rotation`, async t => {
    const f = await room(t, {}, redSize + blueSize);
    const all = await setupBattle(f, redSize);
    assert.deepEqual(all.scores, { red: 0, blue: 0 });
    const first = all.teams.red.round;
    const second = all.teams.blue.round;
    const [rg, rw, ...others] = f.people.slice(0, redSize);
    const [bg, bw] = f.people.slice(redSize);
    const redTarget = targetOf(rw), blueTarget = targetOf(bw);
    assert.notDeepEqual(redTarget, blueTarget);
    for (const [player, round, team] of [[rg, first, 'red'], [bg, second, 'blue']]) {
      assert.deepEqual(latest(player, 'private'), { key: round.key, role: 'guesser' });
      assert.deepEqual(Object.keys(latest(player).battle.teams), [team]);
    }
    assert.equal(latest(rw, 'private').slots, 2);
    assert.equal(latest(bw, 'private').slots, blueSize > 4 ? 1 : 2);
    assert.doesNotMatch(JSON.stringify(all), /"target"|"review"|"groups"|"Katė"/);
    assert.equal(f.display.private.length + f.host.private.length, 0);
    assert.equal((await sendClues(bw, first.key, 'Yew', 'Orbit')).ok, false);
    await pause();
    const redGuessing = battleState(f, b => b.teams.red?.phase === 'guessing');
    for (const [i, writer] of [rw, ...others].entries()) {
      assert.equal((await sendClues(writer, first.key, ['Yew', 'Orbit', 'Whiskers'][i], ['Silver', 'Crater', 'Brisk'][i])).ok, true);
    }
    if (redSize > 2) {
      assert.equal(latest(f.display).battle.teams.red.phase, 'review');
      assert.equal(latest(f.display).battle.teams.red.round.deadline, null);
      await pause();
      await Promise.all([rw, ...others].map(writer => approve(writer, first)));
    }
    const opened = await redGuessing;
    assert.equal(opened.battle.teams.blue.phase, 'writing');
    assert.equal(latest(bw).battle.teams.red, undefined);
    assert.doesNotMatch(JSON.stringify(latest(bw)), /Whiskers|Silver/);
    const result = battleState(f, b => b.teams.red?.phase === 'result');
    assert.equal((await guess(rg, first, normalizeWord(redTarget.lt))).ok, true);
    const resultState = await result;
    assert.equal(resultState.battle.teams.red.round.result.earned, 1);
    assert.deepEqual(resultState.battle.scores, { red: 1, blue: 0 });
    assert.equal(latest(bw).battle.teams.red, undefined);
    assert.equal((await vote(f.host, first.key)).ok, false);
    assert.equal((await vote(bg, first.key)).ok, false);
    assert.equal(resultState.battle.teams.red.round.deadline, null);
    await pause();
    const changed = until(rg.socket, 'lantern:private', value => value?.role === 'writer' && value.key !== first.key);
    const nextRound = battleState(f, b => b.teams.red?.round?.number === 2);
    await voteTogether(f.people.slice(0, redSize), first.key);
    const next = await nextRound;
    await changed;
    assert.equal(next.battle.teams.red.round.guesser, resultState.battle.teams.red.roster[1].id);
    assert.equal(next.battle.teams.blue.round.key, second.key);
    assert.equal(next.battle.deadline, all.deadline);
    assert.notDeepEqual(targetOf(rg), blueTarget);
    assert.notDeepEqual(targetOf(rg), redTarget);
    assert.equal((await guess(rg, first, redTarget.en)).ok, false);
  });
}

test('concurrent clue review and guessing stay isolated; readiness and reconnect recover through every phase', async t => {
  const f = await room(t, { guessingMs: 10_000 }, 5);
  let [rg, rw, other, bg, bw] = f.people;
  const battle = await setupBattle(f, 3);
  const red = battle.teams.red.round, blue = battle.teams.blue.round;
  const redTarget = targetOf(rw), blueTarget = targetOf(bw);
  await sendClues(rw, red.key, 'Žara', 'Night');
  rw = await restore(f, rw);
  assert.deepEqual(latest(rw, 'private').submitted, ['Žara', 'Night']);
  assert.equal(latest(rw).round.deadline, red.deadline);
  const reviewed = battleState(f, b => b.teams.red.phase === 'review');
  await sendClues(other, red.key, 'zara', 'Nights');
  await reviewed;
  const phases = battleState(f, b => b.teams.red.phase === 'review' && b.teams.blue.phase === 'guessing');
  await sendClues(bw, blue.key, 'Petals', 'Breeze');
  const mixed = await phases;
  assert.equal(mixed.battle.teams.red.phase, 'review');
  assert.equal(mixed.battle.teams.blue.phase, 'guessing');
  assert.ok(!JSON.stringify(mixed.battle.teams.red).includes('Nights'));
  assert.ok(!JSON.stringify(latest(bg)).includes('Nights'));
  assert.ok(!JSON.stringify(latest(rg)).includes('Breeze'));
  assert.equal((await edit(bg, red, 0, { action: 'group', ids: [0, 1] })).ok, false);
  assert.equal((await approve(rw, red)).ok, true);
  rw = await restore(f, rw);
  assert.equal(latest(rw, 'private').review.approved, true);
  const changed = writerReview(other, 1);
  assert.equal((await edit(rw, red, 0, { action: 'group', ids: [1, 2] })).ok, true);
  assert.equal((await changed).review.approved, false);
  assert.equal(latest(rw, 'private').review.approved, false);
  // A disconnected writer no longer blocks the connected writer.
  const eliminated = battleState(f, b => b.teams.red.phase === 'result');
  other.socket.disconnect();
  await pause();
  assert.equal((await approve(rw, red, 1)).ok, true);
  const result = await eliminated;
  assert.equal(result.battle.teams.red.round.result.outcome, 'all-eliminated');
  assert.deepEqual(result.battle.teams.red.round.result.target, redTarget);
  assert.equal(result.battle.teams.blue.phase, 'guessing');
  bg = await restore(f, bg);
  assert.ok(latest(bg).round.deadline >= mixed.battle.teams.blue.round.deadline);
  assert.ok(latest(bg).round.deadline - mixed.battle.teams.blue.round.deadline < 1000);
  assert.equal(latest(bg).battle.deadline, mixed.battle.deadline);
  assert.deepEqual([...latest(bg).round.cards].sort(), ['Breeze', 'Petals']);
  assert.deepEqual(latest(bg, 'private'), { key: blue.key, role: 'guesser' });
  assert.equal((await guess(bg, blue, blueTarget.en)).ok, true);
  const blueResult = await restore(f, bg);
  assert.equal(latest(blueResult).round.result.outcome, 'correct');
  assert.equal(latest(blueResult, 'private'), null);
  assert.equal(latest(blueResult).battle.scores.blue, 1);
});

test('one offline team waits between rounds while the other plays; host can recover either review without seeing it', async t => {
  const f = await room(t, {}, 5);
  const [rg, rw, bg, bw, other] = f.people;
  const initial = await setupBattle(f, 2);
  const red = initial.teams.red.round, blue = initial.teams.blue.round;
  await sendClues(bw, blue.key, 'Yew', 'Orbit');
  const reviewed = battleState(f, b => b.teams.blue.phase === 'review');
  await sendClues(other, blue.key, 'Petals', 'Breeze');
  await reviewed;
  assert.equal(f.host.private.length, 0);
  await pause();
  assert.equal((await finishReview(f.host, blue)).ok, true);
  const bTarget = targetOf(rw);
  await sendClues(rw, red.key, 'Night', 'Silver');
  assert.equal((await guess(rg, red, bTarget.en)).ok, true);
  await pause();
  assert.equal((await vote(rw, red.key)).ok, true);
  const low = battleState(f, b => b.teams.red.round?.next?.total === 1);
  rw.socket.disconnect();
  await low;
  const waiting = battleState(f, b => b.teams.red.round?.next?.ready === 1);
  assert.equal((await vote(rg, red.key)).ok, true);
  const pending = await waiting;
  assert.equal(pending.battle.teams.red.phase, 'result');
  assert.equal(pending.battle.teams.blue.phase, 'guessing');
  assert.equal(pending.battle.deadline, initial.deadline);
  assert.equal((await guess(bg, blue, null)).ok, true);
  await pause();
  const blueNext = battleState(f, b => b.teams.blue.round?.number === 2);
  await voteTogether([bg, bw, other], blue.key);
  assert.equal((await blueNext).battle.teams.red.round.key, red.key);
  const redBack = battleState(f, b => b.teams.red.round?.number === 2);
  const restored = await restore(f, rw);
  const stateAfter = await redBack;
  assert.equal(stateAfter.battle.teams.red.round.guesser, latest(restored).roster[1].id);
  assert.equal(latest(restored).team, 'red');
});

for (const phase of ['writing', 'review', 'guessing', 'result', 'waiting']) {
  test(`global deadline wins during ${phase === 'waiting' ? 'result with one connected voter' : phase}, rejects concurrent stale events, and replays or returns to lobby`, async t => {
    let time = Date.now();
    const f = await room(t, { now: () => time, writingMs: 50_000, guessingMs: 50_000, battleMs: 80_000 }, 6);
    const initial = await setupBattle(f, 3);
    const [rg, rw, rr, bg, bw, br] = f.people;
    const red = initial.teams.red.round, blue = initial.teams.blue.round;
    const redTarget = targetOf(rw), blueTarget = targetOf(bw);
    if (phase !== 'writing') {
      const reviews = battleState(f, b => b.teams.red.phase === 'review' && b.teams.blue.phase === 'review');
      await Promise.all([sendClues(rw, red.key, 'Night', 'Silver'), sendClues(rr, red.key, 'Žara', 'Crater'),
        sendClues(bw, blue.key, 'Petals', 'Breeze'), sendClues(br, blue.key, 'Yew', 'Orbit')]);
      await reviews;
      if (phase !== 'review') {
        await pause();
        const guessing = battleState(f, b => b.teams.red.phase === 'guessing' && b.teams.blue.phase === 'guessing');
        await Promise.all([approve(rw, red), approve(rr, red), approve(bw, blue), approve(br, blue)]);
        await guessing;
        if (phase === 'result' || phase === 'waiting') {
          time += 10;
          const shown = battleState(f, b => b.teams.red.phase === 'result');
          assert.equal((await guess(rg, red, phase === 'waiting' ? redTarget.en : null)).ok, true);
          await shown;
          if (phase === 'waiting') {
            const offline = battleState(f, b => b.teams.red.round?.next?.total === 1);
            rw.socket.disconnect();
            rr.socket.disconnect();
            await offline;
          }
          await pause();
          const pending = battleState(f, b => b.teams.red.round?.next?.ready === 1);
          assert.equal((await vote(rg, red.key)).ok, true);
          assert.equal((await pending).battle.teams.red.phase, 'result');
          if (phase === 'result') assert.equal((await vote(rw, red.key)).ok, true);
        }
      }
    }
    // Incoming actions must enforce the deadline even before the scheduled callback.
    const expected = phase === 'waiting' ? { red: 1, blue: 0 } : { red: 0, blue: 0 };
    await pause();
    time = initial.deadline;
    const done = battleState(f, b => b.deadline === null);
    const results = await Promise.all([phase === 'result' ? vote(rr, red.key) : vote(rg, red.key, false), guess(rg, red, redTarget.en), guess(bg, blue, blueTarget.lt), sendClues(br, blue.key, 'Other', 'Unseen')]);
    assert.ok(results.every(reply => !reply.ok));
    const final = await done;
    assert.deepEqual(final.battle.scores, expected);
    assert.deepEqual(final.battle.teams, {});
    assert.equal(final.phase, 'finished');
    await pause();
    assert.equal(latest(bg, 'private'), null);
    const reconnected = await restore(f, bg);
    assert.equal(latest(reconnected).phase, 'finished');
    assert.equal(latest(reconnected).team, 'blue');
    const replay = battleState(f, b => b.key !== initial.key && b.deadline !== null);
    await pause();
    assert.equal((await ack(f.host.socket, 'lantern:start')).ok, true);
    assert.deepEqual((await replay).battle.members, final.battle.members);
    assert.deepEqual(latest(f.display).battle.scores, { red: 0, blue: 0 });
    assert.equal(latest(reconnected).team, 'blue');
    await pause();
    time = latest(f.display).battle.deadline;
    await vote(rg, red.key);
    await pause();
    const back = state(f.display.socket, s => s.phase === 'lobby');
    assert.equal((await ack(f.host.socket, 'lantern:lobby')).ok, true);
    await back;
    assert.equal(latest(reconnected).team, 'blue');
  });
}

test('both correct guesses count just before the shared boundary; duplicates and later actions cannot score', async t => {
  let time = Date.now();
  const f = await room(t, { now: () => time, writingMs: 200_000, guessingMs: 200_000, battleMs: 120_000 }, 4);
  const started = await setupBattle(f, 2);
  const [rg, rw, bg, bw] = f.people;
  const red = started.teams.red.round, blue = started.teams.blue.round;
  const redTarget = targetOf(rw), blueTarget = targetOf(bw);
  const open = battleState(f, b => b.teams.red.phase === 'guessing' && b.teams.blue.phase === 'guessing');
  await Promise.all([sendClues(rw, red.key, 'Silver', 'Crater'), sendClues(bw, blue.key, 'Petals', 'Breeze')]);
  const opened = await open;
  assert.equal(opened.battle.teams.red.round.deadline, started.deadline);
  assert.equal(opened.battle.teams.blue.round.deadline, started.deadline);
  time = started.deadline - 1;
  const both = battleState(f, b => b.scores.red === 1 && b.scores.blue === 1);
  const replies = await Promise.all([guess(rg, red, redTarget.en), guess(bg, blue, normalizeWord(blueTarget.lt))]);
  assert.ok(replies.every(reply => reply.ok));
  assert.equal((await both).battle.teams.red.phase, 'result');
  time++;
  await pause();
  const finished = battleState(f, b => b.deadline === null);
  const repeats = await Promise.all([guess(rg, red, redTarget.en), guess(bg, blue, blueTarget.en)]);
  assert.ok(repeats.every(reply => !reply.ok));
  assert.deepEqual((await finished).battle.scores, { red: 1, blue: 1 });
});

test('Team Battle needs only connected writers in successive rounds and restores the returning writer', async t => {
  const f = await room(t, {}, 5);
  const [g, writer, absent] = f.people;
  const initial = await setupBattle(f, 3);
  const first = initial.teams.red.round;
  const offline = battleState(f, b => b.teams.red.roster.some(p => p.nickname === absent.nickname && !p.online));
  absent.socket.disconnect();
  assert.equal((await offline).battle.teams.red.phase, 'writing');

  const firstGuessing = battleState(f, b => b.teams.red.phase === 'guessing');
  const answer = targetOf(writer).en;
  assert.equal((await sendClues(writer, first.key, 'Night', 'Silver')).ok, true);
  assert.deepEqual((await firstGuessing).battle.teams.red.round.cards.sort(), ['Night', 'Silver']);
  const next = battleState(f, b => b.teams.red.round?.number === 2);
  assert.equal((await guess(g, first, answer)).ok, true);
  await pause();
  await voteTogether([g, writer], first.key);
  await pause();
  const second = (await next).battle.teams.red.round;

  const secondGuessing = battleState(f, b => b.teams.red.phase === 'guessing');
  assert.equal((await sendClues(g, second.key, 'Orbit', 'Crater')).ok, true);
  const advanced = (await secondGuessing).battle;
  const back = await restore(f, absent);
  assert.equal(latest(back).round.key, second.key);
  assert.equal(latest(back).phase, 'guessing');
  assert.deepEqual(latest(back, 'private'), { key: second.key, role: 'writer' });
  assert.equal(advanced.deadline, initial.deadline);
  assert.equal(advanced.teams.blue.round.key, initial.teams.blue.round.key);
});

test('Team Battle rechecks writing on disconnect and retains submitted clues from offline writers', async t => {
  const f = await room(t, {}, 6);
  const [, submitted, remaining, pending] = f.people;
  const { teams: { red: { round } } } = await setupBattle(f, 4);
  assert.equal((await sendClues(submitted, round.key, 'Night', 'Silver')).ok, true);
  const offline = battleState(f, b => b.teams.red.roster.some(p => p.nickname === submitted.nickname && !p.online && p.submitted));
  submitted.socket.disconnect();
  assert.equal((await offline).battle.teams.red.phase, 'writing');
  assert.equal((await sendClues(remaining, round.key, 'Orbit', 'Crater')).ok, true);

  const review = writerReview(remaining, 0);
  pending.socket.disconnect();
  assert.deepEqual((await review).review.groups.flatMap(group => group.words).sort(), ['Crater', 'Night', 'Orbit', 'Silver']);

  const back = await restore(f, submitted);
  assert.equal(latest(back).phase, 'review');
  assert.equal(latest(back).round.key, round.key);
  assert.deepEqual(latest(back, 'private').review.groups, latest(remaining, 'private').review.groups);
  const guessing = battleState(f, b => b.teams.red.phase === 'guessing');
  assert.equal((await approve(back, round)).ok, true);
  await pause();
  assert.equal((await approve(remaining, round)).ok, true);
  assert.deepEqual((await guessing).battle.teams.red.round.cards.sort(), ['Crater', 'Night', 'Orbit', 'Silver']);
});

test('Team Battle keeps the writing timer with no connected writers and no submitted clues', async t => {
  const f = await room(t, {}, 4);
  const [, writer] = f.people;
  const { teams: { red: { round } } } = await setupBattle(f, 2);
  const offline = battleState(f, b => b.teams.red.roster.some(p => p.nickname === writer.nickname && !p.online));
  writer.socket.disconnect();
  assert.equal((await offline).battle.teams.red.phase, 'writing');

  const back = await restore(f, writer);
  assert.equal(latest(back).phase, 'writing');
  assert.equal(latest(back).round.deadline, round.deadline);
  assert.equal(latest(back, 'private').slots, 2);
  assert.deepEqual(latest(back, 'private').submitted, []);
  const guessing = battleState(f, b => b.teams.red.phase === 'guessing');
  assert.equal((await sendClues(back, round.key, 'Night', 'Silver')).ok, true);
  assert.deepEqual((await guessing).battle.teams.red.round.cards.sort(), ['Night', 'Silver']);
});

test('Cooperative result votes are per identity; final unanimous phone votes finish exactly once', async t => {
  let time = Date.now();
  const f = await room(t, { now: () => time, writingMs: 20_000 });
  const [a, b, c] = f.people;
  const first = await start(f, { ...defaultSettings, turns: 1 });
  const secondTab = await f.open(f.created);
  assert.equal((await ack(secondTab.socket, 'player:resume', { token: a.token })).ok, true);
  let current = first;
  for (let i = 1; i <= 3; i++) {
    await pause();
    time += 20_000;
    const result = state(f.display.socket, s => s.phase === 'result' && s.round.number === i);
    assert.equal((await vote(f.host, current.round.key)).ok, false);
    const { round } = await result;
    assert.equal(round.deadline, null);
    assert.deepEqual(round.next, { ready: 0, total: 3 });
    assert.equal((await vote(f.display, round.key)).ok, false);
    if (i === 1) {
      const firstVote = state(secondTab.socket, s => s.round?.key === round.key && s.nextVoted === true);
      assert.equal((await vote(a, round.key)).ok, true);
      assert.deepEqual((await firstVote).round.next, { ready: 1, total: 3 });
      assert.equal((await vote(secondTab, round.key)).ok, false);
      const unvoted = state(a.socket, s => s.round?.key === round.key && s.nextVoted === false);
      await pause();
      assert.equal((await vote(secondTab, round.key, false)).ok, true);
      assert.deepEqual((await unvoted).round.next, { ready: 0, total: 3 });
      await pause();
    }
    const next = state(f.display.socket, s => i === 3 ? s.phase === 'finished' : s.round?.number === i + 1);
    if (i === 3) {
      const twoReady = state(c.socket, s => s.round?.key === round.key && s.round.next?.ready === 2);
      await voteTogether([a, b], round.key);
      assert.deepEqual((await twoReady).round.next, { ready: 2, total: 3 });
      assert.equal(latest(f.display).phase, 'result');
      const duplicateFinal = await f.open(f.created);
      assert.equal((await ack(duplicateFinal.socket, 'player:resume', { token: c.token })).ok, true);
      const replies = await Promise.all([vote(c, round.key), vote(duplicateFinal, round.key)]);
      assert.equal(replies.filter(reply => reply.ok).length, 1);
    } else await voteTogether([a, b, c], round.key);
    current = await next;
  }
  assert.equal(f.display.public.filter(s => s.phase === 'finished').length, 1);
  assert.equal(current.match.rounds, 3);
});

test('a result has no timer and cannot advance with zero eligible voters', async t => {
  let time = Date.now();
  const f = await room(t, { now: () => time, writingMs: 20_000 });
  const first = await start(f);
  await pause();
  time += 20_000;
  const result = state(f.display.socket, s => s.phase === 'result');
  assert.equal((await vote(f.host, first.round.key)).ok, false);
  await result;
  const nobody = state(f.display.socket, s => s.round?.next?.total === 0);
  for (const player of f.people) player.socket.disconnect();
  assert.equal((await nobody).round.key, first.round.key);
  time += 5000;
  const extra = await f.open(f.created);
  assert.equal(latest(extra).phase, 'result');
  assert.deepEqual(latest(extra).round.next, { ready: 0, total: 0 });
  const back = await restore(f, f.people[0]);
  assert.equal(latest(back).phase, 'result');
  assert.deepEqual(latest(back).round.next, { ready: 0, total: 1 });
  const next = state(f.display.socket, s => s.round?.number === 2);
  assert.equal((await vote(back, first.round.key)).ok, true);
  assert.equal((await next).phase, 'writing');
});

test('a paused guesser does not extend the Team Battle match clock', async t => {
  let time=Date.now();
  const f=await room(t,{now:()=>time,writingMs:5000,guessingMs:5000,battleMs:10000},4);
  const initial=await setupBattle(f,2);
  const [rg,rw,bg,bw]=f.people;
  const red=initial.teams.red.round,blue=initial.teams.blue.round;
  const target=targetOf(bw);
  const bothGuessing=battleState(f,b=>b.teams.red.phase==='guessing' && b.teams.blue.phase==='guessing');
  await sendClues(rw,red.key,'Pet','Night');
  await sendClues(bw,blue.key,'Petals','Breeze');
  await bothGuessing;
  const held=battleState(f,b=>b.teams.red.round?.pausedMs!==undefined);
  rg.socket.disconnect();
  const waiting=await held;
  assert.equal(waiting.battle.deadline,initial.deadline);
  assert.equal(waiting.battle.teams.red.round.deadline,null);
  assert.equal((await guess(bg,blue,target.en)).ok,true);
  time=initial.deadline;
  const done=battleState(f,b=>b.deadline===null);
  await pause();
  assert.equal((await vote(bg,blue.key)).ok,false);
  assert.deepEqual((await done).battle.scores,{red:0,blue:1});
});
