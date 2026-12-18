import { SKETCH_TEAMS, sketchOutcomeText, type BattleMember, type BattleScore, type BattleState, type BattleTeamView, type SketchTeam } from '../shared/sketch.js';
import { paintComposite } from './sketch-canvas.js';
import { mountSketchVictory } from './sketch-victory.js';
import { mountSketchCountdown } from './sketch-countdown.js';

export const teamName = (team: SketchTeam) => team === 'red' ? 'Red' : 'Blue';
export const winnerText = ({ red, blue }: BattleScore) => red === blue ? 'Draw' : red > blue ? 'Red wins' : 'Blue wins';
export const scoreText = ({ red, blue }: BattleScore) => `Red ${red} · Blue ${blue}`;

export function mountBattleDisplay(panel: HTMLElement) {
  panel.innerHTML = `
    <div class="battle-live">
    <header class="battle-header">
      <h2 id="battle-title">Team Battle</h2>
      <p class="sketch-clock battle-clock"></p>
    </header>
    <div class="battle-panels">
      ${SKETCH_TEAMS.map(team => `<section class="panel battle-team edge-glow" data-team="${team}" aria-label="${teamName(team)} team">
        <span class="edge-glow-sweep" aria-hidden="true"></span>
        <header class="studio-team-header">
          <h3>${teamName(team)} team <span class="battle-points">0</span></h3>
          <p class="sketch-clock"></p>
        </header>
        <div class="studio-paper">
          <p class="studio-paper-progress" role="status"></p>
          <canvas class="sketch-art" aria-label="${teamName(team)} combined picture" role="img" hidden></canvas>
        </div>
        <div class="studio-team-footer">
          <ul class="studio-team-roster" aria-label="${teamName(team)} team connections"></ul>
          <p class="battle-round"></p>
          <p class="battle-progress" role="status"></p>
        </div>
      </section>`).join('')}
    </div>
    <div class="sketch-actions"><button type="button" class="room-button end-room" id="battle-lobby" hidden>End match</button></div>
    </div>
    <section class="sketch-victory" aria-labelledby="victory-title" hidden></section>`;
  const live = panel.querySelector<HTMLElement>('.battle-live')!;
  const victory = mountSketchVictory(panel.querySelector('.sketch-victory')!);
  const global = mountSketchCountdown(panel.querySelector<HTMLElement>('.battle-clock')!);
  const teams = SKETCH_TEAMS.map(team => {
    const section = panel.querySelector<HTMLElement>(`[data-team="${team}"]`)!;
    const points = section.querySelector('.battle-points')!;
    const roster = section.querySelector<HTMLElement>('.studio-team-roster')!;
    const round = section.querySelector('.battle-round')!;
    const progress = section.querySelector('.battle-progress')!;
    const paperProgress = section.querySelector<HTMLElement>('.studio-paper-progress')!;
    const clock = mountSketchCountdown(section.querySelector<HTMLElement>('.sketch-clock')!);
    const art = section.querySelector('canvas')!;
    let lastArt: string | undefined;
    return {
      team,
      render(view?: BattleTeamView, members: BattleMember[] = []) {
        roster.style.setProperty('--studio-team-size', String(members.length || 1));
        roster.replaceChildren(...members.map(({ nickname, connected }) => {
          const status = connected ? 'Connected' : 'Offline';
          const row = document.createElement('li');
          row.dataset.connected = String(connected);
          row.title = `${nickname} · ${status}`;
          const name = document.createElement('span');
          name.className = 'studio-member-name';
          name.textContent = nickname;
          const state = document.createElement('span');
          state.className = 'studio-member-status';
          state.textContent = status;
          row.append(name, ' ', state);
          return row;
        }));
        points.textContent = String(view?.score ?? 0);
        round.textContent = view ? `Round ${view.number}` + ('guesser' in view ? ` · Guesser: ${view.guesser}` : '') : '';
        clock.set(view?.phase === 'result' ? 'Next round' : view?.phase === 'guessing' ? 'Guessing' : 'Drawing',
          view && 'remainingMs' in view ? view.remainingMs : undefined);
        const picture = view && 'layers' in view ? view : undefined;
        section.toggleAttribute('data-edge-glow', view?.phase === 'guessing');
        paperProgress.hidden = Boolean(picture);
        paperProgress.textContent = view?.phase === 'drawing' ? `${view.submitted} of ${view.total} drawings submitted.`
          + (view.offline ? ` ${view.offline} offline.` : '')
          : view?.phase === 'waiting' ? 'Waiting for at least two teammates to connect.' : '';
        progress.textContent = view?.phase === 'guessing' ? (view.usedDrafts
          ? 'Time’s up. Drafts are in. The guesser is answering.' : 'The guesser is answering on their phone.')
          : view?.phase === 'result' ? `${sketchOutcomeText[view.outcome]}. The answer was ${view.answer} / ${view.answerLt}.` : '';
        art.hidden = !picture;
        if (picture && lastArt !== picture.roundId) paintComposite(art, picture.layers);
        if (!picture && lastArt) art.width = 0;
        lastArt = picture?.roundId;
      },
      offline() { clock.set(''); section.removeAttribute('data-edge-glow'); },
    };
  });

  return {
    button: panel.querySelector<HTMLButtonElement>('#battle-lobby')!,
    render(state: BattleState | undefined) {
      panel.hidden = !state || state.phase === 'lobby';
      const playing = state?.phase === 'playing' ? state : undefined;
      live.hidden = !playing;
      victory(state);
      global.set('Match', playing?.remainingMs);
      for (const team of teams) team.render(playing?.teams[team.team], playing?.roster[team.team]);
    },
    offline() { global.set(''); teams.forEach(team => team.offline()); },
  };
}
