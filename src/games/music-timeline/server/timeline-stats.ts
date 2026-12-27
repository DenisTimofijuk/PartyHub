import type { TimelineAwardKind, TimelineState, TimelineSummary } from '../shared/timeline.js';

export type TimelineAttempt = {
  playerId: string;
  outcome: NonNullable<TimelineState['result']>['outcome'];
  seconds: number;
  replays: number;
  yearsOff: number | null;
};

// Distance to the nearest boundary of the chosen interval, including open-ended gaps.
export function placementDistance(cards: readonly { year: number }[], year: number, gap: number) {
  return Math.max(0, (cards[gap - 1]?.year ?? year) - year, year - (cards[gap]?.year ?? year));
}

export function summarizeTimeline(ids: string[], attempts: TimelineAttempt[]): TimelineSummary {
  const players = ids.map(id => {
    const own = attempts.filter(a => a.playerId === id);
    const correct = own.filter(a => a.outcome === 'correct');
    const misses = own.flatMap(a => a.yearsOff !== null && a.yearsOff > 0 ? [a.yearsOff] : []);
    let streak = 0, longest = 0, comeback = 0, missed = false;
    for (const a of own) {
      if (a.outcome === 'correct') {
        longest = Math.max(longest, ++streak);
        if (missed) comeback = Math.max(comeback, streak);
      } else { streak = 0; missed = true; }
    }
    const score = { id, correct: correct.length, wrong: own.filter(a => a.outcome === 'wrong').length, timeout: own.filter(a => a.outcome === 'timeout').length };
    const metrics: Record<TimelineAwardKind, number | null> = {
      fastest: correct.length ? Math.min(...correct.map(a => a.seconds)) : null,
      furthest: misses.length ? Math.max(...misses) : null,
      accuracy: correct.length && own.length >= 2 ? Math.round(correct.length / own.length * 100) : null,
      streak: longest >= 2 ? longest : null,
      replays: own.reduce((sum, a) => sum + a.replays, 0) || null,
      closest: misses.length ? Math.min(...misses) : null,
      comeback: comeback >= 2 ? comeback : null,
      thinking: own.length ? Math.round(own.reduce((sum, a) => sum + a.seconds, 0)) : null,
    };
    return { score, metrics };
  });
  const awards: TimelineSummary['awards'] = [];
  // Prioritize contrasting feats; other earned categories fill the remaining slots.
  const order: TimelineAwardKind[] = ['fastest','furthest','accuracy','streak','replays','comeback','closest','thinking'];
  for (const kind of order) {
    const candidates = players.flatMap(p => p.metrics[kind] === null ? [] : [{ id: p.score.id, value: p.metrics[kind]! }]);
    if (!candidates.length) continue;
    const value = (kind === 'fastest' || kind === 'closest' ? Math.min : Math.max)(...candidates.map(p => p.value));
    if (kind === 'closest' && awards.some(a => a.kind === 'furthest' && a.value === value)) continue;
    if (kind === 'comeback' && awards.some(a => a.kind === 'streak' && a.value === value && candidates.filter(p => p.value === value).every(p => a.playerIds.includes(p.id)))) continue;
    awards.push({ kind, value, playerIds: candidates.filter(p => p.value === value).map(p => p.id) });
    if (awards.length === 6) break;
  }
  return { scores: players.map(p => p.score), awards };
}
