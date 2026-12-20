import { mountTeamVictory } from '../../../client/celebration/team-victory.js';
import './sketch-victory.css';
import type { BattleState } from '../shared/sketch.js';

export function mountSketchVictory(stage: HTMLElement) {
  const update = mountTeamVictory(stage, 'Split Sketch', true);
  return (state?: BattleState) => update(!state || state.phase === 'lobby' ? undefined : { ...state, key: state.gameId });
}
