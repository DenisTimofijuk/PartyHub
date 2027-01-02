import { randomInt, randomUUID } from 'node:crypto';
import type { LobbyPlayer } from '../../../server/lobby.js';
import { MAX_POINTS, MAX_STROKES, MAX_SKETCH_ANSWER, type Bounds, type CompositeLayer,
  type SketchAnswerReply, type SketchReply, type SketchOutcome, type SketchRole, type Strokes } from '../shared/sketch.js';
import { normalizeSketchAnswer, type loadSketchTargets } from './sketch-content.js';

export type Target = ReturnType<typeof loadSketchTargets>[number];
type Drawer = { player: LobbyPlayer; part: Target['parts'][number]; strokes?: Strokes; draft?: Strokes; draftRate?: { until: number; count: number } };
type Step = { phase: 'drawing'; due: number }
  | { phase: 'guessing'; due: number; layers: CompositeLayer[]; usedDrafts: boolean; nextAnswerAt: number; pausedMs?: number }
  | { phase: 'result'; outcome: SketchOutcome; layers: CompositeLayer[]; due: number };

export const fail = (message: string): Extract<SketchReply, { ok: false }> => ({ ok: false, message });
export const remaining = (due: number) => Math.max(0, Math.ceil(due - performance.now()));
export type SketchDurations = {
  drawing: number; guessing: number; result?: number; battle?: number;
};

