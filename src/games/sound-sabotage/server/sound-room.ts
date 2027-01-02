import type { Server, Socket } from 'socket.io';
import type { ClientEvents, ServerEvents } from '../../../shared/lobby.js';
import type { LobbyGame, LobbyPlayer, SocketData } from '../../../server/lobby.js';
import { SOUND_DURATIONS, SOUND_TURNS, SOUND_EXCERPT_SECONDS, soundDefaults, soundRoundCounts, type SoundSettings, type SoundPrivate, type SoundPhase, type SoundResult, type SoundState, type SoundReply, type RoundRequest, type ScenarioChoice, type SoundAward } from '../shared/sabotage.js';
import { guessingOptionName, type SoundContent, type SoundScenario } from './sound-content.js';

type IO = Server<ClientEvents, ServerEvents, never, SocketData>;
type MemberSocket = Socket<ClientEvents, ServerEvents, never, SocketData>;
type Stats = { fastestMs: number; replays: number; correct: number; misled: number; accidental: number };
type Match = { key: number; rounds: number; players: LobbyPlayer[]; completed: number; group: number; sabotage: number;
  turns: Map<string, number>; used: Set<string>; lastTarget?: string; stats: Map<string, Stats> };
type Bot = { id: string; nickname: string; bot: true };
type Contributor = LobbyPlayer | Bot;
const isBot = (p: Contributor): p is Bot => 'bot' in p;
type Round = { key: number; number: number; guesser: LobbyPlayer; saboteurs: Set<Contributor>; contributors: Contributor[];
  target: SoundScenario; correctAnswer: ScenarioChoice; decoy: ScenarioChoice; options: string[]; answers: ScenarioChoice[];
  startedAt: number; selectionMs: Map<string, number>; replays: number; picks: Map<string, string>; sequence: [string, string][]; deadline: number | null; guessRemainingMs: number | null; offlineAt?: number; offlineMs?: number | null; nextVotes: Set<string>; result: SoundResult | null };
export interface SoundTestOptions { choosingMs?: number; guessingMs?: number; skippedMs?: number; random?: () => number }

