import { randomUUID } from 'node:crypto';
import type { Server } from 'socket.io';
import type { ClientEvents, ServerEvents } from '../../../shared/lobby.js';
import type { LobbyGame, LobbyPlayer, SocketData } from '../../../server/lobby.js';
import { MAX_POINTS, MAX_STROKES, type Bounds, type SketchReply, type SketchState, type Strokes } from '../shared/sketch.js';
import type { loadSketchTargets } from './sketch-content.js';

type Target = ReturnType<typeof loadSketchTargets>[number];
type Drawer = { player: LobbyPlayer; part: Target['parts'][number]; strokes?: Strokes };

function validDrawing(value: unknown, [x, y, width, height]: Bounds): value is Strokes {
  if (!Array.isArray(value) || !value.length || value.length > MAX_STROKES) return false;
  let points = 0;
  return value.every(stroke => Array.isArray(stroke) && stroke.length > 0
    && (points += stroke.length) <= MAX_POINTS
    && stroke.every(point => Array.isArray(point) && point.length === 2
      && Number.isFinite(point[0]) && Number.isFinite(point[1])
      && point[0] >= x && point[0] <= x + width && point[1] >= y && point[1] <= y + height));
}

export function attachSketchPilot(io: Server<ClientEvents, ServerEvents, never, SocketData>, watchers: string,
  roster: () => LobbyPlayer[], targets: Target[]): LobbyGame {
  let round: { id: string; target: Target; drawers: Drawer[] } | undefined;
  let nextTarget = 0;
  const fail = (message: string): SketchReply => ({ ok: false, message });
  const drawerSockets = (player: LobbyPlayer) =>
    [...player.sockets].filter(id => io.sockets.sockets.get(id)?.data.host === false);

  function snapshot(): SketchState {
    if (!round) return { phase: 'lobby' };
    const { id, target, drawers } = round;
    const submitted = drawers.filter(drawer => drawer.strokes).length;
    if (submitted < drawers.length) {
      return {
        phase: 'drawing', roundId: id, submitted, total: drawers.length,
        offline: drawers.filter(drawer => !drawer.strokes && !drawerSockets(drawer.player).length).length,
      };
    }
    const replaced = new Map(drawers.map(drawer => [drawer.part.id, drawer.strokes!]));
    return { phase: 'revealed', roundId: id, layers: target.parts.map(part => {
      const strokes = replaced.get(part.id);
      return strokes ? { strokes } : { paths: part.paths };
    }) };
  }

  const publish = () => io.to(watchers).emit('sketch:state', snapshot());
  function notify(drawer: Drawer) {
    const recipients = drawerSockets(drawer.player);
    if (recipients.length) io.to(recipients).emit('sketch:assignment', {
      roundId: round!.id, target: round!.target.name, component: drawer.part.id,
      instruction: drawer.part.instruction, bounds: drawer.part.bounds, anchors: drawer.part.anchors,
      submitted: Boolean(drawer.strokes),
    });
  }

  return {
    attach(socket, member) {
      const host = () => socket.data.host && socket.rooms.has(watchers) && !member();
      socket.on('sketch:start', reply => {
        if (typeof reply !== 'function') return;
        if (!host()) return reply(fail('Only the host display can start a drawing test.'));
        if (round) return reply(fail('Return to the lobby before starting another test.'));
        const players = roster().filter(player => drawerSockets(player).length);
        if (players.length < 1 || players.length > 2) {
          return reply(fail('Connect one or two drawing players to start the pilot.'));
        }
        const target = targets[nextTarget];
        nextTarget = (nextTarget + 1) % targets.length;
        const ranked = [...target.parts].sort((a, b) => b.weight - a.weight);
        round = { id: randomUUID(), target, drawers: players.map((player, index) => ({ player, part: ranked[index] })) };
        publish();
        round.drawers.forEach(notify);
        reply({ ok: true });
      });
      socket.on('sketch:reset', (id, reply) => {
        if (typeof reply !== 'function') return;
        if (!host()) return reply(fail('Only the host display can reset the drawing test.'));
        if (!round || round.id !== id) return reply(fail('That test is no longer active.'));
        const { drawers } = round;
        round = undefined;
        for (const { player } of drawers) {
          const recipients = drawerSockets(player);
          if (recipients.length) io.to(recipients).emit('sketch:assignment', null);
        }
        publish();
        reply({ ok: true });
      });
      let validateAfter = 0;
      socket.on('sketch:submit', (payload, reply) => {
        if (typeof reply !== 'function') return;
        const player = member();
        const drawer = round?.drawers.find(candidate => candidate.player === player);
        if (socket.data.host || !drawer) return reply(fail('You are not assigned to draw in this test.'));
        if (round!.id !== payload?.roundId) return reply(fail('That test is no longer active.'));
        if (drawer.strokes) return reply({ ok: true }); // A retry never overwrites submitted art.
        const now = performance.now();
        if (now < validateAfter) return reply(fail('Please wait a moment and try again.'));
        validateAfter = now + 150;
        if (!validDrawing(payload.strokes, drawer.part.bounds)) {
          return reply(fail('Draw inside the canvas and stay within the drawing limit.'));
        }
        drawer.strokes = payload.strokes;
        notify(drawer);
        publish();
        reply({ ok: true });
      });
    },
    watch(socket) { socket.emit('sketch:state', snapshot()); },
    joined(socket, player) {
      const drawer = round?.drawers.find(candidate => candidate.player === player);
      if (drawer && !socket.data.host) {
        notify(drawer);
        if (!drawer.strokes) publish();
      } else {
        socket.emit('sketch:assignment', null);
      }
    },
    disconnected(_socket, player) {
      if (round?.drawers.some(drawer => drawer.player === player && !drawer.strokes)) publish();
    },
    canForgetPlayers: () => !round,
    forgetPlayer() { /* No game state outside a test. */ },
    dispose() { round = undefined; },
  };
}
