import { randomUUID } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import type { ClientEvents, ServerEvents } from '../../../shared/lobby.js';
import type { LobbyGame, LobbyPlayer, SocketData } from '../../../server/lobby.js';
import { timelineHandSize, TIMELINE_MAX_PLAYERS, TIMELINE_SECONDS, type TimelineState, type TimelinePrivate, type TimelineReply, type TimelineSong } from '../shared/timeline.js';
import type { Recording, TimelineContent, createTimelineMedia } from './timeline-content.js';

type IO = Server<ClientEvents, ServerEvents, never, SocketData>;
type Member = Socket<ClientEvents, ServerEvents, never, SocketData>;
type Card = { token: string; song: Recording };
type Player = { member: LobbyPlayer; hand: Card[] };
export type TimelineOptions = { turnMs?: number; resultMs?: number; random?: () => number; content?: TimelineContent };
export function fitsYear(cards: readonly { year: number }[], year: number, gap: number) {
  return Number.isInteger(gap) && gap >= 0 && gap <= cards.length
    && (gap === 0 || cards[gap - 1].year <= year)
    && (gap === cards.length || year <= cards[gap].year);
}
export function attachTimelineRoom(io: IO, watchers: string, roster: () => LobbyPlayer[], content: TimelineContent,
  media: ReturnType<typeof createTimelineMedia>, { turnMs = TIMELINE_SECONDS * 1000, resultMs = 4000, random = Math.random }: TimelineOptions = {}): LobbyGame {
  let phase: TimelineState['phase'] = 'lobby', players: Player[] = [], deck: Recording[] = [], cards: TimelineSong[] = [];
  let active = -1, selected: Card | null = null, deadline: number | null = null, result: TimelineState['result'] = null;
  let key = 0, playback = 0, audio: string | undefined, timer: ReturnType<typeof setTimeout> | undefined;
  let winners: string[] = [], contenders: Player[] = [], pending: Player[] = [], disposed = false;
  const coverGrants = new Set<string>();
  const hostDisplays = new Set<string>();
  const online = (p: Player) => p.member.sockets.size > 0;
  const snapshot = (): TimelineState => ({
    key, phase, serverNow: Date.now(), deadline, available: content.recordings.length, issue: content.issue,
    roster: phase === 'lobby' ? roster().map(p => ({ id: p.id, nickname: p.nickname, online: true, remaining: 0 }))
      : players.map(p => ({ id: p.member.id, nickname: p.member.nickname, online: online(p), remaining: p.hand.length })),
    cards, active: players[active]?.member.id ?? null, selected: selected !== null, playback, result, winners, finalists: contenders.map(p => p.member.id),
  });
  const privateView = (member: LobbyPlayer): TimelinePrivate | null => {
    const player = players.find(p => p.member.id === member.id);
    return player ? { key, active: phase === 'turn' && players[active] === player, hand: player.hand.map(c => c.token),
      selected: players[active] === player ? selected?.token ?? null : null } : null;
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
    players = []; deck = []; cards = []; active = -1; selected = null; result = null; winners = []; contenders = []; pending = []; ++key;
  }
  function reveal(song: Recording) {
    const result = media.reveal(song); if (result.cover) coverGrants.add(result.cover); return result;
  }
  function draw(player: Player) { const song = deck.pop(); if (song) player.hand.push({ token: randomUUID(), song }); }
  function arm(ms: number, callback: () => void) {
    stopTimer(); deadline = Date.now() + ms;
    timer = setTimeout(callback, ms); timer.unref();
  }
  function finish(ids: string[]) { stopTimer(); clearAudio(); phase = 'finished'; winners = ids; publish(); }
  function nextTurn() {
    if (disposed) return;
    stopTimer(); clearAudio(); result = null; selected = null;
    if (!pending.length) {
      const empty = contenders.filter(p => !p.hand.length);
      if (empty.length === 1) { finish([empty[0].member.id]); return; }
      if (empty.length > 1) {
        if (deck.length < empty.length) { finish(empty.map(p => p.member.id)); return; }
        contenders = empty; contenders.forEach(draw);
      }
      pending = [...contenders];
    }
    if (contenders.filter(online).length < 2) { phase = 'waiting'; publish(); return; }
    while (pending.length && !online(pending[0])) pending.shift();
    if (!pending.length) { nextTurn(); return; }
    active = players.indexOf(pending.shift()!);
    phase = 'turn'; ++key; arm(turnMs, () => resolveTurn('timeout')); publish();
  }
  function resolveTurn(outcome: 'correct' | 'wrong' | 'timeout', gap?: number) {
    if (phase !== 'turn') return;
    stopTimer(); clearAudio();
    const player = players[active], card = selected ?? player.hand[0];
    selected = null; player.hand.splice(player.hand.indexOf(card), 1);
    const song = reveal(card.song);
    if (outcome === 'correct') cards.splice(gap!, 0, song);
    const noReplacement = outcome !== 'correct' && !deck.length;
    if (outcome !== 'correct' && !noReplacement) draw(player);
    result = { outcome, song, nickname: player.member.nickname };
    phase = 'result';
    if (noReplacement) {
      player.hand.push(card);
      // Finite collection: no known/previously discarded songs are recycled.
      // A discarded card without a replacement must not improve the player’s rank.
      const remaining = (p: Player) => p.hand.length;
      const fewest = Math.min(...contenders.map(remaining));
      finish(contenders.filter(p => remaining(p) === fewest).map(p => p.member.id)); return;
    }
    arm(resultMs, nextTurn); publish();
  }
  function expire() { if (phase === 'turn' && deadline !== null && Date.now() >= deadline) resolveTurn('timeout'); }
  function start() {
    const connected = roster();
    if (connected.length < 2 || connected.length > TIMELINE_MAX_PLAYERS || content.recordings.length < connected.length * timelineHandSize(connected.length) + 2) return false;
    clearGame(); deck = [...content.recordings];
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    players = connected.map(member => ({ member, hand: [] }));
    // Random first player, then stable seating order throughout each round.
    const offset = Math.floor(random() * players.length);
    players = [...players.slice(offset), ...players.slice(0, offset)]; contenders = [...players]; pending = [...contenders];
    for (let i = 0; i < timelineHandSize(players.length); i++) for (const p of players) draw(p);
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
      socket.on('timeline:select', (request, reply) => {
        if (typeof reply !== 'function') return;
        if (!authorized(request) || selected) return reply(error('Not available'));
        const card = players[active].hand.find(c => c.token === request?.card);
        if (!card) return reply(error('Unknown card'));
        selected = card; audio = media.grant(card.song.audio, 'audio/mpeg'); ++playback; publish(); sendAudio(); reply(ok);
      });
      socket.on('timeline:replay', (request, reply) => {
        if (typeof reply !== 'function') return;
        if (!authorized(request) || !audio) return reply(error('Not available'));
        ++playback; publish(); sendAudio(); reply(ok);
      });
      socket.on('timeline:place', (request, reply) => {
        if (typeof reply !== 'function') return;
        if (!authorized(request) || !selected || !Number.isInteger(request?.gap) || request.gap < 0 || request.gap > cards.length) return reply(error('Invalid placement'));
        resolveTurn(fitsYear(cards, selected.song.year, request.gap) ? 'correct' : 'wrong', request.gap); reply(ok);
      });
      socket.on('disconnect', () => {
        const primary = hostDisplays.values().next().value === socket.id;
        hostDisplays.delete(socket.id); if (primary) sendAudio();
      });
    },
    watch(socket) {
      socket.emit('timeline:state', snapshot());
      if (socket.data.host) {
        hostDisplays.add(socket.id);
        if (hostDisplays.values().next().value === socket.id) sendAudio(socket);
      }
    },
    admit(member) {
      if (member && players.some(p => p.member.id === member.id)) return;
      if (phase !== 'lobby') return 'Žaidimas jau vyksta / Game in progress';
      if (roster().length >= TIMELINE_MAX_PLAYERS) return 'Kambarys pilnas / Room full';
    },
    joined(socket, member) {
      socket.emit('timeline:private', privateView(member));
      if (phase === 'waiting' && contenders.filter(online).length >= 2) nextTurn();
      else publish();
    },
    disconnected() { publish(); },
    canForgetPlayers: () => phase === 'lobby',
    forgetPlayer() {},
    dispose() { disposed = true; clearGame(); hostDisplays.clear(); },
  };
}
