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
const defaultSettings = { turns: 2, writing: 45, guessing: 45, difficulty: 'mixed' };
const sendClues = (player, key, ...clues) => ack(player.socket, 'lantern:clues', { key, clues });
const edit = (client, round, revision, request) =>
  ack(client.socket, 'lantern:review-edit', { key: round.key, revision, ...request });
const ready = (client, round, revision = 0, value = true) =>
  ack(client.socket, 'lantern:review-ready', { key: round.key, revision, ready: value });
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
  assert.ok(lanternWords.length >= 590 && lanternWords.length <= 640);
  assert.equal(new Set(lanternWords.map(word => word.category)).size, 9);
  for (const difficulty of ['easy', 'mixed', 'hard'])
    assert.ok(lanternWords.filter(word => difficulty === 'mixed' || word.difficulty === difficulty).length >= 24);

  const ids = new Set(), targets = new Map(), owners = new Map();
  for (const word of lanternWords) {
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
    ['pharmacy', "CHEMIST'S SHOP"], ['hide-and-seek', 'Hide and seek']]) {
    assert.ok(matchesAnswer(byId(id), cleanGuess(input)), `${id} should accept ${input}`);
  }
  for (const [id, input] of [['blueberry', 'Mėlynė'], ['reindeer', 'Elnias'],
    ['border', 'Siena'], ['circuit', 'Grandinė'], ['remote-control', 'Telefonas']]) {
    assert.ok(!matchesAnswer(byId(id), cleanGuess(input)), `${id} should reject ${input}`);
  }
});

