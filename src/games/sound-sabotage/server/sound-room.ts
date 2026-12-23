import type { Server, Socket } from 'socket.io';
import type { ClientEvents, ServerEvents } from '../../../shared/lobby.js';
import type { LobbyGame, LobbyPlayer, SocketData } from '../../../server/lobby.js';
import type { SoundPrivate, SoundPhase, SoundResult, SoundState, SoundReply, RoundRequest } from '../shared/sabotage.js';
import type { SoundContent, SoundScenario } from './sound-content.js';

type IO = Server<ClientEvents, ServerEvents, never, SocketData>;
type MemberSocket = Socket<ClientEvents, ServerEvents, never, SocketData>;
type Match = { players: LobbyPlayer[]; completed: number; group: number; sabotage: number;
  guessed: Set<string>; sabotageCounts: Map<string, number>; used: Set<string> };
type Round = { key: number; number: number; guesser: LobbyPlayer; saboteur: LobbyPlayer;
  target: SoundScenario; decoy: SoundScenario; options: string[]; answers: SoundScenario[];
  picks: Map<string, string>; sequence: [string, string][]; deadline: number | null; result: SoundResult | null };
export interface SoundTestOptions { choosingMs?: number; guessingMs?: number; random?: () => number }

export function attachSoundRoom(io: IO, watchers: string, roster: () => LobbyPlayer[],
  content: SoundContent, { choosingMs = 30_000, guessingMs = 30_000, random = Math.random }: SoundTestOptions = {}): LobbyGame {
  let phase: SoundPhase = 'lobby';
  let match: Match | null = null, round: Round | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let audioTimer: ReturnType<typeof setTimeout> | undefined;
  let audioOwner: string | null = null;
  let serial = 0, disposed = false;
  const online = (member: LobbyPlayer) => member.sockets.size > 0;
  function shuffled<T>(values: readonly T[]): T[] {
    const list = [...values];
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }
  function stopTimer() { clearTimeout(timer); timer = undefined; }
  function stopAudio() { clearTimeout(audioTimer); audioTimer = undefined; audioOwner = null; }
  function snapshot(): SoundState {
    return {
      phase, serverNow: Date.now(), available: content.available,
      roster: (match?.players ?? roster()).map(p => ({
        id: p.id, nickname: p.nickname, online: online(p), submitted: round?.picks.has(p.id) ?? false,
      })),
      match: match && { rounds: match.players.length, completed: match.completed, group: match.group, sabotage: match.sabotage },
      round: round && { key: round.key, number: round.number, guesser: round.guesser.nickname,
        deadline: round.deadline, clipCount: round.sequence.length, playing: audioOwner !== null, result: round.result },
    };
  }
  function privateView(player: LobbyPlayer): SoundPrivate | null {
    if (!match || !round || !match.players.includes(player) || !['choosing', 'listening', 'guessing'].includes(phase)) return null;
    const r = round;
    if (r.guesser === player) return { key: r.key, role: 'guesser',
      ...(phase === 'guessing' ? { answers: r.answers.map(({ id, name }) => ({ id, name })) } : {}) };
    const role = r.saboteur === player ? 'saboteur' : 'designer';
    return { key: r.key, role, target: r.target.name,
      ...(role === 'saboteur' ? { decoy: r.decoy.name } : {}),
      ...(phase === 'choosing' ? { sounds: r.options.map(id => ({ id, label: content.sounds[id].label })) } : {}),
      selected: r.picks.get(player.id) };
  }
  function publish() {
    if (disposed) return;
    io.to(watchers).emit('sabotage:state', snapshot());
    for (const member of roster()) for (const id of member.sockets) io.to(id).emit('sabotage:private', privateView(member));
  }
  function arm(ms: number) {
    stopTimer();
    if (!round) return;
    round.deadline = Date.now() + ms;
    timer = setTimeout(expire, ms);
    timer.unref();
  }
  function expire() {
    if (!round || round.deadline === null) return;
    const remaining = round.deadline - Date.now();
    if (remaining > 0) { timer = setTimeout(expire, remaining); timer.unref(); return; }
    if (phase === 'choosing') beginListening();
    else if (phase === 'guessing') finish('timeout', null);
  }
  function checkDeadline() {
    if (round?.deadline !== null && round?.deadline !== undefined && Date.now() >= round.deadline) expire();
  }
  function beginRound() {
    stopTimer(); stopAudio(); round = null;
    if (!match) return;
    if (match.completed >= match.players.length) { phase = 'finished'; publish(); return; }
    const connected = match.players.filter(online);
    if (connected.length < 4) { phase = 'waiting'; publish(); return; }
    const guesser = connected.find(p => !match!.guessed.has(p.id)) ?? connected[match.completed % connected.length];
    const start = match.players.indexOf(guesser);
    const candidates = [...match.players.slice(start + 1), ...match.players.slice(0, start)].filter(online);
    const saboteur = candidates.reduce((a, b) => (match!.sabotageCounts.get(b.id) ?? 0) < (match!.sabotageCounts.get(a.id) ?? 0) ? b : a);
    match.guessed.add(guesser.id);
    match.sabotageCounts.set(saboteur.id, (match.sabotageCounts.get(saboteur.id) ?? 0) + 1);
    const target = shuffled(content.scenarios.filter(s => !match!.used.has(s.id)))[0];
    match.used.add(target.id);
    const decoy = content.scenarios.find(s => s.id === target.relatedScenarioId)!;
    const answers = shuffled([target, decoy, ...shuffled(content.scenarios.filter(s => s !== target && s !== decoy)).slice(0, 2)]);
    round = { key: ++serial, number: match.completed + 1, guesser, saboteur, target, decoy,
      options: shuffled([...new Set([...target.soundIds, ...decoy.soundIds])]), answers,
      picks: new Map(), sequence: [], deadline: null, result: null };
    phase = 'choosing'; arm(choosingMs); publish();
  }
  function beginListening() {
    if (!round || phase !== 'choosing') return;
    stopTimer(); round.deadline = null;
    round.sequence = shuffled([...round.picks]);
    if (!round.sequence.length) { finish('empty', null); return; }
    phase = 'listening'; publish();
  }
  function maybeListen() {
    if (!round || !match || phase !== 'choosing') return;
    const connected = match.players.filter(p => p !== round!.guesser && online(p));
    if (round.picks.size && connected.every(p => round!.picks.has(p.id))) beginListening();
    else publish();
  }
  function finish(outcome: SoundResult['outcome'], answer: SoundScenario | null) {
    if (!match || !round || (phase !== 'guessing' && phase !== 'choosing')) return;
    stopTimer(); stopAudio(); round.deadline = null;
    if (outcome === 'correct') match.group++;
    else if (outcome !== 'empty') match.sabotage++;
    match.completed++;
    const r = round;
    r.result = {
      target: r.target.name, guess: answer?.name ?? null, saboteur: r.saboteur.nickname, outcome,
      clips: r.sequence.map(([playerId, sound]) => ({
        author: match!.players.find(p => p.id === playerId)!.nickname,
        label: content.sounds[sound].label, sabotage: playerId === r.saboteur.id,
      })),
    };
    phase = 'result'; publish();
  }
  const ok = { ok: true as const };
  const error = (message: string): SoundReply & { ok: false } => ({ ok: false, message });
  const denied = () => error('Only the host can do this.');
  const stale = () => error('That action is no longer available.');
  function valid(request: RoundRequest | undefined, expected: SoundPhase) {
    checkDeadline();
    return !disposed && phase === expected && round !== null && request?.key === round.key;
  }
  function reset() { stopTimer(); stopAudio(); round = null; match = null; phase = 'lobby'; publish(); }
  return {
    attach(socket: MemberSocket, player) {
      socket.on('sabotage:start', reply => {
        if (typeof reply !== 'function') return;
        if (!socket.data.host) return reply(denied());
        if (disposed || phase !== 'lobby') return reply(stale());
        const members = roster();
        if (!content.available) return reply(error('The sound collection is incomplete.'));
        if (members.length < 4 || members.length > 8) return reply(error('Sound Sabotage needs 4–8 connected players.'));
        match = { players: shuffled(members), completed: 0, group: 0, sabotage: 0, guessed: new Set(), sabotageCounts: new Map(), used: new Set() };
        beginRound(); reply(ok);
      });
      socket.on('sabotage:lobby', reply => {
        if (typeof reply !== 'function') return;
        if (!socket.data.host) return reply(denied());
        if (disposed || phase === 'lobby') return reply(stale());
        reset(); reply(ok);
      });
      socket.on('sabotage:next', (request, reply) => {
        if (typeof reply !== 'function') return;
        if (!socket.data.host) return reply(denied());
        if (!valid(request, 'result')) return reply(stale());
        beginRound(); reply(ok);
      });
      socket.on('sabotage:select', (request, reply) => {
        if (typeof reply !== 'function') return;
        if (!valid(request, 'choosing')) return reply(stale());
        const member = player();
        if (!member || !match!.players.includes(member) || member === round!.guesser || round!.picks.has(member.id)
          || typeof request.sound !== 'string' || !round!.options.includes(request.sound)) return reply(error('Choose one available sound.'));
        round!.picks.set(member.id, request.sound);
        maybeListen(); reply(ok);
      });
      socket.on('sabotage:play', (request, reply) => {
        if (typeof reply !== 'function') return;
        if (!socket.data.host) return reply(denied());
        if (!valid(request, 'listening') || audioOwner !== null) return reply(stale());
        audioOwner = socket.id;
        audioTimer = setTimeout(() => { stopAudio(); publish(); }, 90_000);
        audioTimer.unref();
        const clips = round!.sequence.map(([, id]) => '/sound-sabotage/sounds/' + content.sounds[id].file);
        publish(); reply({ ok: true, clips });
      });
      socket.on('sabotage:stop', (request, reply) => {
        if (typeof reply !== 'function') return;
        if (!socket.data.host) return reply(denied());
        if (!valid(request, 'listening') || audioOwner === null) return reply(stale());
        stopAudio(); publish(); reply(ok);
      });
      socket.on('sabotage:played', (request, reply) => {
        if (typeof reply !== 'function') return;
        if (!socket.data.host) return reply(denied());
        if (!valid(request, 'listening') || audioOwner !== socket.id) return reply(stale());
        stopAudio(); phase = 'guessing'; arm(guessingMs); publish(); reply(ok);
      });
      socket.on('sabotage:guess', (request, reply) => {
        if (typeof reply !== 'function') return;
        if (!valid(request, 'guessing')) return reply(stale());
        if (player() !== round!.guesser) return reply(error('Only the guesser can answer.'));
        const answer = round!.answers.find(s => s.id === request.answer);
        if (!answer) return reply(error('Choose an available answer.'));
        finish(answer === round!.target ? 'correct' : 'wrong', answer); reply(ok);
      });
      socket.on('disconnect', () => { if (audioOwner === socket.id) { stopAudio(); publish(); } });
    },
    watch(socket) { checkDeadline(); socket.emit('sabotage:state', snapshot()); },
    admit(member) {
      if (match) return member && match.players.includes(member) ? undefined : 'A game is in progress. Join after the host returns to the lobby.';
      return roster().length >= 8 ? 'This room already has eight connected players.' : undefined;
    },
    joined(socket, member) {
      checkDeadline();
      if (phase === 'waiting' && match!.players.filter(online).length >= 4) beginRound();
      else publish();
      socket.emit('sabotage:state', snapshot());
      socket.emit('sabotage:private', privateView(member));
    },
    disconnected(_socket, member) {
      if (disposed || online(member)) return;
      checkDeadline();
      if (phase === 'choosing') maybeListen(); else publish();
    },
    canForgetPlayers: () => match === null,
    forgetPlayer() {},
    dispose() { disposed = true; stopTimer(); stopAudio(); round = null; match = null; },
  };
}
