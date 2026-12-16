import { randomInt, randomUUID } from 'node:crypto';
import type { Server } from 'socket.io';
import type { ClientEvents, ServerEvents } from '../../../shared/lobby.js';
import type { LobbyGame, LobbyPlayer, SocketData } from '../../../server/lobby.js';
import { MAX_POINTS, MAX_STROKES, MIN_SKETCH_PLAYERS, MAX_SKETCH_PLAYERS, MAX_SKETCH_ANSWER,
  type Bounds, type CompositeLayer, type SketchReply, type SketchOutcome, type SketchRole, type SketchState, type Strokes } from '../shared/sketch.js';
import { normalizeSketchAnswer, type loadSketchTargets } from './sketch-content.js';

type Target = ReturnType<typeof loadSketchTargets>[number];
type Drawer = { player: LobbyPlayer; part: Target['parts'][number]; strokes?: Strokes; draft?: Strokes; draftRate?: { until: number; count: number } };
type Step = { phase: 'drawing'; due: number }
  | { phase: 'guessing'; due: number; layers: CompositeLayer[]; usedDrafts: boolean; nextAnswerAt: number }
  | { phase: 'result'; outcome: SketchOutcome; layers: CompositeLayer[] };
type Round = { id: string; number: number; target: Target; guesser: LobbyPlayer; drawers: Drawer[]; step: Step };
type Game = { id: string; length: number; counted: number; score: number; lastGuessed: Map<string, number>; seen: Set<Target>; lastTarget?: Target };
export type SketchDurations = { drawing: number; guessing: number };
const defaultDurations: SketchDurations = { drawing: 90_000, guessing: 30_000 };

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
  roster: () => LobbyPlayer[], targets: Target[], durations: SketchDurations = defaultDurations): LobbyGame {
  let game: Game | undefined;
  let round: Round | undefined;
  let clock: ReturnType<typeof setTimeout> | undefined;
  const fail = (message: string): Extract<SketchReply, { ok: false }> => ({ ok: false, message });
  const playerSockets = (player: LobbyPlayer) =>
    [...player.sockets].filter(id => io.sockets.sockets.get(id)?.data.host === false);

  const progress = (number: number) => ({ gameId: game!.id, number, totalRounds: game!.length, score: game!.score });
  const remaining = (due: number) => Math.max(0, Math.ceil(due - performance.now()));
  const playersIn = ({ guesser, drawers }: Round) => [guesser, ...drawers.map(({ player }) => player)];

  function snapshot(): SketchState {
    if (!round) return game ? { phase: 'lobby', resume: progress(game.counted + 1) } : { phase: 'lobby' };
    const { id, number, guesser, target, drawers, step } = round;
    const base = { ...progress(number), roundId: id, guesser: guesser.nickname };
    if (step.phase === 'result') {
      return { ...base, phase: 'result', outcome: step.outcome, answer: target.name, layers: step.layers };
    }
    const time = { remainingMs: remaining(step.due) };
    if (step.phase === 'guessing') return { ...base, ...time, phase: 'guessing', layers: step.layers, usedDrafts: step.usedDrafts };
    return {
      ...base, ...time, phase: 'drawing', total: drawers.length,
      submitted: drawers.filter(drawer => drawer.strokes).length,
      offline: drawers.filter(drawer => !drawer.strokes && !playerSockets(drawer.player).length).length,
    };
  }

  function roleFor(player: LobbyPlayer, restoreDraft = false): SketchRole | null {
    if (!round) return null;
    const { id, number, guesser, target, drawers, step } = round;
    const drawer = drawers.find(candidate => candidate.player === player);
    if (player !== guesser && !drawer) return null;
    if (step.phase === 'result') {
      return { ...progress(number), role: 'result', roundId: id, outcome: step.outcome, answer: target.name };
    }
    if (player === guesser) {
      return { role: 'guesser', roundId: id, phase: step.phase, remainingMs: remaining(step.due) };
    }
    if (step.phase === 'guessing') return { role: 'drawer-waiting', roundId: id };
    return {
      role: 'drawer', roundId: id, remainingMs: remaining(step.due), target: target.name, component: drawer!.part.id,
      instruction: drawer!.part.instruction, bounds: drawer!.part.bounds, anchors: drawer!.part.anchors,
      submitted: Boolean(drawer!.strokes),
      ...(restoreDraft && !drawer!.strokes ? { draft: drawer!.draft } : {}),
    };
  }

  const publish = () => io.to(watchers).emit('sketch:state', snapshot());
  function notify(player: LobbyPlayer) {
    const recipients = playerSockets(player);
    if (recipients.length) io.to(recipients).emit('sketch:role', roleFor(player));
  }

  function clearClock() {
    clearTimeout(clock);
    clock = undefined;
  }

  function finish(current: Round, outcome: SketchOutcome) {
    if (current.step.phase !== 'guessing') return;
    clearClock();
    const { layers } = current.step;
    current.step = { phase: 'result', outcome, layers };
    if (outcome === 'correct') game!.score++;
    game!.lastGuessed.set(current.guesser.id, ++game!.counted);
    publish();
    playersIn(current).forEach(notify);
  }

  function expireDue() {
    if (!round || round.step.phase === 'result' || performance.now() < round.step.due) return false;
    if (round.step.phase === 'drawing') beginGuessing(round, true);
    else finish(round, 'guessing-timeout');
    return true;
  }

  function armClock(current: Round) {
    clearClock();
    const step = current.step;
    if (step.phase === 'result') return;
    clock = setTimeout(() => {
      if (round !== current || current.step !== step) return;
      if (!expireDue()) armClock(current); // Timers can wake just before the monotonic deadline.
    }, Math.max(1, remaining(step.due))).unref();
  }

  function startRound(): SketchReply {
    const players = roster().filter(player => playerSockets(player).length);
    if (players.length < MIN_SKETCH_PLAYERS || players.length > MAX_SKETCH_PLAYERS) {
      return fail('Connect 2–8 players to start a round.');
    }
    const candidates = targets.filter(target => target.parts.length >= players.length - 1);
    if (!candidates.length) return fail('No target has enough parts for this group.');
    game ??= { id: randomUUID(), length: players.length, counted: 0, score: 0, lastGuessed: new Map(), seen: new Set() };
    const unused = candidates.filter(target => !game!.seen.has(target));
    const notLast = candidates.filter(target => target !== game!.lastTarget);
    const pool = unused.length ? unused : notLast.length ? notLast : candidates;
    const target = pool[randomInt(pool.length)];
    const lastGuessed = game.lastGuessed;
    // Least recently completed turn wins, using the stable room roster for ties.
    const guesser = players.reduce((oldest, player) =>
      (lastGuessed.get(player.id) ?? 0) < (lastGuessed.get(oldest.id) ?? 0) ? player : oldest);
    const parts = [...target.parts].sort((a, b) => b.weight - a.weight).slice(0, players.length - 1);
    for (let i = parts.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [parts[i], parts[j]] = [parts[j], parts[i]];
    }

    round = {
      id: randomUUID(), number: game.counted + 1, target, guesser,
      drawers: players.filter(player => player !== guesser).map((player, index) => ({ player, part: parts[index] })),
      step: { phase: 'drawing', due: performance.now() + durations.drawing },
    };
    armClock(round);
    publish();
    players.forEach(notify);
    return { ok: true };
  }

  function beginGuessing(current: Round, usedDrafts: boolean) {
    // Canceling before a reveal doesn't spend a target. Once shown, don't
    // show it again this game just because the host restarts the round.
    game!.seen.add(current.target);
    game!.lastTarget = current.target;
    const replaced = new Map(current.drawers.map(drawer => {
      // Nothing drawn means a blank part, never the original identifying piece.
      const strokes = drawer.strokes ?? drawer.draft ?? [];
      drawer.draft = undefined;
      return [drawer.part.id, strokes] as const;
    }));
    const layers = current.target.parts.map(part => {
      const strokes = replaced.get(part.id);
      return strokes ? { strokes } : { paths: part.paths };
    });
    current.step = { phase: 'guessing', due: performance.now() + durations.guessing, layers, usedDrafts, nextAnswerAt: 0 };
    armClock(current);
    publish();
    playersIn(current).forEach(notify);
  }

  function clearRound() {
    clearClock();
    const previous = round;
    round = undefined;
    return previous;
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
        expireDue();
        if (round?.step.phase !== 'result' || round.id !== id) return reply(fail('Wait for the current round result.'));
        if (game!.counted >= game!.length) return reply(fail('Return to the lobby to play again.'));
        reply(startRound());
      });
      socket.on('sketch:reset', (id, reply) => {
        if (typeof reply !== 'function') return;
        if (!host()) return reply(fail('Only the host display can reset the round.'));
        expireDue();
        if (!round || round.id !== id) return reply(fail('That round is no longer active.'));
        if (round.step.phase === 'result') return reply(fail('This round has finished.'));
        playersIn(clearRound()!).forEach(notify);
        publish();
        reply({ ok: true });
      });
      socket.on('sketch:lobby', (id, reply) => {
        if (typeof reply !== 'function') return;
        if (!host()) return reply(fail('Only the host display can end the game.'));
        if (!game || game.id !== id) return reply(fail('That game is no longer active.'));
        const previous = clearRound();
        game = undefined;
        if (previous) playersIn(previous).forEach(notify);
        publish();
        reply({ ok: true });
      });
      socket.on('sketch:draft', payload => {
        const player = member();
        const current = round;
        const drawer = current?.drawers.find(candidate => candidate.player === player);
        if (socket.data.host || !current || current.id !== payload?.roundId || !drawer || drawer.strokes) return;
        if (expireDue() || current.step.phase !== 'drawing') return;
        const now = performance.now();
        // Allow ordinary snapshots to bunch up on Wi-Fi but cap validation per drawer.
        if (!drawer.draftRate || now >= drawer.draftRate.until) drawer.draftRate = { until: now + 1000, count: 0 };
        if (drawer.draftRate.count >= 20) return;
        drawer.draftRate.count++;
        if (!Array.isArray(payload.strokes) || (payload.strokes.length && !validDrawing(payload.strokes, drawer.part.bounds))) return;
        if (!expireDue()) drawer.draft = payload.strokes;
      });
      let rejected: { id: string; retryAfter: number } | undefined;
      socket.on('sketch:submit', (payload, reply) => {
        if (typeof reply !== 'function') return;
        const player = member();
        const current = round;
        const drawer = current?.drawers.find(candidate => candidate.player === player);
        if (socket.data.host || !current || !drawer) return reply(fail('You are not assigned to draw in this round.'));
        if (current.id !== payload?.roundId) return reply(fail('That round is no longer active.'));
        expireDue();
        if (drawer.strokes) return reply({ ok: true }); // A retry never overwrites submitted art.
        if (current.step.phase !== 'drawing') return reply(fail('Drawing has ended.'));
        const now = performance.now();
        if (rejected?.id === current.id && now < rejected.retryAfter) {
          return reply(fail('Please wait a moment and try again.'));
        }
        if (!validDrawing(payload.strokes, drawer.part.bounds)) {
          rejected = { id: current.id, retryAfter: now + 150 };
          return reply(fail('Draw inside the canvas and stay within the drawing limit.'));
        }
        // Check again after validation so a slow request can't advance an expired drawing.
        if (expireDue()) return reply(fail('Drawing has ended.'));
        drawer.strokes = payload.strokes;
        drawer.draft = undefined;
        if (current.drawers.every(drawer => drawer.strokes)) {
          beginGuessing(current, false);
        } else {
          notify(drawer.player);
          publish();
        }
        reply({ ok: true });
      });
      socket.on('sketch:answer', (payload, reply) => {
        if (typeof reply !== 'function') return;
        const current = round;
        if (!current || socket.data.host || member() !== current.guesser) return reply(fail('Only the guesser can answer.'));
        if (current.id !== payload?.roundId) return reply(fail('That round is no longer active.'));
        expireDue();
        if (current.step.phase !== 'guessing') return reply(fail('This round is not accepting answers.'));
        const now = performance.now();
        if (now < current.step.nextAnswerAt) return reply(fail('Please wait a moment before guessing again.'));
        current.step.nextAnswerAt = now + 250;
        const text = payload.text;
        const normalized = typeof text === 'string' && text.length <= MAX_SKETCH_ANSWER ? normalizeSketchAnswer(text) : '';
        if (!normalized) return reply(fail(`Enter an answer of 1–${MAX_SKETCH_ANSWER} characters.`));
        if (expireDue()) return reply(fail('Guessing has ended.'));
        const correct = current.target.answers.has(normalized);
        if (correct) finish(current, 'correct');
        reply({ ok: true, correct });
      });
    },
    watch(socket) { expireDue(); socket.emit('sketch:state', snapshot()); },
    joined(socket, player) {
      expireDue();
      socket.emit('sketch:role', socket.data.host ? null : roleFor(player, true));
      if (round?.step.phase === 'drawing' && round.drawers.some(drawer => drawer.player === player && !drawer.strokes)) publish();
    },
    disconnected(_socket, player) {
      expireDue();
      if (round?.step.phase === 'drawing' && round.drawers.some(drawer => drawer.player === player && !drawer.strokes)) publish();
    },
    canForgetPlayers: () => !round,
    forgetPlayer(id) { game?.lastGuessed.delete(id); },
    dispose() {
      clearRound();
      game = undefined;
    },
  };
}
