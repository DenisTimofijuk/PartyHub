import { randomInt, randomUUID } from 'node:crypto';
import type { Server } from 'socket.io';
import type { ClientEvents, ServerEvents } from '../../../shared/lobby.js';
import type { LobbyGame, LobbyPlayer, SocketData } from '../../../server/lobby.js';
import { MAX_POINTS, MAX_STROKES, MIN_SKETCH_PLAYERS, MAX_SKETCH_PLAYERS,
  type Bounds, type CompositeLayer, type SketchReply, type SketchRole, type SketchState, type Strokes } from '../shared/sketch.js';
import type { loadSketchTargets } from './sketch-content.js';

type Target = ReturnType<typeof loadSketchTargets>[number];
type Drawer = { player: LobbyPlayer; part: Target['parts'][number]; strokes?: Strokes };
type Round = { id: string; target: Target; guesser: LobbyPlayer; drawers: Drawer[]; layers?: CompositeLayer[] };

function validDrawing(value: unknown, [x, y, width, height]: Bounds): value is Strokes {
  if (!Array.isArray(value) || !value.length || value.length > MAX_STROKES) return false;
  let points = 0;
  return value.every(stroke => Array.isArray(stroke) && stroke.length > 0
    && (points += stroke.length) <= MAX_POINTS
    && stroke.every(point => Array.isArray(point) && point.length === 2
      && Number.isFinite(point[0]) && Number.isFinite(point[1])
      && point[0] >= x && point[0] <= x + width && point[1] >= y && point[1] <= y + height));
}