export function attachSoundRoom(io: IO, watchers: string, roster: () => LobbyPlayer[],
  content: SoundContent, { choosingMs, guessingMs, skippedMs = 3000, random = Math.random }: SoundTestOptions = {}): LobbyGame {
  let phase: SoundPhase = 'lobby';
  let settings: SoundSettings = { ...soundDefaults };
  let match: Match | null = null, round: Round | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let audioTimer: ReturnType<typeof setTimeout> | undefined;
  let audioDisplay: string | null = null, audioOwner: string | null = null;
  let playbackId = 0;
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
  function awards(): SoundAward[] {
    if (!match) return [];
    const result: SoundAward[] = [];
    const add = (kind: SoundAward['kind'], read: (s: Stats) => number, lower = false) => {
      const entries = match!.players.map(p => ({ name: p.nickname, value: read(match!.stats.get(p.id)!) }))
        .filter(p => Number.isFinite(p.value) && (lower || p.value > 0));
      if (!entries.length) return;
      const best = (lower ? Math.min : Math.max)(...entries.map(p => p.value));
      result.push({ kind, names: entries.filter(p => p.value === best).map(p => p.name), value: best });
    };
    add('speed', s => Math.round(s.fastestMs / 100) / 10, true);
    add('replays', s => s.replays);
    add('listener', s => s.correct);
    add('sabotage', s => s.misled);
    add('confusion', s => s.accidental);
    return result;
  }
  function finalStats(): SoundState['final'] {
    if (phase !== 'finished' || !match) return null;
    const players = match.players.map(p => ({ nickname: p.nickname, count: match!.stats.get(p.id)!.accidental }))
      .filter(p => p.count > 0).sort((a, b) => b.count - a.count);
    return { key: match.key, awards: awards(), accidental: { total: players.reduce((sum, p) => sum + p.count, 0), players } };
  }
  function snapshot(): SoundState {
    const eligible = phase === 'result' ? match!.players.filter(online) : [];
    return {
      phase, final: finalStats(), serverNow: Date.now(), available: content.available, audioReady: audioDisplay !== null, settings,
      roster: [
        ...(match?.players ?? roster()).map(p => ({ id: p.id, nickname: p.nickname, online: online(p), bot: false })),
        ...(round?.contributors.filter(isBot) ?? []).map(p => ({ id: p.id, nickname: p.nickname, online: true, bot: true })),
      ],
      match: match && { rounds: match.rounds, completed: match.completed, group: match.group, sabotage: match.sabotage },
      round: round && { key: round.key, number: round.number, guesser: round.guesser.nickname,
        deadline: round.deadline, ...(round.offlineAt === undefined ? {} : { waitingFor: missingPlayers(), pausedMs: round.offlineMs }), saboteurCount: round.saboteurs.size, selectedCount: round.picks.size, requiredCount: round.contributors.length, clipCount: round.sequence.length, playing: audioOwner !== null, playbackId: audioOwner !== null ? playbackId : null, nextReady: eligible.filter(p => round!.nextVotes.has(p.id)).length, nextRequired: eligible.length, result: round.result },
    };
  }
  function privateView(player: LobbyPlayer): SoundPrivate | null {
    if (!match || !round || !match.players.includes(player)) return null;
    const r = round;
    if (phase === 'result') return { key: r.key,
      role: r.guesser === player ? 'guesser' : r.saboteurs.has(player) ? 'saboteur' : 'designer',
      nextReady: r.nextVotes.has(player.id) };
    if (!['choosing', 'listening', 'guessing'].includes(phase)) return null;
    if (r.guesser === player) return { key: r.key, role: 'guesser',
      ...(phase === 'guessing' ? { answers: r.answers.map(({ id, name }) => ({ id, name })) } : {}) };
    if (!r.contributors.includes(player)) return null;
    const role = r.saboteurs.has(player) ? 'saboteur' : 'designer';
    return { key: r.key, role, target: r.target.name,
      ...(role === 'saboteur' ? { decoy: r.decoy.name } : {}),
      ...(phase === 'choosing' ? { sounds: r.options.map(id => ({ id, label: content.sounds[id].label })),
        // The choices are anonymous: never disclose who reserved a sound.
        taken: [...r.picks.values()],
        canSelect: !r.picks.has(player.id) } : {}),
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
    round.deadline = null;
    if (ms === 0) return;
    round.deadline = Date.now() + ms;
    timer = setTimeout(expire, ms);
    timer.unref();
  }
  function pauseGuessing() {
    if (phase !== 'guessing' || !round || round.deadline === null) return;
    round.guessRemainingMs = Math.max(1, round.deadline - Date.now());
    stopTimer(); round.deadline = null;
  }
  function releasePlayback() {
    stopAudio();
    if (phase !== 'guessing' || !round || round.guessRemainingMs === null) return;
    const remaining = round.guessRemainingMs;
    round.guessRemainingMs = null;
    arm(remaining);
  }
  function missingPlayers() {
    if (!round) return [];
    if (phase === 'choosing') return round.contributors.filter(p => !isBot(p) && !online(p) && !round!.picks.has(p.id)).map(p => p.nickname);
    return (phase === 'listening' || phase === 'guessing') && !online(round.guesser) ? [round.guesser.nickname] : [];
  }
  function syncPresence() {
    if (!round) return;
    if (missingPlayers().length) {
      if (round.offlineAt !== undefined) return;
      // An interrupted listen can be restarted with the same anonymous clips.
      if (audioOwner !== null) releasePlayback();
      round.offlineMs = round.deadline === null ? null : Math.max(1, round.deadline - Date.now());
      round.offlineAt = performance.now();
      stopTimer(); round.deadline = null;
    } else if (round.offlineAt !== undefined) {
      round.startedAt += performance.now() - round.offlineAt;
      const held = round.offlineMs;
      round.offlineAt = round.offlineMs = undefined;
      if (held !== null && held !== undefined) arm(held);
    }
  }
  function expire() {
    if (!round || round.deadline === null) return;
    const remaining = round.deadline - Date.now();
    if (remaining > 0) { timer = setTimeout(expire, remaining); timer.unref(); return; }
    if (phase === 'choosing') discardRound();
    else if (phase === 'guessing') finish('timeout', null);
    else if (phase === 'skipped') beginRound();
  }
  function checkDeadline() {
    if (round?.deadline !== null && round?.deadline !== undefined && Date.now() >= round.deadline) expire();
  }
  function beginRound() {
    stopTimer(); stopAudio(); round = null;
    if (!match) return;
    if (match.completed >= match.rounds) { phase = 'finished'; publish(); return; }
    const connected = match.players.filter(online);
    if (connected.length < 2) { phase = 'waiting'; publish(); return; }
    const guesser = connected.reduce((a, b) => match!.turns.get(a.id)! <= match!.turns.get(b.id)! ? a : b);
    // Bots fill empty seats only at a round boundary. They are round-local
    // contributors, not lobby identities, and never take a human guessing turn.
    const counts = soundRoundCounts(connected.length, settings.extraSaboteurBot);
    const bots: Bot[] = Array.from({ length: counts.bots }, (_, i) =>
      ({ id: 'bot-' + (i + 1), nickname: 'Bot ' + (i + 1), bot: true }));
    const candidates: Contributor[] = [...connected.filter(p => p !== guesser), ...bots];
    // The optional extra seat is always a bot, but its identity is
    // randomized among bots. The ordinary saboteurs are drawn independently.
    const extra = settings.extraSaboteurBot ? bots[Math.floor(random() * bots.length)] : undefined;
    const ordinary = candidates.filter(p => p !== extra);
    const saboteurs = new Set<Contributor>();
    for (let i = 0; i < counts.saboteurs - Number(settings.extraSaboteurBot); i++) {
      saboteurs.add(ordinary.splice(Math.floor(random() * ordinary.length), 1)[0]);
    }
    if (extra) saboteurs.add(extra);
    match.turns.set(guesser.id, match.turns.get(guesser.id)! + 1);
    if (match.used.size >= content.scenarios.length) match.used.clear();
    const unused = content.scenarios.filter(s => !match!.used.has(s.id));
    const fresh = unused.filter(s => s.id !== match!.lastTarget);
    const target = shuffled(fresh.length ? fresh : unused)[0];
    match.lastTarget = target.id;
    match.used.add(target.id);
    const wrongNames = shuffled(target.bilingualWrongAnswers)
      .slice(0, 3).map(guessingOptionName);
    // Assign identical-format IDs only after shuffling so an ID never identifies
    // the true scenario to the guesser's phone.
    const answers = shuffled([target.name, ...wrongNames]).map((name, i) => ({ id: 'answer-' + (i + 1), name }));
    const correctAnswer = answers.find(a => a.name === target.name)!;
    const decoy = answers.find(a => a.name === wrongNames[0])!;
    // The extra bot does not change the board algorithm, independent of the answer list.
    const options = shuffled([...target.soundIds, ...shuffled(target.sabotageSoundIds).slice(0, 15 - target.soundIds.length)]);
    round = { key: ++serial, number: match.completed + 1, guesser, saboteurs, contributors: candidates, target, correctAnswer, decoy,
      options, answers,
      startedAt: performance.now(), selectionMs: new Map(), replays: 0, picks: new Map(), sequence: [], deadline: null, guessRemainingMs: null, nextVotes: new Set(), result: null };
    phase = 'choosing'; arm(settings.choosing === 0 ? 0 : choosingMs ?? settings.choosing * 1000); publish();
  }
  function beginListening() {
    if (!round || phase !== 'choosing' || round.picks.size !== round.contributors.length) return;
    stopTimer(); round.deadline = null;
    round.sequence = shuffled([...round.picks]);
    phase = 'listening'; syncPresence(); publish();
  }
  function maybeListen() {
    if (!round || !match || phase !== 'choosing') return;
    const r = round;
    // Let humans choose first; bots must never steal a card or hide an
    // unfinished human assignment. No scheduled bot task is needed.
    if (!r.contributors.filter(p => !isBot(p)).every(p => r.picks.has(p.id))) { publish(); return; }
    for (const bot of shuffled(r.contributors.filter(isBot))) {
      if (r.picks.has(bot.id)) continue;
      const available = r.options.filter(id => ![...r.picks.values()].includes(id));
      const preferredIds = r.saboteurs.has(bot) ? r.target.sabotageSoundIds : r.target.soundIds;
      const preferred = available.filter(id => preferredIds.includes(id));
      const pool = preferred.length ? preferred : available;
      r.picks.set(bot.id, pool[Math.floor(random() * pool.length)]);
    }
    beginListening();
  }
  function discardRound() {
    if (!match || !round || phase !== 'choosing') return;
    // Discard all selections. Never publish result/roles/target/author details for skipped rounds.
    round.picks.clear(); round.sequence = []; round.result = null;
    match.completed++;
    phase = 'skipped'; arm(skippedMs); publish();
  }
  function finish(outcome: SoundResult['outcome'], answer: ScenarioChoice | null) {
    if (!match || !round || phase !== 'guessing') return;
    stopTimer(); stopAudio(); round.deadline = null;
    if (outcome === 'correct') match.group++;
    else match.sabotage++;
    match.completed++;
    const r = round;
    // Only completed rounds count. Never reveal running statistics or a
    // discarded round's private activity. Bots do not qualify for awards.
    for (const [id, ms] of r.selectionMs) {
      const stats = match.stats.get(id)!;
      stats.fastestMs = Math.min(stats.fastestMs, ms);
      const member = r.contributors.find(p => p.id === id)!;
      if (!r.saboteurs.has(member) && !r.target.soundIds.includes(r.picks.get(id)!)) stats.accidental++;
    }
    const listener = match.stats.get(r.guesser.id)!;
    listener.replays += r.replays;
    if (outcome === 'correct') listener.correct++;
    else for (const saboteur of r.saboteurs) {
      if (!isBot(saboteur)) match.stats.get(saboteur.id)!.misled++;
    }
    r.result = {
      target: r.target.name, guess: answer?.name ?? null, saboteurs: [...r.saboteurs].map(p => p.nickname), outcome,
      clips: r.sequence.map(([playerId, sound]) => {
        const author = r.contributors.find(p => p.id === playerId)!;
        const sabotage = r.saboteurs.has(author), onTarget = r.target.soundIds.includes(sound);
        return { soundId: sound, author: author.nickname, label: content.sounds[sound].label, sabotage, onTarget,
          accidental: !isBot(author) && !sabotage && !onTarget };
      }),
      answerOptions: r.answers.map(({ id, name }) => ({ id, name, correct: id === r.correctAnswer.id,
        chosen: id === answer?.id, decoy: id === r.decoy.id })),
      soundOptions: r.options.map(id => ({ id, label: content.sounds[id].label,
        onTarget: r.target.soundIds.includes(id), used: r.sequence.some(([, sound]) => sound === id) })),
    };
    phase = 'result'; publish();
  }
  function maybeNext() {
    if (phase !== 'result' || !match || !round) return;
    const eligible = match.players.filter(online);
    if (eligible.length && eligible.every(p => round!.nextVotes.has(p.id))) beginRound();
    else publish();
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
      socket.on('sabotage:settings', (request, reply) => {
        if (typeof reply !== 'function') return;
        if (!socket.data.host) return reply(denied());
        if (disposed || phase !== 'lobby') return reply(stale());
        if (!request || !SOUND_DURATIONS.includes(request.choosing) || !SOUND_DURATIONS.includes(request.guessing) || typeof request.extraSaboteurBot !== 'boolean' || !SOUND_TURNS.includes(request.turns))
          return reply(error('Choose valid time limits, extra bot setting and turns.'));
        settings = { choosing: request.choosing, guessing: request.guessing, extraSaboteurBot: request.extraSaboteurBot, turns: request.turns };
        publish(); reply(ok);
      });
      socket.on('sabotage:start', reply => {
        if (typeof reply !== 'function') return;
        if (!socket.data.host) return reply(denied());
        if (disposed || phase !== 'lobby') return reply(stale());
        const members = roster();
        if (!content.available) return reply(error('The sound collection is incomplete.'));
        if (members.length < 2 || members.length > 8) return reply(error('Sound Sabotage needs 2–8 connected human players.'));
        match = { key: ++serial, rounds: members.length * settings.turns, players: shuffled(members), completed: 0, group: 0, sabotage: 0,
          turns: new Map(members.map(p => [p.id, 0])), used: new Set(),
          stats: new Map(members.map(p => [p.id, { fastestMs: Infinity, replays: 0, correct: 0, misled: 0, accidental: 0 }])) };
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
        if (!valid(request, 'result')) return reply(stale());
        const member = player();
        if (!member || !match!.players.includes(member) || typeof request.ready !== 'boolean') return reply(error('Only a player can vote.'));
        if (request.ready) round!.nextVotes.add(member.id);
        else round!.nextVotes.delete(member.id);
        maybeNext(); reply(ok);
      });
      socket.on('sabotage:select', (request, reply) => {
        if (typeof reply !== 'function') return;
        if (!valid(request, 'choosing')) return reply(stale());
        const member = player();
        if (!member || !round!.contributors.includes(member) || round!.picks.has(member.id)
          || typeof request.sound !== 'string' || !round!.options.includes(request.sound)) return reply(error('Choose one available sound.'));
        // Socket actions are serialized on the server; the first accepted selection wins.
        if ([...round!.picks.values()].includes(request.sound)) return reply(error('That sound was already selected. Choose another.'));
        round!.picks.set(member.id, request.sound);
        round!.selectionMs.set(member.id, (round!.offlineAt ?? performance.now()) - round!.startedAt);
        maybeListen(); reply(ok);
      });
      socket.on('sabotage:audio-ready', (ready, reply) => {
        if (typeof reply !== 'function') return;
        if (!socket.data.host) return reply(denied());
        if (disposed || typeof ready !== 'boolean') return reply(stale());
        if (ready && (!audioDisplay || audioDisplay === socket.id)) audioDisplay = socket.id;
        else if (!ready && audioDisplay === socket.id) {
          releasePlayback(); audioDisplay = null;
        } else if (ready) return reply(error('Another host display is providing audio.'));
        publish(); reply(ok);
      });
      const playbackPhase = (request: RoundRequest | undefined) => {
        checkDeadline();
        return !disposed && (phase === 'listening' || phase === 'guessing') && round !== null && request?.key === round.key && round.offlineAt === undefined;
      };
      socket.on('sabotage:play', (request, reply) => {
        if (typeof reply !== 'function') return;
        if (!playbackPhase(request) || player() !== round!.guesser || audioOwner !== null) return reply(stale());
        if (!audioDisplay) return reply(error('TV audio is not ready. Ask the host to tap the TV screen once.'));
        pauseGuessing();
        audioOwner = audioDisplay;
        const id = ++playbackId;
        // All eight long clips must be able to finish, including loading,
        // decoding, short gaps, and audio activation overhead.
        const leaseMs = (round!.sequence.length * SOUND_EXCERPT_SECONDS + 30) * 1000;
        audioTimer = setTimeout(() => { releasePlayback(); publish(); }, leaseMs);
        audioTimer.unref();
        const clips = round!.sequence.map(([, sound]) => '/sound-sabotage/sounds/' + content.sounds[sound].file);
        publish();
        io.to(audioOwner).emit('sabotage:playback', { key: round!.key, playbackId: id, clips });
        reply(ok);
      });
      socket.on('sabotage:stop', (request, reply) => {
        if (typeof reply !== 'function') return;
        if (!playbackPhase(request) || player() !== round!.guesser || audioOwner === null) return reply(stale());
        releasePlayback(); publish(); reply(ok);
      });
      socket.on('sabotage:played', (request, reply) => {
        if (typeof reply !== 'function') return;
        if (!socket.data.host) return reply(denied());
        if (!playbackPhase(request) || audioOwner !== socket.id || request.playbackId !== playbackId) return reply(stale());
        releasePlayback();
        if (phase === 'listening') {
          phase = 'guessing'; arm(settings.guessing === 0 ? 0 : guessingMs ?? settings.guessing * 1000);
        } else round!.replays++;
        publish(); reply(ok);
      });
      socket.on('sabotage:playback-failed', (request, reply) => {
        if (typeof reply !== 'function') return;
        if (!socket.data.host) return reply(denied());
        if (!playbackPhase(request) || audioOwner !== socket.id || request.playbackId !== playbackId) return reply(stale());
        releasePlayback(); audioDisplay = null; publish(); reply(ok);
      });
      socket.on('sabotage:guess', (request, reply) => {
        if (typeof reply !== 'function') return;
        if (!valid(request, 'guessing') || round!.offlineAt !== undefined) return reply(stale());
        if (player() !== round!.guesser) return reply(error('Only the guesser can answer.'));
        const answer = round!.answers.find(s => s.id === request.answer);
        if (!answer) return reply(error('Choose an available answer.'));
        finish(answer === round!.correctAnswer ? 'correct' : 'wrong', answer); reply(ok);
      });
      socket.on('disconnect', () => { if (audioDisplay === socket.id) { releasePlayback(); audioDisplay = null; publish(); } });
    },
    watch(socket) { checkDeadline(); socket.emit('sabotage:state', snapshot()); },
    admit(member) {
      if (match) return member && match.players.includes(member) ? undefined : 'A game is in progress. Join after the host returns to the lobby.';
      return roster().length >= 8 ? 'This room already has eight connected players.' : undefined;
    },
    joined(socket, member) {
      checkDeadline();
      syncPresence();
      if (phase === 'waiting' && match!.players.filter(online).length >= 2) beginRound();
      else if (phase === 'result') maybeNext();
      else publish();
      socket.emit('sabotage:state', snapshot());
      socket.emit('sabotage:private', privateView(member));
    },
    disconnected(_socket, member) {
      if (disposed || online(member)) return;
      checkDeadline();
      syncPresence();
      if (phase === 'choosing') maybeListen(); else if (phase === 'result') maybeNext(); else publish();
    },
    canForgetPlayers: () => match === null,
    forgetPlayer() {},
    dispose() { disposed = true; stopTimer(); stopAudio(); round = null; match = null; },
  };
}