test('round secrets are isolated, normalize exact clues, group repeats and spend points before a bilingual guess', async t => {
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
  for (const writer of [joined, b, c]) assert.equal((await ready(writer, review.round)).ok, true);
  const open = await guessing;
  assert.equal(open.round.points, 3);
  assert.equal(open.round.cards.length, 5);
  assert.equal(open.round.cards.filter(v => v.text).length, 2);
  assert.doesNotMatch(JSON.stringify(open.round), /authors|Žara|zara|target|Katė/);
  assert.equal((await ack(c.socket, 'lantern:guess', { key, guess: 'Cat' })).ok, false);
  assert.equal((await ack(guesser.socket, 'lantern:guess', { key, guess: '123' })).ok, false);
  assert.equal(latest(guesser).round.deadline, open.round.deadline);
  await pause();
  const firstReveal = state(guesser.socket, s => s.round?.points === 2);
  assert.equal((await ack(guesser.socket, 'lantern:reveal', { key, points: 3 })).ok, true);
  assert.equal((await firstReveal).round.deadline, open.round.deadline);
  await pause();
  assert.equal((await ack(guesser.socket, 'lantern:reveal', { key, points: 3 })).ok, false);
  await pause();
  const last = state(f.display.socket, s => s.round?.points === 1);
  assert.equal((await ack(guesser.socket, 'lantern:reveal', { key, points: 2 })).ok, true);
  assert.equal((await last).round.nextReveal, null);
  const guessAgain = await f.open(f.created);
  const restoredGuess = signal(guessAgain.socket, 'lantern:private');
  guesser.socket.disconnect();
  assert.equal((await ack(guessAgain.socket, 'player:resume', { token: guesser.token })).ok, true);
  assert.deepEqual(await restoredGuess, { key, role: 'guesser' });
  assert.equal(latest(guessAgain).round.deadline, open.round.deadline);
  const result = state(f.display.socket, s => s.phase === 'result');
  assert.equal((await ack(guessAgain.socket, 'lantern:guess', { key, guess: ' KATE ' })).ok, true);
  const resolved = await result;
  assert.deepEqual(resolved.round.result.target, { en: 'Cat', lt: 'Katė' });
  assert.equal(resolved.round.result.guess, 'KATE');
  assert.equal(resolved.round.result.earned, 1);
  assert.equal(resolved.match.score, 1);
  assert.deepEqual(resolved.round.result.clues.find(v => v.text === 'Žara'), {
    text: 'Žara', clues: [{ text: 'Žara', author: 'Jūratė' }, { text: 'zara', author: 'Ąžuolas' }], manual: false, used: true,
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
  const opened = state(f.display.socket, s => s.phase === 'guessing');
  for (const writer of [b, c]) assert.equal((await ready(writer, review.round)).ok, true);
  const guessing = await opened;
  assert.equal(guessing.round.points, 2);
  assert.equal(guessing.round.nextReveal, 'all');
  assert.equal(guessing.round.cards.filter(v => v.text).length, 1);
  const firstResult = state(f.display.socket, s => s.phase === 'result');
  assert.equal((await ack(a.socket, 'lantern:guess', { key, guess: 'Cat' })).ok, true);
  const result = await firstResult;
  assert.equal(result.round.result.earned, 2);
  assert.equal(result.round.result.clues.filter(v => v.used).length, 1);
  assert.equal(result.round.result.clues.every(v => v.clues.length === 2), true);

  await pause();
  const secondRound = state(f.display.socket, s => s.phase === 'writing');
  assert.equal((await ack(f.host.socket, 'lantern:next', { key })).ok, true);
  const second = await secondRound;
  assert.notEqual(second.round.guesser, first.round.guesser);
  assert.equal((await sendClues(a, key, 'Pet', 'Black')).ok, false);
  await pause();
  assert.equal((await sendClues(a, second.round.key, 'Pet', 'Black')).ok, true);
  const partialReview = state(f.display.socket, s => s.phase === 'review');
  b.socket.disconnect(); c.socket.disconnect();
  const reviewOfPartial = await partialReview;
  const partial = state(f.display.socket, s => s.phase === 'guessing');
  assert.equal((await ready(a, reviewOfPartial.round)).ok, true);
  const phase = await partial;
  assert.equal(phase.round.cards.length, 2);
  assert.equal(phase.round.nextReveal, null);
  const timeout = await state(f.display.socket, s => s.phase === 'result');
  assert.equal(timeout.round.result.outcome, 'timeout');
  assert.equal(timeout.match.score, 2);
  const resumed = await f.open(f.created);
  assert.equal((await ack(resumed.socket, 'player:resume', { token: b.token })).ok, true);
  assert.equal((await ack(resumed.socket, 'lantern:guess', { key: second.round.key, guess: 'Dog' })).ok, false);

  const thirdRound = state(f.display.socket, s => s.phase === 'writing');
  assert.equal((await ack(f.host.socket, 'lantern:next', { key: second.round.key })).ok, true);
  const third = await thirdRound;
  const empty = await state(f.display.socket, s => s.phase === 'result');
  assert.equal(empty.round.result.outcome, 'empty');
  assert.deepEqual(empty.round.result.clues, []);
  assert.equal(new Set([first, second, third].map(s => s.round.guesser)).size, 3);
  assert.equal(new Set([result, timeout, empty].map(s => s.round.result.target.en)).size, 3);
  const finished = state(f.display.socket, s => s.phase === 'finished');
  assert.equal((await ack(f.host.socket, 'lantern:next', { key: third.round.key })).ok, true);
  const summary = await finished;
  assert.equal(summary.match.score, 2);
  assert.equal(summary.match.correct, 1);
  assert.equal(summary.match.full, 0);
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
  assert.equal((await ack(f.host.socket, 'lantern:next', { key })).ok, true);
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
  assert.equal((await ready(g2, round)).ok, false);
  await pause();
  assert.equal((await ack(g2.socket, 'lantern:guess', { key: round.key, guess: 'Football' })).ok, false);

  assert.equal((await ready(a, round)).ok, true);
  assert.equal(latest(f.display).roster.find(p => p.nickname === a.nickname).ready, true);
  await pause();
  assert.equal((await ready(a, round, 0, false)).ok, true);
  assert.equal(latest(f.display).roster.find(p => p.nickname === a.nickname).ready, false);
  await pause();
  assert.equal((await ready(a, round)).ok, true);
  await pause();
  const seen = [writerReview(a, 1), writerReview(b, 1)];
  const edits = await Promise.all([edit(b, round, 0, { action: 'group', ids: [0, 2, 3] }),
    edit(a, round, 0, { action: 'group', ids: [1, 2] })]);
  assert.equal(edits.filter(reply => reply.ok).length, 1);
  const [afterA, afterB] = await Promise.all(seen);
  assert.deepEqual(afterA.review, afterB.review);
  assert.equal(afterA.review.ready, false);
  assert.ok(latest(f.display).roster.every(p => !p.ready));
  const firstGroup = afterA.review.groups.find(group => group.manual);
  await pause();
  assert.equal((await ready(a, round, 0)).ok, false);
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
  assert.equal((await ready(a, round, 5)).ok, true);
  a.socket.disconnect();
  const a2 = await f.open(f.created);
  const resumed = writerReview(a2, 5);
  assert.equal((await ack(a2.socket, 'player:resume', { token: a.token })).ok, true);
  assert.equal((await resumed).review.ready, true);
  assert.equal((await ready(a2, round, 5, false)).ok, true);
  assert.equal((await ready(b, round, 5)).ok, true);
  assert.equal(latest(f.display).phase, 'review');
  const open = state(f.display.socket, s => s.phase === 'guessing');
  a2.socket.disconnect();
  const guess = (await open).round;
  assert.equal(guess.points, 2);
  assert.equal(guess.cards.length, 2);
  assert.equal(guess.cards.filter(card => card.text).length, 1);
  assert.equal(guess.nextReveal, 'all');
  assert.ok(guess.deadline > Date.now());
  assert.doesNotMatch(JSON.stringify(guess), /begioja|kamuoliai|Jūratė|Ąžuolas/);
  const result = state(f.display.socket, s => s.phase === 'result');
  assert.equal((await ack(g2.socket, 'lantern:guess', { key: round.key, guess: 'Futbolas' })).ok, true);
  const final = (await result).round.result;
  assert.equal(final.earned, 2);
  assert.ok(final.clues.every(group => group.manual));
  assert.deepEqual(final.clues.map(group => group.clues), [
    [{ text: 'bega', author: 'Jūratė' }, { text: 'begioja', author: 'Ąžuolas' }],
    [{ text: 'kamuolys', author: 'Jūratė' }, { text: 'kamuoliai', author: 'Ąžuolas' }],
  ]);
});
