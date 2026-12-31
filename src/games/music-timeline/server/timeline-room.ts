import type { Server, Socket } from 'socket.io';
import type { ClientEvents, ServerEvents } from '../../../shared/lobby.js';
import type { LobbyGame, LobbyPlayer, SocketData } from '../../../server/lobby.js';
import { timelineTurnsPerPlayer, TIMELINE_MAX_PLAYERS, TIMELINE_SECONDS, TIMELINE_DURATIONS, TIMELINE_DEFAULT_PLAYLIST, type TimelineState, type TimelinePrivate, type TimelineReply, type TimelineSong } from '../shared/timeline.js';
import { placementDistance, summarizeTimeline, type TimelineAttempt } from './timeline-stats.js';
import type { Recording, TimelineContent, createTimelineMedia } from './timeline-content.js';
import { createTimelineSelection } from './timeline-selection.js';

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
  media: ReturnType<typeof createTimelineMedia>, removeIdentity: (id: string) => void,
  { turnMs = TIMELINE_SECONDS * 1000, countdownMs = 3000, finalRevealMs = 8000, random = Math.random }: TimelineOptions = {}): LobbyGame {
  let phase: TimelineState['phase'] = 'lobby', players: Player[] = [], deck: Recording[] = [], cards: TimelineSong[] = [];
  let active: Player | null = null, song: Recording | null = null, deadline: number | null = null, result: TimelineState['result'] = null;
  let draftGap: number | null = null, remainingMs: number | null = null;
  let key = 0, playback = 0, audio: string | undefined, timer: ReturnType<typeof setTimeout> | undefined;
  let winners: string[] = [], pending: Player[] = [], disposed = false;
  let turnsPerPlayer = 0, totalTurns = 0;
  let attempts: TimelineAttempt[] = [], summary: TimelineState['summary'] = null;
  let master: string | null = null, guessSeconds: number = TIMELINE_SECONDS;
  const playlists = content.playlists?.length ? content.playlists : [{ id: TIMELINE_DEFAULT_PLAYLIST, recordings: content.recordings, issue: content.issue, total: content.recordings.length }];
  let selectedPlaylist = playlists.find(p => p.id === TIMELINE_DEFAULT_PLAYLIST) ?? playlists[0];
  const draws = new Map(playlists.map(p => [p.id, createTimelineSelection(random)]));
  const playlistInfo = playlists.map(p => ({ id: p.id, available: p.recordings.length, total: p.total, issue: p.issue }));
  const coverGrants = new Set<string>();
  const hostDisplays = new Set<string>();
  const online = (p: Player) => p.member.sockets.size > 0;
  const eligible = () => players.filter(online);
  const masterOnline = () => roster().some(p => p.id === master);
  const finalReveal = () => phase === 'result' && !pending.length;
  const activeSlot = () => ['countdown','turn','paused','waiting'].includes(phase);
  const turnNumber = () => Math.min(totalTurns, attempts.length + Number(activeSlot()));
  const ownAttempts = (p: Player) => attempts.filter(a => a.playerId === p.member.id).length;
  const snapshot = (): TimelineState => ({
    key, phase, serverNow: Date.now(), deadline, remainingMs, available: selectedPlaylist.recordings.length, issue: selectedPlaylist.issue,
    playlistId: selectedPlaylist.id, playlists: playlistInfo,
    round: phase === 'finished' ? Math.max(0,...players.map(ownAttempts)) : active ? ownAttempts(active) + Number(activeSlot()) : 0,
    turn: turnNumber(), totalTurns, completedTurns: attempts.length, turnsPerPlayer, summary, master, guessSeconds,
    roster: phase === 'lobby' ? roster().map(p => ({ id: p.id, nickname: p.nickname, online: true, score: 0 }))
      : players.map(p => ({ id: p.member.id, nickname: p.member.nickname, online: online(p), score: p.score })),
    cards, active: active?.member.id ?? null, draftGap: phase === 'turn' || phase === 'paused' ? draftGap : null,
    result, winners,
  });
  const privateView = (member: LobbyPlayer): TimelinePrivate | null => {
    const player = players.find(p => p.member.id === member.id);
    return player || phase === 'lobby' ? { key, id: member.id, score: player?.score ?? 0 } : null;
  };
  function publish() {
    if (disposed) return;
    io.to(watchers).emit('timeline:state', snapshot());
    for (const member of roster()) for (const id of member.sockets) io.to(id).emit('timeline:private', privateView(member));
  }
  function sendAudio(socket?: Member) {
    const data = audio ? { key, playback, url: audio } : null;
    if (socket) socket.emit('timeline:audio', data);
    else { const host = hostDisplays.values().next().value; if (host) io.to(host).emit('timeline:audio', data); }
  }
  function clearAudio() { media.revoke(audio); audio = undefined; sendAudio(); }
  function stopTimer() { clearTimeout(timer); timer = undefined; deadline = null; }
  function clearGame() {
    stopTimer(); clearAudio(); for (const cover of coverGrants) media.revoke(cover); coverGrants.clear();
    players = []; deck = []; cards = []; active = null; song = null; result = null; winners = []; pending = [];
    draftGap = null; remainingMs = null; turnsPerPlayer = 0; totalTurns = 0; attempts = []; summary = null; ++key;
  }
  function reveal(track: Recording) {
    const card = media.reveal(track); if (card.cover) coverGrants.add(card.cover); return card;
  }
  function arm(ms: number, callback: () => void) {
    stopTimer(); deadline = Date.now() + ms;
    timer = setTimeout(callback, ms); timer.unref();
  }
  function finishByScore() {
    stopTimer(); remainingMs = null;
    if (!players.length) { phase = 'lobby'; clearGame(); publish(); return; }
    const highest = Math.max(...players.map(p => p.score));
    phase = 'finished'; winners = players.filter(p => p.score === highest).map(p => p.member.id);
    summary = summarizeTimeline(players.map(p => p.member.id), attempts); publish();
  }
  function takeSong() {
    return draws.get(selectedPlaylist.id)!(deck, Math.min(2 * (totalTurns + 1), selectedPlaylist.recordings.length));
  }
  function nextTurn() {
    if (disposed) return;
    stopTimer(); result = null; song = null; draftGap = null; remainingMs = null;
    if (!pending.length) { finishByScore(); return; }
    clearAudio(); active = pending[0]; ++key;
    if (!online(active) || eligible().length < 2) { phase = 'waiting'; publish(); return; }
    phase = 'countdown'; arm(countdownMs, beginTurn); publish();
  }
  function beginTurn() {
    if (phase !== 'countdown' || disposed || !active) return;
    if (!online(active) || eligible().length < 2) { nextTurn(); return; }
    pending.shift(); song = takeSong();
    audio = media.grant(song.audio, 'audio/mpeg'); ++playback;
    phase = 'turn'; arm(turnMs, finishAtDeadline); publish(); sendAudio();
  }
  function resolveTurn(outcome: 'correct' | 'wrong' | 'timeout', gap?: number) {
    if (phase !== 'turn' || !song || !active) return;
    const seconds = Math.round(Math.max(0, Math.min(turnMs, turnMs - (deadline! - Date.now()))) / 100) / 10;
    attempts.push({ playerId: active.member.id, outcome, seconds,
      yearsOff: outcome === 'wrong' && gap !== undefined ? placementDistance(cards, song.year, gap) : null });
    stopTimer();
    const revealed = reveal(song); song = null;
    if (outcome === 'correct') { cards.splice(gap!, 0, revealed); active.score++; }
    result = { outcome, song: revealed, nickname: active.member.nickname };
    phase = 'result';
    if (finalReveal()) arm(finalRevealMs, finishByScore);
    publish();
  }
  function membershipChanged() {
    if (disposed) return;
    if (phase === 'lobby' && !masterOnline()) master = roster()[0]?.id ?? null;
    if (phase === 'turn' && active && !online(active)) {
      expire();
      if (phase === 'turn') {
        remainingMs = Math.max(0, deadline! - Date.now());
        stopTimer(); phase = 'paused';
      }
    } else if (phase === 'paused' && active && online(active)) {
      const ms = remainingMs!; remainingMs = null; phase = 'turn'; arm(ms, finishAtDeadline);
    } else if (phase === 'countdown' && active && (!online(active) || eligible().length < 2)) {
      nextTurn(); return;
    } else if (phase === 'waiting' && active && online(active) && eligible().length >= 2) {
      nextTurn(); return;
    }
    publish();
  }
  function finishAtDeadline() {
    if (phase !== 'turn' || !song) return;
    if (draftGap === null) resolveTurn('timeout');
    else resolveTurn(fitsYear(cards, song.year, draftGap) ? 'correct' : 'wrong', draftGap);
  }
  function expire() { if (phase === 'turn' && deadline !== null && Date.now() >= deadline) finishAtDeadline(); }
  function start() {
    const connected = roster();
    if (connected.length < 2 || connected.length > TIMELINE_MAX_PLAYERS || selectedPlaylist.recordings.length < connected.length * timelineTurnsPerPlayer(connected.length) + 1) return false;
    clearGame(); deck = [...selectedPlaylist.recordings];
    turnsPerPlayer = timelineTurnsPerPlayer(connected.length); totalTurns = connected.length * turnsPerPlayer;
    players = connected.map(member => ({ member, score: 0 }));
    if (!masterOnline()) master = connected[0].id;
    const offset = Math.floor(random() * players.length);
    players = [...players.slice(offset), ...players.slice(0, offset)]; pending = Array.from({length:turnsPerPlayer}, () => [...players]).flat();
    cards = [reveal(takeSong())]; nextTurn(); return true;
  }
  function removePlayer(id: string) {
    const player = players.find(p => p.member.id === id);
    const target = player?.member ?? roster().find(p => p.id === id);
    if (!target) return false;
    for (const socketId of target.sockets) io.to(socketId).emit('timeline:removed');
    removeIdentity(id);
    if (master === id) master = null;
    if (phase === 'lobby' || phase === 'finished') { membershipChanged(); return true; }
    if (!player) return false;
    const wasActive = active === player;
    const interrupted = wasActive && (phase === 'turn' || phase === 'paused');
    const slots = pending.filter(p => p === player).length;
    pending = pending.filter(p => p !== player); totalTurns -= slots + Number(interrupted);
    players = players.filter(p => p !== player);
    if (players.length < 2) {
      totalTurns = attempts.length; pending = []; draftGap = null;
      if (interrupted || phase !== 'result') { clearAudio(); song = null; }
      finishByScore(); return true;
    }
    if (wasActive && (interrupted || phase === 'countdown' || phase === 'waiting')) {
      // The forfeited in-progress recording remains consumed; no points or synthetic timeout.
      if (interrupted) clearAudio();
      nextTurn(); return true;
    }
    if (phase === 'result' && !pending.length && deadline === null) arm(finalRevealMs, finishByScore);
    membershipChanged(); return true;
  }
  const ok = { ok: true } as const;
  const error = (message: string): TimelineReply => ({ ok: false, message });
  return {
    attach(socket, member) {
      const isMaster = () => Boolean(member()?.id === master && master !== null);
      const mayAdvance = () => isMaster() || socket.data.host && !masterOnline();
      socket.on('timeline:playlist', (request, reply) => {
        if (typeof reply !== 'function') return;
        const playlist = playlists.find(p => p.id === request?.id);
        if (!socket.data.host || phase !== 'lobby' || !playlist) return reply(error('Netinkamas grojaraštis / Invalid playlist'));
        selectedPlaylist = playlist; publish(); reply(ok);
      });
      socket.on('timeline:settings', (request, reply) => {
        if (typeof reply !== 'function') return;
        if (!socket.data.host || phase !== 'lobby' || !TIMELINE_DURATIONS.some(n => n === request?.guessSeconds)
          || request.master !== null && !roster().some(p => p.id === request.master)) return reply(error('Invalid settings'));
        guessSeconds = request.guessSeconds; turnMs = guessSeconds * 1000; master = request.master; publish(); reply(ok);
      });
      socket.on('timeline:master', (request, reply) => {
        if (typeof reply !== 'function') return;
        if (!socket.data.host || !roster().some(p => p.id === request?.id)) return reply(error('Host only / Choose connected player'));
        master = request.id; publish(); reply(ok);
      });
      socket.on('timeline:start', reply => {
        if (typeof reply !== 'function') return;
        if (!socket.data.host || phase !== 'lobby') return reply(error('Host lobby only'));
        reply(start() ? ok : error('Reikia bent 2 žaidėjų ir pakankamai dainų / Need 2+ players and enough songs'));
      });
      socket.on('timeline:lobby', reply => {
        if (typeof reply !== 'function') return;
        if (!socket.data.host) return reply(error('Host only'));
        phase = 'lobby'; clearGame(); membershipChanged(); reply(ok);
      });
      socket.on('timeline:quit', reply => {
        if (typeof reply !== 'function') return;
        const id = member()?.id;
        reply(id && removePlayer(id) ? ok : error('Not available'));
      });
      socket.on('timeline:kick', (request, reply) => {
        if (typeof reply !== 'function') return;
        if (!socket.data.host && !isMaster()) return reply(error('Game master only'));
        reply(typeof request?.id === 'string' && removePlayer(request.id) ? ok : error('Not available'));
      });
      const authorized = (request: { key?: number } | null) => {
        expire();
        return phase === 'turn' && request?.key === key && member() === active?.member;
      };
      socket.on('timeline:next', (request, reply) => {
        if (typeof reply !== 'function') return;
        if (!mayAdvance() || phase !== 'result' || finalReveal() || request?.key !== key) return reply(error('Game master only / Not available'));
        nextTurn(); reply(ok);
      });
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