export function attachSketchRounds(io: Server<ClientEvents, ServerEvents, never, SocketData>, watchers: string,
  roster: () => LobbyPlayer[], targets: Target[]): LobbyGame {
  let round: Round | undefined;
  let completed = 0;
  const lastGuessed = new Map<string, number>();
  const fail = (message: string): SketchReply => ({ ok: false, message });
  const playerSockets = (player: LobbyPlayer) =>
    [...player.sockets].filter(id => io.sockets.sockets.get(id)?.data.host === false);

  function snapshot(): SketchState {
    if (!round) return { phase: 'lobby' };
    const { id, guesser, drawers, layers } = round;
    if (layers) return { phase: 'revealed', roundId: id, guesser: guesser.nickname, layers };
    return {
      phase: 'drawing', roundId: id, guesser: guesser.nickname, total: drawers.length,
      submitted: drawers.filter(drawer => drawer.strokes).length,
      offline: drawers.filter(drawer => !drawer.strokes && !playerSockets(drawer.player).length).length,
    };
  }

  function roleFor(player: LobbyPlayer): SketchRole | null {
    if (!round) return null;
    if (round.guesser === player) {
      return { role: 'guesser', roundId: round.id, revealed: Boolean(round.layers) };
    }
    const drawer = round.drawers.find(candidate => candidate.player === player);
    if (!drawer) return null;
    return {
      role: 'drawer', roundId: round.id, target: round.target.name, component: drawer.part.id,
      instruction: drawer.part.instruction, bounds: drawer.part.bounds, anchors: drawer.part.anchors,
      submitted: Boolean(drawer.strokes),
    };
  }

  const publish = () => io.to(watchers).emit('sketch:state', snapshot());
  function notify(player: LobbyPlayer) {
    const recipients = playerSockets(player);
    if (recipients.length) io.to(recipients).emit('sketch:role', roleFor(player));
  }

  function startRound(): SketchReply {
    const players = roster().filter(player => playerSockets(player).length);
    if (players.length < MIN_SKETCH_PLAYERS || players.length > MAX_SKETCH_PLAYERS) {
      return fail('Connect 2–8 players to start a round.');
    }
    const candidates = targets.filter(target => target.parts.length >= players.length - 1);
    if (!candidates.length) return fail('No target has enough parts for this group.');
    const target = candidates[randomInt(candidates.length)];
    // Least recently completed turn wins, using the stable room roster for ties.
    // Offline identities retain their place, but never block the current group.
    const guesser = players.reduce((oldest, player) =>
      (lastGuessed.get(player.id) ?? 0) < (lastGuessed.get(oldest.id) ?? 0) ? player : oldest);
    const parts = [...target.parts].sort((a, b) => b.weight - a.weight).slice(0, players.length - 1);
    for (let i = parts.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [parts[i], parts[j]] = [parts[j], parts[i]];
    }

    round = {
      id: randomUUID(), target, guesser,
      drawers: players.filter(player => player !== guesser).map((player, index) => ({ player, part: parts[index] })),
    };
    publish();
    players.forEach(notify);
    return { ok: true };
  }

  function revealIfComplete(current: Round) {
    if (current.drawers.some(drawer => !drawer.strokes)) return;
    const replaced = new Map(current.drawers.map(drawer => [drawer.part.id, drawer.strokes!]));
    current.layers = current.target.parts.map(part => {
      const strokes = replaced.get(part.id);
      return strokes ? { strokes } : { paths: part.paths };
    });
    lastGuessed.set(current.guesser.id, ++completed);
    notify(current.guesser);
  }

  return {
    attach(socket, member) {
      const host = () => socket.data.host && socket.rooms.has(watchers) && !member();
      socket.on('sketch:start', reply => {
        if (typeof reply !== 'function') return;
        if (!host()) return reply(fail('Only the host display can start a round.'));
        if (round) return reply(fail('A round is already active.'));
        reply(startRound());
      });
      socket.on('sketch:next', (id, reply) => {
        if (typeof reply !== 'function') return;
        if (!host()) return reply(fail('Only the host display can advance the round.'));
        if (!round?.layers || round.id !== id) return reply(fail('Wait for the current picture to be revealed.'));
        reply(startRound());
      });
      socket.on('sketch:reset', (id, reply) => {
        if (typeof reply !== 'function') return;
        if (!host()) return reply(fail('Only the host display can reset the round.'));
        if (!round || round.id !== id) return reply(fail('That round is no longer active.'));
        const { guesser, drawers } = round;
        round = undefined;
        notify(guesser);
        for (const { player } of drawers) notify(player);
        publish();
        reply({ ok: true });
      });
      let rejected: { id: string; retryAfter: number } | undefined;
      socket.on('sketch:submit', (payload, reply) => {
        if (typeof reply !== 'function') return;
        const player = member();
        const current = round;
        const drawer = current?.drawers.find(candidate => candidate.player === player);
        if (socket.data.host || !current || !drawer) return reply(fail('You are not assigned to draw in this round.'));
        if (current.id !== payload?.roundId) return reply(fail('That round is no longer active.'));
        if (drawer.strokes) return reply({ ok: true }); // A retry never overwrites submitted art.
        const now = performance.now();
        if (rejected?.id === current.id && now < rejected.retryAfter) {
          return reply(fail('Please wait a moment and try again.'));
        }
        if (!validDrawing(payload.strokes, drawer.part.bounds)) {
          rejected = { id: current.id, retryAfter: now + 150 };
          return reply(fail('Draw inside the canvas and stay within the drawing limit.'));
        }
        drawer.strokes = payload.strokes;
        notify(drawer.player);
        revealIfComplete(current);
        publish();
        reply({ ok: true });
      });
    },
    watch(socket) { socket.emit('sketch:state', snapshot()); },
    joined(socket, player) {
      socket.emit('sketch:role', socket.data.host ? null : roleFor(player));
      if (round?.drawers.some(drawer => drawer.player === player && !drawer.strokes)) publish();
    },
    disconnected(_socket, player) {
      if (round?.drawers.some(drawer => drawer.player === player && !drawer.strokes)) publish();
    },
    canForgetPlayers: () => !round,
    forgetPlayer(id) { lastGuessed.delete(id); },
    dispose() {
      round = undefined;
      lastGuessed.clear();
    },
  };
}