export function shuffle<T>(values: T[]) {
  for (let i = values.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}

function validDrawing(value: unknown, [x, y, width, height]: Bounds): value is Strokes {
  if (!Array.isArray(value) || !value.length || value.length > MAX_STROKES) return false;
  let points = 0;
  return value.every(stroke => Array.isArray(stroke) && stroke.length > 0
    && (points += stroke.length) <= MAX_POINTS
    && stroke.every(point => Array.isArray(point) && point.length === 2
      && Number.isFinite(point[0]) && Number.isFinite(point[1])
      && point[0] >= x && point[0] <= x + width && point[1] >= y && point[1] <= y + height));
}

// A lane is one team's rotation, score and round. The room schedules all deadlines.
export function createSketchLane(connected: (player: LobbyPlayer) => boolean, durations: SketchDurations) {
  const lastGuessed = new Map<string, number>();
  const seen = new Set<Target>();
  let lastTarget: Target | undefined;
  let counted = 0;
  let score = 0;
  let round: { id: string; target: Target; guesser: LobbyPlayer; drawers: Drawer[]; step: Step } | undefined;

  function start(players: LobbyPlayer[], targets: Target[]) {
    const eligible = players.filter(connected);
    if (eligible.length < 2) return false;
    const candidates = targets.filter(target => target.parts.length >= players.length - 1);
    const unused = candidates.filter(target => !seen.has(target));
    const notLast = candidates.filter(target => target !== lastTarget);
    const pool = unused.length ? unused : notLast.length ? notLast : candidates;
    if (!pool.length) return false;
    const target = pool[randomInt(pool.length)];
    // Least recently completed turn wins, using the stable roster for ties.
    const guesser = eligible.reduce((oldest, player) =>
      (lastGuessed.get(player.id) ?? 0) < (lastGuessed.get(oldest.id) ?? 0) ? player : oldest);
    const parts = shuffle([...target.parts].sort((a, b) => b.weight - a.weight).slice(0, players.length - 1));
    round = {
      id: randomUUID(), target, guesser,
      drawers: players.filter(player => player !== guesser).map((player, index) => ({ player, part: parts[index] })),
      step: { phase: 'drawing', due: performance.now() + durations.drawing },
    };
    return true;
  }

  const participants = () => round ? [round.guesser, ...round.drawers.map(({ player }) => player)] : [];
  function view(limit = Infinity) {
    if (!round) return undefined;
    const { id, guesser, drawers, step, target } = round;
    const base = { roundId: id, guesser: guesser.nickname, score, number: counted + (step.phase === 'result' ? 0 : 1) };
    const time = { remainingMs: step.phase === 'guessing' && step.pausedMs !== undefined ? Math.min(step.pausedMs, remaining(limit)) : remaining(Math.min(step.due, limit)) };
    if (step.phase === 'result') {
      return { ...base, ...time, phase: step.phase, outcome: step.outcome, answer: target.name, answerLt: target.nameLt, layers: step.layers };
    }
    if (step.phase === 'guessing') return { ...base, ...time, phase: step.phase, layers: step.layers, usedDrafts: step.usedDrafts, ...(step.pausedMs === undefined ? {} : { paused: true }) };
    return {
      ...base, ...time, phase: step.phase, total: drawers.length,
      submitted: drawers.filter(drawer => drawer.strokes).length,
      offline: drawers.filter(drawer => !drawer.strokes && !connected(drawer.player)).length,
    };
  }

  function roleFor(player: LobbyPlayer, gameId: string, restoreDraft = false, limit = Infinity, totalRounds?: number): SketchRole | null {
    if (!round) return null;
    const { id, guesser, target, drawers, step } = round;
    const drawer = drawers.find(candidate => candidate.player === player);
    if (player !== guesser && !drawer) return null;
    if (step.phase === 'result') {
      return { gameId, number: counted, score, ...(totalRounds === undefined ? {} : { totalRounds }),
        role: 'result', roundId: id, outcome: step.outcome, answer: target.name, answerLt: target.nameLt };
    }
    const paused = step.phase === 'guessing' && step.pausedMs !== undefined;
    const remainingMs = paused ? Math.min(step.pausedMs!, remaining(limit)) : remaining(Math.min(step.due, limit));
    if (player === guesser) return { role: 'guesser', roundId: id, phase: step.phase, remainingMs, ...(paused ? { paused } : {}) };
    if (step.phase === 'guessing') return { role: 'drawer-waiting', roundId: id, ...(paused ? { paused } : {}) };
    return {
      role: 'drawer', roundId: id, remainingMs, target: target.name, targetLt: target.nameLt,
      component: drawer!.part.label, componentLt: drawer!.part.labelLt,
      bounds: drawer!.part.bounds, anchors: drawer!.part.anchors,
      submitted: Boolean(drawer!.strokes),
      ...(restoreDraft && !drawer!.strokes ? { draft: drawer!.draft } : {}),
    };
  }

  function updatePresence() {
    const step = round?.step;
    if (!round || step?.phase !== 'guessing') return false;
    const now = performance.now();
    if (!connected(round.guesser) && step.pausedMs === undefined && now < step.due) {
      step.pausedMs = step.due - now;
      step.due = Infinity;
      return true;
    }
    if (connected(round.guesser) && step.pausedMs !== undefined) {
      step.due = now + step.pausedMs;
      step.pausedMs = undefined;
      return true;
    }
    return false;
  }

  function reveal(usedDrafts: boolean) {
    const current = round!;
    seen.add(current.target);
    lastTarget = current.target;
    const replaced = new Map(current.drawers.map(drawer => {
      const strokes = drawer.strokes ?? drawer.draft ?? [];
      drawer.draft = undefined;
      return [drawer.part.id, strokes] as const;
    }));
    const layers = current.target.parts.map(part => {
      const strokes = replaced.get(part.id);
      return strokes ? { strokes } : { paths: part.paths };
    });
    current.step = { phase: 'guessing', due: performance.now() + durations.guessing, layers, usedDrafts, nextAnswerAt: 0 };
    updatePresence();
  }

  function finish(outcome: SketchOutcome, resultMs: number) {
    const current = round!;
    if (current.step.phase !== 'guessing') return;
    current.step = { phase: 'result', outcome, layers: current.step.layers, due: performance.now() + resultMs };
    if (outcome === 'correct') score++;
    lastGuessed.set(current.guesser.id, ++counted);
  }

  function draft(player: LobbyPlayer | undefined, id: unknown, strokes: unknown, live: () => boolean) {
    if (!round || round.id !== id || round.step.phase !== 'drawing') return;
    const drawer = round.drawers.find(candidate => candidate.player === player);
    if (!drawer || drawer.strokes) return;
    const now = performance.now();
    // Allow ordinary snapshots to bunch up on Wi-Fi but cap validation per drawer.
    if (!drawer.draftRate || now >= drawer.draftRate.until) drawer.draftRate = { until: now + 1000, count: 0 };
    if (drawer.draftRate.count >= 20) return;
    drawer.draftRate.count++;
    if (!Array.isArray(strokes) || (strokes.length && !validDrawing(strokes, drawer.part.bounds))) return;
    if (live()) drawer.draft = strokes;
  }

  function submit(player: LobbyPlayer | undefined, id: unknown, strokes: unknown, live: () => boolean,
    throttle: (invalid: boolean) => boolean): SketchReply {
    const drawer = round?.drawers.find(candidate => candidate.player === player);
    if (!round || !drawer) return fail('You are not assigned to draw in this round.');
    if (round.id !== id) return fail('That round is no longer active.');
    if (drawer.strokes) return { ok: true }; // A retry never overwrites submitted art.
    if (round.step.phase !== 'drawing') return fail('Drawing has ended.');
    if (throttle(false)) return fail('Please wait a moment and try again.');
    if (!validDrawing(strokes, drawer.part.bounds)) {
      throttle(true);
      return fail('Draw inside the canvas and stay within the drawing limit.');
    }
    if (!live()) return fail('Drawing has ended.');
    drawer.strokes = strokes;
    drawer.draft = undefined;
    if (round!.drawers.every(drawer => drawer.strokes)) reveal(false);
    return { ok: true };
  }

  function answer(player: LobbyPlayer | undefined, id: unknown, text: unknown, live: () => boolean, resultMs: number): SketchAnswerReply {
    if (!round || player !== round.guesser) return fail('Only the guesser can answer.');
    if (round.id !== id) return fail('That round is no longer active.');
    if (round.step.phase !== 'guessing') return fail('This round is not accepting answers.');
    const now = performance.now();
    if (now < round.step.nextAnswerAt) return fail('Please wait a moment before guessing again.');
    round.step.nextAnswerAt = now + 250;
    const normalized = typeof text === 'string' && text.length <= MAX_SKETCH_ANSWER ? normalizeSketchAnswer(text) : '';
    if (!normalized) return fail(`Enter an answer of 1–${MAX_SKETCH_ANSWER} characters.`);
    const correct = round.target.answers.has(normalized);
    if (!live()) return fail('Guessing has ended.');
    if (correct) finish('correct', resultMs);
    return { ok: true, correct };
  }

  return { start, view, roleFor, participants, draft, submit, answer, reveal, finish, updatePresence,
    drawingPresence: (player: LobbyPlayer) => round?.step.phase === 'drawing'
      && round.drawers.some(drawer => drawer.player === player && !drawer.strokes),
    clear: () => { round = undefined; },
    forget: (id: string) => lastGuessed.delete(id),
    get round() { return round; },
    get score() { return score; },
    get counted() { return counted; },
  };
}

export type SketchLane = ReturnType<typeof createSketchLane>;
