import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadPicturesDeck } from '../../dist/server/games/codenames-pictures/server/pictures-deck.js';
import { fixture, signal, until, watch } from '../support/rooms.mjs';

test('Codenames official rules uses a local PDF if present, or the original rulebook mirror', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'partyhub-rulebook-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'rulebook.pdf');
  const bytes = Buffer.from('%PDF-1.7\nlocal rulebook fixture');
  await writeFile(file, bytes);
  const { url } = await fixture(t, '', undefined, pathToFileURL(file));
  const path = url + '/codenames-pictures/rulebook.pdf';
  const pdf = await fetch(path);
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers.get('content-type'), 'application/pdf');
  assert.match(pdf.headers.get('content-disposition'), /^inline/);
  assert.deepEqual(Buffer.from(await pdf.arrayBuffer()), bytes);
  const head = await fetch(path, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('content-length'), String(bytes.length));
  assert.equal(await head.text(), '');
  await rm(file);
  const fallback = await fetch(path, { redirect: 'manual' });
  assert.equal(fallback.status, 302);
  assert.equal(fallback.headers.get('location'),
    'https://boardgamechamps.com/wp-content/uploads/2025/02/codenames-pictures-rules-en.pdf');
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
    await ack(socket).emitWithAck('pictures:team', { roundId: 1, team: 'red' });
  }
  assert.equal(remoteUpdates, 1);
  assert.equal((await ack(display).emitWithAck('pictures:spymaster', { roundId: 1, claim: true })).ok, false);
  assert.equal((await ack(display).emitWithAck('pictures:team', { roundId: 1, team: 'blue' })).ok, false);
  assert.equal((await ack(display).emitWithAck('player:join', { nickname: 'No team' })).ok, false);
  assert.equal((await ack(redA).emitWithAck('pictures:spymaster', { roundId: 1, claim: true })).ok, false);

  async function join(socket, nickname, team) {
    const own = signal(socket, 'pictures:assignment');
    const result = await ack(socket).emitWithAck('player:join', { nickname, team });
    assert.equal(result.ok, true);
    const { id, ...assignment } = await own;
    assert.match(id, /^[a-f0-9-]{36}$/);
    assert.deepEqual(assignment, { team, role: 'operative' });
    return { socket, id, nickname, token: result.token };
  }
  const a = await join(redA, 'Red A', 'red');
  const b = await join(redB, 'Red B', 'red');
  await join(blueA, 'Blue A', 'blue');
  await join(blueB, 'Blue B', 'blue');

  const redClaimed = until(display, 'pictures:setup', s => s.red.ready);
  const claims = await Promise.all([a, b].map(({socket}) => ack(socket).emitWithAck('pictures:spymaster', { roundId: 1, claim: true })));
  assert.equal(claims.filter(result => result.ok).length, 1);
  assert.match(claims.find(result => !result.ok).message, /already has a connected spymaster/);
  const [winner, otherRed] = claims[0].ok ? [a, b] : [b, a];
  const redBefore = await redClaimed;
  assert.equal(redBefore.red.players.filter(p => p.role === 'spymaster').length, 1);
  assert.equal(redBefore.blue.ready, false);

  // There is no client-supplied target or team for role actions.
  assert.equal((await ack(blueB).emitWithAck('pictures:spymaster', { roundId: 1, claim: 'red' })).ok, false);
  assert.equal((await ack(blueB).emitWithAck('pictures:team', { roundId: 1, team: 'green' })).ok, false);
  const ready = until(display, 'pictures:setup', s => s.red.ready && s.blue.ready);
  assert.deepEqual(await ack(blueA).emitWithAck('pictures:spymaster', { roundId: 1, claim: true }), { ok: true });
  const publicSetup = await ready;
  assert.deepEqual(Object.keys(publicSetup).sort(), ['blue', 'phase', 'pictureCount', 'red', 'roundId']);
  assert.deepEqual(Object.keys(publicSetup.red.players[0]).sort(), ['connected', 'nickname', 'role']);

  async function resume(player, role) {
    const socket = await open(room);
    const own = signal(socket, 'pictures:assignment');
    assert.equal((await ack(socket).emitWithAck('player:resume', { token: player.token })).ok, true);
    assert.deepEqual(await own, { id: player.id, team: 'red', role });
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
  assert.equal((await ack(otherRed.socket).emitWithAck('pictures:spymaster', { roundId: 1, claim: true })).ok, true);
  assert.equal((await replaced).red.ready, false);
  const restaffed = until(display, 'pictures:setup', s => s.red.ready);
  const former = await resume(winner, 'operative');
  assert.equal((await restaffed).red.players.filter(p => p.role === 'spymaster').length, 1);
  assert.equal((await ack(former).emitWithAck('pictures:spymaster', { roundId: 1, claim: false })).ok, true); // cannot release the current spy
  await flushDisplay(display);
  assert.equal(state.red.ready, true);

  const steppedDown = until(display, 'pictures:setup', s => !s.red.ready && s.red.players.every(p => p.role === 'operative'));
  assert.equal((await ack(otherRed.socket).emitWithAck('pictures:spymaster', { roundId: 1, claim: false })).ok, true);
  await steppedDown;
  const claimed = until(display, 'pictures:setup', s => s.red.ready);
  assert.equal((await ack(former).emitWithAck('pictures:spymaster', { roundId: 1, claim: true })).ok, true);
  await claimed;
  const switched = until(display, 'pictures:setup', s => s.blue.players.some(p => p.nickname === winner.nickname));
  const own = signal(former, 'pictures:assignment');
  assert.equal((await ack(former).emitWithAck('pictures:team', { roundId: 1, team: 'blue' })).ok, true);
  assert.deepEqual(await own, { id: winner.id, team: 'blue', role: 'operative' });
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
  const start = socket => ack(socket).emitWithAck('pictures:start', 1);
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
  await assert.rejects(raceHost.timeout(100).emitWithAck('pictures:start', 1), /timed out/);

  const redSpy = await open(room);
  const redOp = await open(room);
  const blueSpy = await open(room);
  const blueOp = await open(room);
  const spyToken = await join(redSpy, 'Scout', 'red');
  await join(redOp, 'Ruby', 'red');
  const opToken = await join(blueOp, 'Ocean', 'blue');
  await join(blueSpy, 'Sky', 'blue');
  assert.equal((await ack(redSpy).emitWithAck('pictures:spymaster', { roundId: 1, claim: true })).ok, true);
  const ready = until(host, 'pictures:setup', s => s.red.ready && s.blue.ready);
  assert.equal((await ack(blueSpy).emitWithAck('pictures:spymaster', { roundId: 1, claim: true })).ok, true);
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
  assert.match((await ack(redOp).emitWithAck('pictures:team', { roundId: 1, team: 'blue' })).message, /locked/);
  assert.match((await ack(redSpy).emitWithAck('pictures:spymaster', { roundId: 1, claim: false })).message, /locked/);

  const offline = until(observer, 'pictures:setup', s => s.red.players.some(p => p.nickname === 'Scout' && !p.connected));
  redSpy.disconnect();
  const dropped = await offline;
  assert.equal(dropped.phase, 'playing');
  assert.deepEqual(dropped.red.players.find(p => p.nickname === 'Scout'), { nickname: 'Scout', role: 'spymaster', connected: false });
  assert.match((await ack(redOp).emitWithAck('pictures:spymaster', { roundId: 1, claim: true })).message, /locked/);

  const returning = await open(room);
  const assignment = signal(returning, 'pictures:assignment');
  const online = until(observer, 'pictures:setup', s => s.red.players.some(p => p.nickname === 'Scout' && p.connected));
  assert.equal((await ack(returning).emitWithAck('player:resume', { token: spyToken })).ok, true);
  const { id, ...locked } = await assignment;
  assert.match(id, /^[a-f0-9-]{36}$/);
  assert.deepEqual(locked, { team: 'red', role: 'spymaster' });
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
  const start = socket => ack(socket).emitWithAck('pictures:start', 1);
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
    const result = await ack(socket).emitWithAck('pictures:team', { roundId: 1, team: 'blue' });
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
  assert.deepEqual(await ack(otherPhone).emitWithAck('pictures:spymaster', { roundId: 1, claim: true }), { ok: true });
  assert.equal((await start(host)).ok, false);
  assert.deepEqual(await ack(redSpy).emitWithAck('pictures:spymaster', { roundId: 1, claim: true }), { ok: true });
  assert.deepEqual(await ack(blueSpy).emitWithAck('pictures:spymaster', { roundId: 1, claim: true }), { ok: true });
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
  const waiting = until(tv,'pictures:play',s=>s.waitingFor?.length > 0);
  redSpy.disconnect();
  blueSpy.disconnect();
  redOp.disconnect();
  assert.deepEqual((await waiting).waitingFor,[key.startingTeam === 'red' ? 'Scout' : 'Sky']);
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
  await ack(otherPhone).emitWithAck('pictures:team', { roundId: 1, team: 'red' });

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
          assert.deepEqual(Object.keys(payload).sort(), ['blue', 'phase', 'pictureCount', 'red', 'roundId']);
          for (const team of [payload.blue, payload.red]) {
            assert.deepEqual(Object.keys(team).sort(), ['players', 'ready']);
            for (const player of team.players) {
              assert.deepEqual(Object.keys(player).sort(), ['connected', 'nickname', 'role']);
              assert.ok(['operative', 'spymaster'].includes(player.role));
            }
          }
          break;
        case 'pictures:play':
          assert.deepEqual(Object.keys(payload).sort(),
            ['activeTeam', 'canEndTurn', 'clue', 'countdown', 'guessesLeft', 'pictures', 'remainingAgents', 'result', 'revealed', 'roundId', 'stage', 'step', 'turn', 'votes', ...(payload.waitingFor ? ['waitingFor'] : [])]);
          if (payload.waitingFor) assert.deepEqual(payload.waitingFor, [key.startingTeam === 'red' ? 'Scout' : 'Sky']);
          assert.deepEqual(payload.revealed, []);
          assert.equal(payload.pictures, null);
          assert.equal(payload.clue, null);
          break;
        case 'pictures:assignment':
          assert.deepEqual(Object.keys(payload).sort(), ['id', 'role', 'team']);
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

test('Codenames sockets synchronize reveals and voluntary end-turn, cancelling on membership changes', async t => {
  const { client, createRoom, io } = await fixture(t, '');
  const api = '/api/codenames-rooms';
  const room = await createRoom(api);
  const remote = await createRoom(api);
  const open = (target, hostToken) => client({ auth: { game: 'codenames-pictures', roomId: target.id, hostToken } });
  const ack = socket => socket.timeout(1000);
  const host = await open(room, room.hostToken);
  const display = await open(room);
  const remoteDisplay = await open(remote, remote.hostToken);
  let current;
  let remoteEvents = 0;
  let publicKeys = 0;
  display.on('pictures:play', state => { current = state; });
  remoteDisplay.on('pictures:play', () => remoteEvents++);
  for (const socket of [host, display, remoteDisplay]) socket.on('pictures:key', () => publicKeys++);
  await Promise.all([host, display, remoteDisplay].map(watch));

  async function join(team, nickname) {
    const socket = await open(room);
    const assigned = signal(socket, 'pictures:assignment');
    const { token } = await ack(socket).emitWithAck('player:join', { team, nickname });
    const { id } = await assigned;
    return { socket, id, token };
  }
  const players = {};
  for (const team of ['red', 'blue']) {
    const spy = await join(team, team + ' spy');
    assert.equal((await ack(spy.socket).emitWithAck('pictures:spymaster', { roundId: 1, claim: true })).ok, true);
    players[team] = { spy, voters: [await join(team, team + ' one'), await join(team, team + ' two')] };
    for (const { socket } of players[team].voters) {
      socket.on('pictures:key', () => publicKeys++);
      await watch(socket);
    }
  }
  const firstView = signal(display, 'pictures:play');
  const keyEvent = signal(players.red.spy.socket, 'pictures:key');
  assert.deepEqual(await ack(host).emitWithAck('pictures:start', 1), { ok: true });
  const initial = await firstView;
  const key = await keyEvent;
  assert.equal(initial.activeTeam, key.startingTeam);
  assert.equal(initial.stage, 'clue');
  const active = players[initial.activeTeam];
  const inactive = players[initial.activeTeam === 'red' ? 'blue' : 'red'];
  const [a, b] = active.voters;
  const firstCard = 1 + key.cells.indexOf(initial.activeTeam);
  const secondCard = 1 + key.cells.indexOf(initial.activeTeam, firstCard);
  const clue = { roundId: initial.roundId, turn: initial.turn, word: 'Ocean', count: 2 };
  const submit = socket => ack(socket).emitWithAck('pictures:clue', clue);
  const action = (player, choice) => ({
    choice, roundId: current.roundId, step: current.step, revision: current.votes.find(v => v.id === player.id)?.revision ?? 0,
  });
  const select = (player, card) => ack(player.socket).emitWithAck('pictures:select', action(player, card));
  const change = async (send, predicate) => {
    const next = until(display, 'pictures:play', predicate, 5000);
    assert.deepEqual(await send(), { ok: true });
    return next;
  };

  assert.equal((await select(a, firstCard)).ok, false);
  for (const socket of [host, display, inactive.spy.socket, a.socket, remoteDisplay]) {
    assert.equal((await submit(socket)).ok, false);
  }
  await change(() => submit(active.spy.socket), state => state.stage === 'guess');
  assert.equal((await submit(active.spy.socket)).ok, false);
  assert.equal((await select(active.spy, firstCard)).ok, false);
  assert.equal((await select(inactive.voters[0], firstCard)).ok, false);
  assert.equal((await select(a, 21)).ok, false);
  assert.match((await select(a, 'end-turn')).message, /at least one guess/);
  await change(() => select(a, firstCard), s => s.votes.some(v => v.id === a.id && v.choice === firstCard));
  await change(() => select(b, secondCard), s => s.votes.every(v => v.choice !== null));
  assert.equal(current.countdown, null);
  await change(() => select(b, firstCard), s => s.countdown?.choice === firstCard);
  assert.equal(current.countdown.seconds, 3);

  // The same identity on a second socket does not add a vote or cancel unanimity.
  const duplicate = await open(room);
  const duplicateSnapshot = signal(duplicate, 'pictures:play');
  duplicate.emit('lobby:watch');
  assert.equal((await duplicateSnapshot).votes.length, 2);
  assert.equal((await ack(duplicate).emitWithAck('player:resume', { token: a.token })).ok, true);
  duplicate.disconnect();
  const stale = action(a, firstCard);
  await change(() => select(a, firstCard), s => !s.countdown && s.votes.some(v => v.id === a.id && v.choice === null));
  assert.equal((await ack(a.socket).emitWithAck('pictures:select', stale)).ok, false);
  await change(() => select(a, firstCard), s => Boolean(s.countdown));

  const dropped = until(display, 'pictures:play', s => s.votes.length === 1);
  b.socket.disconnect();
  assert.ok((await dropped).votes.every(v => v.choice === null));
  assert.equal(current.countdown, null);
  await change(() => select(a, firstCard), s => Boolean(s.countdown));
  b.socket = await open(room);
  const restored = await change(() => ack(b.socket).emitWithAck('player:resume', { token: b.token }).then(r => ({ ok: r.ok })),
    s => s.votes.length === 2);
  assert.ok(restored.votes.every(v => v.choice === null));
  assert.equal(restored.countdown, null);
  assert.equal(restored.revealed.length, 0);
  const watched = signal(b.socket, 'pictures:play');
  b.socket.emit('lobby:watch');
  assert.deepEqual(await watched, restored);

  const observed = [];
  const observer = state => { if (state.countdown) observed.push(state.countdown.seconds); };
  display.on('pictures:play', observer);
  await change(() => select(a, firstCard), s => s.votes.some(v => v.choice === firstCard));
  const reveal = until(display, 'pictures:play', s => s.revealed.length > 0, 5500);
  const agreedAt = performance.now();
  await change(() => select(b, firstCard), s => Boolean(s.countdown));
  assert.deepEqual((await reveal).revealed, [{ card: firstCard, role: initial.activeTeam }]);
  assert.ok(performance.now() - agreedAt >= 2900);
  assert.ok(observed.length >= 1 && observed.every((value, i) => value >= 1 && value <= 3
    && (i === 0 || value <= observed[i - 1])));
  display.off('pictures:play', observer);
  assert.equal(current.guessesLeft, 2);
  assert.equal(current.activeTeam, initial.activeTeam);
  assert.equal(current.countdown, null);
  assert.equal((await select(a, firstCard)).ok, false);
  assert.equal(publicKeys, 0);
  assert.equal(remoteEvents, 0);

  assert.equal(current.canEndTurn, true);
  assert.deepEqual(current.remainingAgents, { red: 7, blue: 7 });
  const endChoice = 'end-turn';
  for (const unauthorized of [{ socket: host }, { socket: display }, active.spy, inactive.spy, inactive.voters[0]]) {
    assert.equal((await select(unauthorized, endChoice)).ok, false);
  }
  await change(() => select(a, endChoice), s => s.votes.some(v => v.choice === endChoice));
  await change(() => select(b, secondCard), s => s.votes.every(v => v.choice !== null));
  assert.equal(current.countdown, null);
  await change(() => select(b, endChoice), s => s.countdown?.choice === endChoice);
  const droppedEnd = until(display, 'pictures:play', s => s.votes.length === 1);
  b.socket.disconnect();
  assert.equal((await droppedEnd).countdown, null);
  assert.equal(current.turn, initial.turn);
  await change(() => select(a, endChoice), s => s.countdown?.choice === endChoice);
  b.socket = await open(room);
  const rejoined = await change(() => ack(b.socket).emitWithAck('player:resume', { token: b.token }).then(r => ({ ok: r.ok })),
    s => s.votes.length === 2);
  assert.equal(rejoined.countdown, null);
  assert.ok(rejoined.votes.every(v => v.choice === null));
  assert.equal(rejoined.canEndTurn, true);

  const switched = until(display, 'pictures:play', s => s.turn === initial.turn + 1, 5500);
  await change(() => select(a, endChoice), s => s.votes.some(v => v.choice === endChoice));
  await change(() => select(b, endChoice), s => s.countdown?.choice === endChoice);
  const staleEnd = action(a, endChoice);
  const next = await switched;
  assert.equal(next.stage, 'clue');
  assert.notEqual(next.activeTeam, initial.activeTeam);
  assert.deepEqual(next.revealed, [{ card: firstCard, role: initial.activeTeam }]);
  assert.equal(next.revealed.length, 1);
  assert.deepEqual(next.remainingAgents, { red: 7, blue: 7 });
  assert.equal(next.countdown, null);
  assert.equal(next.canEndTurn, false);
  assert.equal((await ack(a.socket).emitWithAck('pictures:select', staleEnd)).ok, false);

  const nextSpy = inactive.spy.socket;
  await change(() => ack(nextSpy).emitWithAck('pictures:clue', { ...clue, turn: next.turn }), s => s.stage === 'guess');
  for (const player of inactive.voters) {
    await change(() => select(player, secondCard), s => s.votes.some(v => v.id === player.id && v.choice === secondCard));
  }
  assert.ok(current.countdown);
  const end = signal(display, 'room:closed');
  const broadcastsAfterClose = [];
  const adapter = io.sockets.adapter;
  const broadcast = adapter.broadcast.bind(adapter);
  adapter.broadcast = (packet, opts) => {
    if (packet.data?.[0] === 'pictures:play' && opts.rooms.has(`watch:${room.id}`)) broadcastsAfterClose.push(packet);
    return broadcast(packet, opts);
  };
  assert.deepEqual(await ack(host).emitWithAck('room:end'), { ok: true });
  await end;
  await new Promise(resolve => setTimeout(resolve, 3200));
  assert.deepEqual(broadcastsAfterClose, []);
  assert.ok(remoteDisplay.connected);
});

test('Codenames shares a fixed local picture board across roles and resamples on replay', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'partyhub-picture-deck-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  // Tiny lossless color swatches are test data, not game artwork.
  const swatches = [
    'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQloJ0qf+BiOh/AAA=',
    'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQmJ7Uqf+BiOh/AAA=',
    'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQmro0qv+BiOh/AAA=',
    'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQnNaUqv+BiOh/AAA=',
    'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQnvL0qv+BiOh/AAA=',
    'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQoA5Vq/+BiOh/AAA=',
    'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQoiq1q/+BiOh/AAA=',
    'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQpEYVrP+BiOh/AAA=',
    'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQpmJ1rP+BiOh/AAA=',
    'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQqH7VrP+BiOh/AAA=',
    'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQqpo1rf+BiOh/AAA=',
    'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQrLaVrf+BiOh/AAA=',
    'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQrtL1rf+BiOh/AAA=',
    'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQsO5Vrv+BiOh/AAA=',
    'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQsgq2rv+BiOh/AAA=',
    'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQtCYWr/+BiOh/AAA=',
    'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQtkJ2r/+BiOh/AAA=',
    'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQuF7Wr/+BiOh/AAA=',
    'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQuno2sP+BiOh/AAA=',
    'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQvJaWsP+BiOh/AAA=',
    'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQvrL2sP+BiOh/AAA=',
    'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQwM5Wsf+BiOh/AAA=',
    'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQwuq2sf+BiOh/AAA=',
    'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQxAYXsv+BiOh/AAA=',
  ];
  const entries = swatches.map((encoded, i) => ({
    file: `swatch-${i}.webp`, encoded, type: 'image/webp',
  }));
  entries.push(
    { file: 'sample.PNG', encoded: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNIs/QHAAH3AO8Jom4VAAAAAElFTkSuQmCC', type: 'image/png' },
    { file: 'sample.JPEG', encoded: '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDiKKKKs9M//9k=', type: 'image/jpeg' },
  );
  for (const entry of entries) {
    entry.bytes = Buffer.from(entry.encoded, 'base64');
    entry.sha256 = createHash('sha256').update(entry.bytes).digest('hex');
    entry.id = 'p-' + entry.sha256;
  }
  const save = ({ file, bytes }) => writeFile(join(directory, file), bytes);
  await Promise.all(entries.slice(0, 19).map(save));
  await writeFile(join(directory, 'duplicate.webp'), entries[0].bytes);
  await writeFile(join(directory, 'invalid.png'), 'Not a picture');
  await writeFile(join(directory, 'ignore.txt'), entries[20].bytes);
  const undersized = loadPicturesDeck(directory);
  assert.equal(undersized.count, 19);
  assert.equal(undersized.draw(), null);
  await Promise.all(entries.slice(19).map(save));
  const { url, client, createRoom } = await fixture(t, '', undefined, undefined, directory);
  const { id, hostToken } = await createRoom('/api/codenames-rooms');
  const open = host => client({ auth: { game: 'codenames-pictures', roomId: id, hostToken: host } });
  const ack = socket => socket.timeout(1000);
  const watchSetup = socket => {
    const next = signal(socket, 'pictures:setup');
    socket.emit('lobby:watch');
    return next;
  };
  const host = await open(hostToken);
  const secondHost = await open(hostToken);
  const tv = await open();
  const watchedKeys = new Map();
  function track(socket) {
    const keys = [];
    watchedKeys.set(socket, keys);
    socket.on('pictures:key', key => keys.push(key));
  }
  for (const socket of [host, secondHost, tv]) track(socket);
  const [{ roundId: firstId, pictureCount }] = await Promise.all([host, secondHost, tv].map(watchSetup));
  assert.equal(pictureCount, entries.length);
  assert.equal((await fetch(url + '/local-assets/codenames-pictures/cards/sample.JPEG')).status, 404);
  assert.equal((await fetch(url + '/codenames-pictures/art/p-' + '0'.repeat(64))).status, 404);
  for (const { id, type, bytes } of entries) {
    const response = await fetch(url + '/codenames-pictures/art/' + id);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), type);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
  }
  const start = roundId => ack(host).emitWithAck('pictures:start', roundId);
  const toLobby = (socket, roundId) => ack(socket).emitWithAck('pictures:lobby', roundId);
  const spymaster = (socket, claim, roundId) => ack(socket).emitWithAck('pictures:spymaster', { claim, roundId });
  const teamChange = (socket, team, roundId) => ack(socket).emitWithAck('pictures:team', { team, roundId });

  async function joinPlayer(nickname, team) {
    const socket = await open();
    track(socket);
    await watchSetup(socket);
    const assigned = signal(socket, 'pictures:assignment');
    const reply = await ack(socket).emitWithAck('player:join', { team, nickname });
    assert.equal(reply.ok, true);
    return { socket, nickname, token: reply.token, id: (await assigned).id };
  }
  const redSpy = await joinPlayer('Ruby', 'red');
  const redOp = await joinPlayer('Rose', 'red');
  const blueSpy = await joinPlayer('Sky', 'blue');
  const blueOp = await joinPlayer('Lake', 'blue');
  assert.equal((await spymaster(redSpy.socket, true, firstId)).ok, true);
  assert.equal((await spymaster(blueSpy.socket, true, firstId)).ok, true);
  assert.equal((await toLobby(host, firstId)).ok, false);

  async function begin(roundId, spies) {
    const initial = until(tv, 'pictures:play', s => s.roundId === roundId && s.stage === 'clue');
    const keys = spies.map(player => signal(player.socket, 'pictures:key'));
    const phoneViews = [...spies.map(player => player.socket), blueOp.socket]
      .map(socket => until(socket, 'pictures:play', s => s.roundId === roundId && s.stage === 'clue'));
    assert.equal((await start(roundId)).ok, true);
    const [key, other] = await Promise.all(keys);
    assert.deepEqual(other, key);
    const state = await initial;
    assert.equal(state.activeTeam, key.startingTeam);
    assert.equal(state.pictures.length, 20);
    assert.equal(new Set(state.pictures).size, 20);
    for (const phone of await Promise.all(phoneViews)) assert.deepEqual(phone, state);
    assert.deepEqual(Object.keys(key).sort(), ['cells', 'startingTeam']);
    assert.ok(state.pictures.every(id => entries.some(entry => entry.id === id)));
    assert.equal(state.turn, 1);
    assert.equal(state.clue, null);
    assert.equal(state.result, null);
    assert.equal(state.countdown, null);
    assert.equal(state.guessesLeft, 0);
    assert.equal(state.canEndTurn, false);
    assert.deepEqual(state.revealed, []);
    assert.deepEqual(state.remainingAgents, {
      red: key.startingTeam === 'red' ? 8 : 7,
      blue: key.startingTeam === 'blue' ? 8 : 7,
    });
    assert.ok(state.votes.every(vote => vote.choice === null));
    return { key, state };
  }

  async function finish({ key, state }, spy, operative, staleId) {
    const { roundId, turn, activeTeam } = state;
    assert.equal((await toLobby(host, roundId)).ok, false);
    const clue = { roundId, turn, word: 'Cloud', count: 1 };
    if (staleId) assert.equal((await ack(spy.socket).emitWithAck('pictures:clue', { ...clue, roundId: staleId })).ok, false);
    const guessing = until(tv, 'pictures:play', s => s.stage === 'guess');
    assert.equal((await ack(spy.socket).emitWithAck('pictures:clue', clue)).ok, true);
    const { step, votes } = await guessing;
    assert.deepEqual(votes.map(v => v.id), [operative.id]);
    const choice = key.cells.indexOf('assassin') + 1;
    const vote = { roundId, step, revision: votes[0].revision, choice };
    if (staleId) assert.equal((await ack(operative.socket).emitWithAck('pictures:select', { ...vote, roundId: staleId })).ok, false);
    const finished = until(tv, 'pictures:play', s => s.stage === 'finished', 5000);
    assert.equal((await ack(operative.socket).emitWithAck('pictures:select', vote)).ok, true);
    const final = await finished;
    assert.deepEqual(final.result, { winner: activeTeam === 'red' ? 'blue' : 'red', reason: 'assassin' });
    assert.deepEqual(final.revealed, [{ card: choice, role: 'assassin' }]);
    assert.deepEqual(final.pictures, state.pictures);
    assert.deepEqual(final.remainingAgents, state.remainingAgents);
    assert.equal(final.countdown, null);
    assert.equal((await ack(operative.socket).emitWithAck('pictures:select', vote)).ok, false);
    return final;
  }

  const first = await begin(firstId, [redSpy, blueSpy]);
  const firstRed = first.key.startingTeam === 'red';
  const final = await finish(first, firstRed ? redSpy : blueSpy, firstRed ? redOp : blueOp);
  assert.equal((await toLobby(tv, firstId)).ok, false);
  assert.equal((await toLobby(redOp.socket, firstId)).ok, false);
  const late = await open();
  track(late);
  const lateFinal = signal(late, 'pictures:play');
  await watchSetup(late);
  assert.deepEqual(await lateFinal, final);

  const dropped = until(tv, 'pictures:setup', s => !s.red.ready);
  redSpy.socket.disconnect();
  await dropped;
  const setupViews = [tv, late, blueOp.socket].map(s => until(s, 'pictures:setup', value => value.phase === 'setup'));
  const resets = await Promise.all([toLobby(host, firstId), toLobby(secondHost, firstId)]);
  assert.equal(resets.filter(r => r.ok).length, 1);
  const [reset, ...copies] = await Promise.all(setupViews);
  copies.forEach(copy => assert.deepEqual(copy, reset));
  const secondId = reset.roundId;
  assert.equal(secondId, firstId + 1);
  assert.deepEqual(reset.red.players, [
    { nickname: 'Ruby', role: 'spymaster', connected: false },
    { nickname: 'Rose', role: 'operative', connected: true },
  ]);
  assert.equal(reset.blue.ready, true);
  assert.equal((await toLobby(host, secondId)).ok, false);
  assert.match((await start(secondId)).message, /Both teams/);
  assert.equal((await start(firstId)).ok, false);
  assert.equal((await spymaster(redOp.socket, true, firstId)).ok, false);
  assert.equal((await teamChange(blueOp.socket, 'red', firstId)).ok, false);
  assert.equal((await spymaster(redOp.socket, true, secondId)).ok, true);
  assert.equal((await teamChange(blueOp.socket, 'red', secondId)).ok, true);
  assert.equal((await teamChange(blueOp.socket, 'blue', secondId)).ok, true);

  const lateSetup = await open();
  track(lateSetup);
  let oldPlay = 0;
  lateSetup.on('pictures:play', () => oldPlay++);
  assert.equal((await watchSetup(lateSetup)).roundId, secondId);
  assert.equal((await toLobby(lateSetup, firstId)).ok, false);
  assert.equal(oldPlay, 0);

  const previousSpySocket = redSpy.socket;
  redSpy.socket = await open();
  track(redSpy.socket);
  await watchSetup(redSpy.socket);
  const assigned = signal(redSpy.socket, 'pictures:assignment');
  assert.deepEqual(await ack(redSpy.socket).emitWithAck('player:resume', { token: redSpy.token }),
    { ok: true, nickname: redSpy.nickname, token: redSpy.token });
  assert.deepEqual(await assigned, { id: redSpy.id, team: 'red', role: 'operative' });

  const second = await begin(secondId, [redOp, blueSpy]);
  assert.equal((await toLobby(host, firstId)).ok, false);
  assert.ok(redOp.socket.connected && blueOp.socket.connected && blueSpy.socket.connected);
  const redResume = await open();
  track(redResume);
  const currentRound = signal(redResume, 'pictures:play');
  await watchSetup(redResume);
  assert.deepEqual(await currentRound, second.state);
  const currentKey = signal(redResume, 'pictures:key');
  assert.equal((await ack(redResume).emitWithAck('player:resume', { token: redOp.token })).ok, true);
  assert.deepEqual(await currentKey, second.key);
  redResume.disconnect();

  const secondRed = second.key.startingTeam === 'red';
  await finish(second, secondRed ? redOp : blueSpy, secondRed ? redSpy : blueOp, firstId);
  // A delayed replay from game one cannot reset a later, already-finished game.
  assert.equal((await toLobby(host, firstId)).ok, false);
  assert.equal((await toLobby(host, secondId)).ok, true);
  for (const socket of [host, secondHost, tv, late, lateSetup, redSpy.socket, blueOp.socket]) {
    assert.deepEqual(watchedKeys.get(socket), []);
  }
  assert.deepEqual(watchedKeys.get(previousSpySocket), [first.key]);
  assert.deepEqual(watchedKeys.get(redOp.socket), [second.key]);
  assert.deepEqual(watchedKeys.get(blueSpy.socket), [first.key, second.key]);
});

