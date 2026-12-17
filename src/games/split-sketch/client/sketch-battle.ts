import { SKETCH_TEAMS, sketchOutcomeText, type BattleScore, type BattleState, type BattleTeamView, type SketchTeam } from '../shared/sketch.js';
import { paintComposite } from './sketch-canvas.js';
import { mountSketchCountdown } from './sketch-countdown.js';

export const teamName = (team: SketchTeam) => team === 'red' ? 'Red' : 'Blue';
export const winnerText = ({ red, blue }: BattleScore) => red === blue ? 'Draw' : red > blue ? 'Red wins' : 'Blue wins';
export const scoreText = ({ red, blue }: BattleScore) => `Red ${red} · Blue ${blue}`;

export function mountBattleDisplay(panel: HTMLElement) {
  panel.innerHTML = `
    <header class="battle-header">
      <h2 id="battle-title">Team Battle</h2>
      <p class="sketch-clock battle-clock"></p>
    </header>
    <p class="sketch-score" id="battle-final" hidden></p>
    <div class="battle-panels">
      ${SKETCH_TEAMS.map(team => `<section class="panel battle-team" data-team="${team}" aria-label="${teamName(team)} team">
        <h3>${teamName(team)} <span class="battle-points">0</span></h3>
        <p class="battle-round"></p>
        <p class="sketch-clock"></p>
        <p class="battle-progress" role="status"></p>
        <canvas class="sketch-art" aria-label="${teamName(team)} combined picture" role="img" hidden></canvas>
      </section>`).join('')}
    </div>
    <div class="sketch-actions"><button type="button" class="room-button end-room" id="battle-lobby" hidden>End match</button></div>`;
  const title = panel.querySelector('#battle-title')!;
  const final = panel.querySelector<HTMLElement>('#battle-final')!;
  const global = mountSketchCountdown(panel.querySelector<HTMLElement>('.battle-clock')!);
  const teams = SKETCH_TEAMS.map(team => {
    const section = panel.querySelector<HTMLElement>(`[data-team="${team}"]`)!;
    const points = section.querySelector('.battle-points')!;
    const round = section.querySelector('.battle-round')!;
    const progress = section.querySelector('.battle-progress')!;
    const clock = mountSketchCountdown(section.querySelector<HTMLElement>('.sketch-clock')!);
    const art = section.querySelector('canvas')!;
    let lastArt: string | undefined;
    return {
      team,
      render(view?: BattleTeamView, total = 0) {
        points.textContent = String(view?.score ?? total);
        round.textContent = view ? `Round ${view.number}` + ('guesser' in view ? ` · Guesser: ${view.guesser}` : '') : '';
        clock.set(view?.phase === 'result' ? 'Next round' : view?.phase === 'guessing' ? 'Guessing' : 'Drawing',
          view && 'remainingMs' in view ? view.remainingMs : undefined);
        if (!view) progress.textContent = '';
        else if (view.phase === 'waiting') progress.textContent = 'Waiting for at least two teammates to connect.';
        else if (view.phase === 'drawing') progress.textContent = `${view.submitted} of ${view.total} drawings submitted.`
          + (view.offline ? ` ${view.offline} offline.` : '');
        else if (view.phase === 'guessing') progress.textContent = view.usedDrafts
          ? 'Time’s up. Drafts are in. The guesser is answering.' : 'The guesser is answering on their phone.';
        else progress.textContent = `${sketchOutcomeText[view.outcome]}. The answer was ${view.answer} / ${view.answerLt}.`;
        const picture = view && 'layers' in view ? view : undefined;
        art.hidden = !picture;
        if (picture && lastArt !== picture.roundId) paintComposite(art, picture.layers);
        if (!picture && lastArt) art.width = 0;
        lastArt = picture?.roundId;
      },
      offline() { clock.set(''); },
    };
  });

  return {
    button: panel.querySelector<HTMLButtonElement>('#battle-lobby')!,
    render(state: BattleState | undefined) {
      panel.hidden = !state || state.phase === 'lobby';
      const playing = state?.phase === 'playing' ? state : undefined;
      const finished = state?.phase === 'finished' ? state : undefined;
      title.textContent = finished ? winnerText(finished.scores) : 'Team Battle';
      final.hidden = !finished;
      final.textContent = finished ? `Final score: ${scoreText(finished.scores)}` : '';
      global.set('Match', playing?.remainingMs);
      for (const team of teams) team.render(playing?.teams[team.team], finished?.scores[team.team]);
    },
    offline() { global.set(''); teams.forEach(team => team.offline()); },
  };
}
