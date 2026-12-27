import type { Server, Socket } from 'socket.io';
import type { ClientEvents, ServerEvents } from '../../../shared/lobby.js';
import type { LobbyGame, LobbyPlayer, SocketData } from '../../../server/lobby.js';
import { timelineTurnsPerPlayer, TIMELINE_MAX_PLAYERS, TIMELINE_SECONDS, type TimelineState, type TimelinePrivate, type TimelineReply, type TimelineSong } from '../shared/timeline.js';
import { placementDistance, summarizeTimeline, type TimelineAttempt } from './timeline-stats.js';
import type { Recording, TimelineContent, createTimelineMedia } from './timeline-content.js';

type IO = Server<ClientEvents, ServerEvents, never, SocketData>;
type Member = Socket<ClientEvents, ServerEvents, never, SocketData>;
type Player = { member: LobbyPlayer; score: number };
export type TimelineOptions = { turnMs?: number; countdownMs?: number; finalRevealMs?: number; random?: () => number; content?: TimelineContent };
export function fitsYear(cards: readonly { year: number }[], year: number, gap: number) {
  return Number.isInteger(gap) && gap >= 0 && gap <= cards.length
    && (gap === 0 || cards[gap - 1].year <= year)
    && (gap === cards.length || year <= cards[gap].year);
}
export function attachTimelineRoom(io: IO, watchers: string, roster: () => LobbyPlayer[], content: TimelineContent,
  media: ReturnType<typeof createTimelineMedia>, { turnMs = TIMELINE_SECONDS * 1000, countdownMs = 3000, finalRevealMs = 8000, random = Math.random }: TimelineOptions = {}): LobbyGame {
  let phase: TimelineState['phase'] = 'lobby', players: Player[] = [], deck: Recording[] = [], cards: TimelineSong[] = [];
  let draftGap: number | null = null;
  let active = -1, song: Recording | null = null, deadline: number | null = null, result: TimelineState['result'] = null;
  let key = 0, playback = 0, audio: string | undefined, timer: ReturnType<typeof setTimeout> | undefined;
  let winners: string[] = [], pending: Player[] = [], disposed = false;
  let turnsPerPlayer = 0;
  let attempts: TimelineAttempt[] = [], summary: TimelineState['summary'] = null;
  const votes = new Set<string>();
  const eligible = () => players.filter(online);
  const coverGrants = new Set<string>();
  const hostDisplays = new Set<string>();
  const online = (p: Player) => p.member.sockets.size > 0;
  const totalTurns = () => players.length * turnsPerPlayer;
  const finalReveal = () => phase === 'result' && !pending.length;
  const turnNumber = () => Math.min(totalTurns(), attempts.length + Number(phase === 'countdown' || phase === 'turn'));
  const snapshot = (): TimelineState => ({
    key, phase, serverNow: Date.now(), deadline, available: content.recordings.length, issue: content.issue,
    round: players.length ? Math.ceil(turnNumber() / players.length) : 0,
    turn: turnNumber(), totalTurns: totalTurns(), completedTurns: attempts.length, turnsPerPlayer, summary,
    roster: phase === 'lobby' ? roster().map(p => ({ id: p.id, nickname: p.nickname, online: true, score: 0 }))
      : players.map(p => ({ id: p.member.id, nickname: p.member.nickname, online: online(p), score: p.score })),
    cards, active: players[active]?.member.id ?? null, draftGap: phase === 'turn' ? draftGap : null,
    nextReady: phase === 'result' && !finalReveal() ? eligible().filter(p => votes.has(p.member.id)).length : 0,
    nextRequired: phase === 'result' && !finalReveal() ? eligible().length : 0, result, winners,
  });
  const privateView = (member: LobbyPlayer): TimelinePrivate | null => {
    const player = players.find(p => p.member.id === member.id);
    return player ? { key, id: member.id, score: player.score, nextReady: votes.has(member.id) } : null;
  };
  function publish() {
    if (disposed) return;
    io.to(watchers).emit('timeline:state', snapshot());
    for (const member of roster()) for (const id of member.sockets) io.to(id).emit('timeline:private', privateView(member));
  }
  function sendAudio(socket?: Member) {
    const data = audio ? { key, playback, url: audio } : null;
    if (socket) socket.emit('timeline:audio', data);
    // Only one authenticated display plays at a time, even with multiple host tabs.
    else { const host = hostDisplays.values().next().value; if (host) io.to(host).emit('timeline:audio', data); }
  }
  function clearAudio() { media.revoke(audio); audio = undefined; sendAudio(); }
  function stopTimer() { clearTimeout(timer); timer = undefined; deadline = null; }
  function clearGame() {
    stopTimer(); clearAudio(); for (const cover of coverGrants) media.revoke(cover); coverGrants.clear();
    players = []; deck = []; cards = []; active = -1; song = null; result = null; winners = []; pending = []; votes.clear(); draftGap = null; turnsPerPlayer = 0; attempts = []; summary = null; ++key;
  }
  function reveal(song: Recording) {
    const result = media.reveal(song); if (result.cover) coverGrants.add(result.cover); return result;
  }
  function arm(ms: number, callback: () => void) {
    stopTimer(); deadline = Date.now() + ms;
    timer = setTimeout(callback, ms); timer.unref();
  }
  function finish(ids: string[]) { stopTimer(); phase = 'finished'; winners = ids; summary = summarizeTimeline(players.map(p => p.member.id), attempts); publish(); }
  function finishByScore() {
    const highest = Math.max(...players.map(p => p.score));
    finish(players.filter(p => p.score === highest).map(p => p.member.id));
  }
  function nextTurn() {
    if (disposed) return;
    stopTimer(); result = null; song = null; votes.clear(); draftGap = null;
    if (!pending.length) { finishByScore(); return; }
    if (eligible().length < 2) { clearAudio(); active = -1; phase = 'waiting'; publish(); return; }
    // A disconnected player's scheduled slot is a missed turn, not an extra turn later.
    // No recording is drawn for a skipped slot; reconnect restores the next scheduled slot.
    while (pending.length && !online(pending[0])) {
      const skipped = pending.shift()!;
      attempts.push({ playerId: skipped.member.id, outcome: 'timeout', seconds: 0, yearsOff: null });
    }
    if (!pending.length) { finishByScore(); return; }
    clearAudio(); active = players.indexOf(pending[0]);
    phase = 'countdown'; ++key; arm(countdownMs, beginTurn); publish();
  }
  function beginTurn() {
    if (phase !== 'countdown' || disposed) return;
    if (!online(players[active]) || eligible().length < 2) { nextTurn(); return; }
    pending.shift(); song = deck.pop()!;
    audio = media.grant(song.audio, 'audio/mpeg'); ++playback;
    phase = 'turn'; arm(turnMs, finishAtDeadline); publish(); sendAudio();
  }
  function resolveTurn(outcome: 'correct' | 'wrong' | 'timeout', gap?: number) {
    if (phase !== 'turn' || !song) return;
    // Keep the music playing throughout the reveal; nextTurn revokes it on unanimous readiness.
    const seconds = Math.round(Math.max(0, Math.min(turnMs, turnMs - (deadline! - Date.now()))) / 100) / 10;
    attempts.push({ playerId: players[active].member.id, outcome, seconds,
      yearsOff: outcome === 'wrong' && gap !== undefined ? placementDistance(cards, song.year, gap) : null });
    stopTimer();
    const player = players[active], revealed = reveal(song); song = null;
    if (outcome === 'correct') { cards.splice(gap!, 0, revealed); player.score++; }
    result = { outcome, song: revealed, nickname: player.member.nickname };
    phase = 'result'; votes.clear();
    if (finalReveal()) arm(finalRevealMs, finishByScore);
    publish();
  }
  function maybeNext() {
    if (phase !== 'result' || finalReveal()) { publish(); return; }
    const voters = eligible();
    if (voters.length && voters.every(p => votes.has(p.member.id))) nextTurn();
    else publish();
  }
  function membershipChanged() {
    if (disposed) return;
    if (phase === 'result') maybeNext();
    else if (phase === 'countdown' && (!online(players[active]) || eligible().length < 2)) nextTurn();
    else if (phase === 'waiting' && eligible().length >= 2) nextTurn();
    else publish();
  }
  function finishAtDeadline() {
    if (phase !== 'turn' || !song) return;
    if (draftGap === null) resolveTurn('timeout');
    else resolveTurn(fitsYear(cards, song.year, draftGap) ? 'correct' : 'wrong', draftGap);
  }
  function expire() { if (phase === 'turn' && deadline !== null && Date.now() >= deadline) finishAtDeadline(); }
  function start() {
    const connected = roster();
    if (connected.length < 2 || connected.length > TIMELINE_MAX_PLAYERS || content.recordings.length < connected.length * timelineTurnsPerPlayer(connected.length) + 1) return false;
    clearGame(); deck = [...content.recordings];
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    turnsPerPlayer = timelineTurnsPerPlayer(connected.length);
    players = connected.map(member => ({ member, score: 0 }));
    // Random first player, then stable seating order throughout each round.
    const offset = Math.floor(random() * players.length);
    players = [...players.slice(offset), ...players.slice(0, offset)]; pending = Array.from({length:turnsPerPlayer}, () => [...players]).flat();
    cards = [reveal(deck.pop()!)]; nextTurn(); return true;
  }
  const ok = { ok: true } as const;
  const error = (message: string): TimelineReply => ({ ok: false, message });
  return {
    attach(socket, member) {
      socket.on('timeline:start', reply => {
        if (typeof reply !== 'function') return;
        if (!socket.data.host || phase !== 'lobby') return reply(error('Host lobby only'));
        reply(start() ? ok : error('Reikia bent 2 žaidėjų ir pakankamai dainų / Need 2+ players and enough songs'));
      });
      socket.on('timeline:lobby', reply => {
        if (typeof reply !== 'function') return;
        if (!socket.data.host) return reply(error('Host only'));
        phase = 'lobby'; clearGame(); publish(); reply(ok);
      });
      const authorized = (request: { key?: number } | null) => {
        expire();
        return phase === 'turn' && request?.key === key && member() === players[active]?.member;
      };
      socket.on('timeline:next', (request, reply) => {
        if (typeof reply !== 'function') return;
        const player = member();
        if (phase !== 'result' || finalReveal() || request?.key !== key || typeof request.ready !== 'boolean'
          || !player || !players.some(p => p.member === player)) return reply(error('Not available'));
        if (request.ready) votes.add(player.id); else votes.delete(player.id);
        maybeNext(); reply(ok);
      });
      // Reject requests from older clients as well; only a new turn starts another song.
      socket.on('timeline:replay', (_request, reply) => {
        if (typeof reply === 'function') reply(error('Dainos kartoti negalima / Replay is not allowed'));
      });
      socket.on('timeline:draft', (request, reply) => {
        if (typeof reply !== 'function') return;
        if (!authorized(request) || !song || !Number.isInteger(request?.gap) || request.gap < 0 || request.gap > cards.length) return reply(error('Invalid placement'));
        if (draftGap !== request.gap) { draftGap = request.gap; publish(); }
        reply(ok);
      });
      socket.on('timeline:place', (request, reply) => {
        if (typeof reply !== 'function') return;
        if (!authorized(request) || !song || !Number.isInteger(request?.gap) || request.gap < 0 || request.gap > cards.length) return reply(error('Invalid placement'));
        resolveTurn(fitsYear(cards, song.year, request.gap) ? 'correct' : 'wrong', request.gap); reply(ok);
      });
      socket.on('disconnect', () => {
        const primary = hostDisplays.values().next().value === socket.id;
        hostDisplays.delete(socket.id); if (primary && phase !== 'finished') sendAudio();
      });
    },
    watch(socket) {
      socket.emit('timeline:state', snapshot());
      if (socket.data.host) {
        hostDisplays.add(socket.id);
        if (hostDisplays.values().next().value === socket.id && phase !== 'finished') sendAudio(socket);
      }
    },
    admit(member) {
      if (member && players.some(p => p.member.id === member.id)) return;
      if (phase !== 'lobby') return 'Žaidimas jau vyksta / Game in progress';
      if (roster().length >= TIMELINE_MAX_PLAYERS) return 'Kambarys pilnas / Room full';
    },
    joined(socket, member) {
      socket.emit('timeline:private', privateView(member));
      membershipChanged();
    },
    disconnected() { membershipChanged(); },
    canForgetPlayers: () => phase === 'lobby',
    forgetPlayer() {},
    dispose() { disposed = true; clearGame(); hostDisplays.clear(); },
  };
}