test('the Codenames host can randomize distinct connected players in setup without locking assignments', async t => {
  const { client, createRoom } = await fixture(t, '');
  const api = '/api/codenames-rooms';
  const room = await createRoom(api);
  const remote = await createRoom(api);
  const open = (target, hostToken) => client({ auth: { game: 'codenames-pictures', roomId: target.id, hostToken } });
  const ack = socket => socket.timeout(1000);
  const host = await open(room, room.hostToken);
  const tv = await open(room, remote.hostToken);
  const otherHost = await open(remote, remote.hostToken);
  const watchSetup = socket => {
    const next = signal(socket, 'pictures:setup');
    socket.emit('lobby:watch');
    return next;
  };
  const randomize = (socket, roundId = 1) => ack(socket).emitWithAck('pictures:randomize', roundId);
  assert.match((await randomize(host)).message, /Only the host display/); // must be watching
  const [{ roundId }] = await Promise.all([host, tv, otherHost].map(watchSetup));
  let remoteUpdates = 0;
  otherHost.on('pictures:setup', () => remoteUpdates++);
  let playEvents = 0;
  let publicKeys = 0;
  tv.on('pictures:play', () => playEvents++);
  for (const socket of [host, tv, otherHost]) socket.on('pictures:key', () => publicKeys++);
  const claim = (socket, claim) => ack(socket).emitWithAck('pictures:spymaster', { roundId, claim });
  async function join(nickname) {
    const socket = await open(room);
    await watchSetup(socket);
    const assigned = signal(socket, 'pictures:assignment');
    const onHost = until(host, 'pictures:setup', state => state.red.players.some(p => p.nickname === nickname && p.connected));
    const result = await ack(socket).emitWithAck('player:join', { team: 'red', nickname });
    assert.equal(result.ok, true);
    await onHost;
    return { socket, nickname, token: result.token, id: (await assigned).id };
  }

  const away = await join('Away');
  assert.equal((await claim(away.socket, true)).ok, true);
  const offline = until(tv, 'pictures:setup', s => s.red.players.some(p => p.nickname === away.nickname && !p.connected));
  away.socket.disconnect();
  await offline;

  const players = [await join('One'), await join('Two'), await join('Three')];
  const duplicate = await open(room);
  assert.equal((await ack(duplicate).emitWithAck('player:resume', { token: players[0].token })).ok, true);
  assert.match((await randomize(host)).message, /at least four/);
  assert.match((await randomize(tv)).message, /Only the host display/);
  assert.match((await randomize(players[0].socket)).message, /Only the host display/);
  assert.equal((await randomize(otherHost)).ok, false); // its own room remains empty
  assert.equal((await randomize(host, roundId + 1)).ok, false);

  async function draw(expectedSizes) {
    // Drain roster updates from earlier joins/moves on the independent observer.
    assert.equal((await randomize(tv)).ok, false);
    const snapshots = [];
    const collect = setup => snapshots.push(setup);
    host.on('pictures:setup', collect);
    const publicView = signal(tv, 'pictures:setup');
    const privateViews = players.map(player => signal(player.socket, 'pictures:assignment'));
    const duplicateView = signal(duplicate, 'pictures:assignment');
    assert.equal((await randomize(host, roundId)).ok, true);
    const setup = await publicView;
    host.off('pictures:setup', collect);
    assert.deepEqual(snapshots, [setup]);
    assert.equal(setup.phase, 'setup');
    assert.equal(setup.roundId, roundId);
    const teams = [setup.red, setup.blue];
    assert.deepEqual(teams.map(t => t.players.length).sort(), expectedSizes);
    for (const team of teams) {
      assert.equal(team.ready, true);
      assert.equal(team.players.filter(p => p.role === 'spymaster').length, 1);
      assert.ok(team.players.every(p => p.connected));
    }
    assert.deepEqual(teams.flatMap(t => t.players.map(p => p.nickname)).sort(), players.map(p => p.nickname).sort());
    const assignments = await Promise.all(privateViews);
    assert.deepEqual(await duplicateView, assignments[0]);
    players.forEach((player, index) => {
      const me = assignments[index];
      assert.equal(me.id, player.id);
      assert.deepEqual(setup[me.team].players.find(p => p.nickname === player.nickname),
        { nickname: player.nickname, connected: true, role: me.role });
    });
    return assignments;
  }
  players.push(await join('Four'));
  await draw([2, 2]);
  players.push(await join('Five'));
  await draw([2, 3]);
  await draw([2, 3]); // a repeat may legitimately yield the same result
  assert.equal(playEvents, 0);
  assert.equal(publicKeys, 0);
  assert.equal(remoteUpdates, 0);

  const returning = await open(room);
  await watchSetup(returning);
  const returned = signal(returning, 'pictures:assignment');
  assert.deepEqual(await ack(returning).emitWithAck('player:resume', { token: away.token }),
    { ok: true, token: away.token, nickname: away.nickname });
  assert.deepEqual(await returned, { id: away.id, team: 'red', role: 'operative' });
  const moved = until(host, 'pictures:setup', state => state.blue.players.some(p => p.nickname === away.nickname));
  assert.equal((await ack(returning).emitWithAck('pictures:team', { roundId, team: 'blue' })).ok, true);
  await moved;

  players.push({ ...away, socket: returning });
  const current = await draw([3, 3]);
  const redSpy = current.findIndex(p => p.team === 'red' && p.role === 'spymaster');
  const redOp = current.findIndex(p => p.team === 'red' && p.role === 'operative');
  assert.ok(redSpy >= 0 && redOp >= 0);
  assert.equal((await claim(players[redSpy].socket, false)).ok, true);
  assert.equal((await claim(players[redOp].socket, true)).ok, true);
  const blueSpy = current.findIndex(p => p.team === 'blue' && p.role === 'spymaster');
  const keyEvents = players.map(player => {
    const keys = [];
    player.socket.on('pictures:key', key => keys.push(key));
    return keys;
  });
  const redKey = signal(players[redOp].socket, 'pictures:key');
  const blueKey = signal(players[blueSpy].socket, 'pictures:key');
  const active = until(tv, 'pictures:setup', setup => setup.phase === 'playing');
  assert.equal((await ack(host).emitWithAck('pictures:start', roundId)).ok, true);
  await active;
  assert.deepEqual(await redKey, await blueKey);
  assert.match((await randomize(host)).message, /locked/);
  for (const player of players) {
    // Drain prior events on each connection; this request is rejected during play.
    await claim(player.socket, false);
  }
  keyEvents.forEach((keys, index) => assert.equal(keys.length, index === redOp || index === blueSpy ? 1 : 0));
  assert.equal(publicKeys, 0);
  assert.equal((await randomize(otherHost)).ok, false);
  assert.equal(remoteUpdates, 0);
});
