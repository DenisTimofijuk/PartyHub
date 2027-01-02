import { SKETCH_TEAMS, sketchOutcomeText, type BattleMember, type BattleScore, type BattleState, type BattleTeamView, type SketchTeam } from '../shared/sketch.js';
import { paintComposite } from './sketch-canvas.js';
import { mountSketchVictory } from './sketch-victory.js';
import { mountSketchCountdown } from './sketch-countdown.js';

export const teamName = (team: SketchTeam) => team === 'red' ? 'Raudoni / Red' : 'Mėlyni / Blue';
export const winnerText = ({ red, blue }: BattleScore) => red === blue ? 'Lygiosios / Tie' : red > blue ? 'Raudoni laimėjo / Red wins' : 'Mėlyni laimėjo / Blue wins';
export const scoreText = ({ red, blue }: BattleScore) => `Raudoni ${red} · Mėlyni ${blue}`;

const laurel = `<svg viewBox="0 0 24 48" aria-hidden="true">
  <path d="M22 46C9 42 5 31 7 11" fill="none" stroke="currentColor" stroke-width="1.5"/>
  <path fill="currentColor" d="M7 15C3 10 5 4 11 1c0 6-1 10-4 14Zm-1 8C1 20 0 16 1 11c5 2 7 6 5 12Zm1 3c0-6 2-10 7-13 1 6-2 10-7 13Zm2 9c-6-2-8-5-9-10 5 1 8 4 9 10Zm3 1c-1-6 0-10 4-13 2 5 1 10-4 13Zm5 7C7 43 4 39 3 35c6 0 11 4 14 8Zm0-3c-1-5 0-8 3-11 2 4 1 8-3 11Z"/>
</svg>`;
const people = `<svg viewBox="0 0 32 28" aria-hidden="true" fill="currentColor">
  <circle cx="10" cy="7" r="4.3"/><circle cx="23" cy="8" r="3.6"/>
  <path d="M1 25v-3a9 9 0 0 1 18 0v3H1Zm20 0v-3a11 11 0 0 0-2-6 7.4 7.4 0 0 1 12 6v3H21Z"/>
</svg>`;
const timeIcon = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2">
  <circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;
const phaseNames = { drawing: 'Piešia / Drawing', guessing: 'Spėja / Guessing', waiting: 'Laukia / Waiting', result: 'Kitas raundas / Next' } as const;

export function mountBattleDisplay(panel: HTMLElement, roomCode: string) {
  panel.innerHTML = `
    <div class="battle-live">
    <header class="battle-header">
      <div class="studio-battle-brand">
        <a class="brand" href="/">Party<span>Hub</span></a>
        <h1 class="studio-title library-chalk">Split Sketch</h1>
      </div>
      <div class="studio-match-plaque">
        <div class="studio-match-room"><span>Room code</span><strong>${roomCode}</strong></div>
        <p class="sketch-clock battle-clock" role="timer" aria-label="Match time remaining"></p>
        <h2 id="battle-title">${laurel}<span>Komandų kova / Team Battle</span>${laurel}</h2>
      </div>
      <div class="studio-battle-nav"></div>
    </header>
    <div class="battle-panels">
      ${SKETCH_TEAMS.map(team => `<section class="panel battle-team edge-glow" data-team="${team}" aria-label="${teamName(team)} team">
        <span class="edge-glow-sweep" aria-hidden="true"></span>
        <header class="studio-team-header">
          <h3>${people}<span>${teamName(team)} team</span><strong class="battle-points">0</strong></h3>
          <div class="studio-team-timing">
            <span class="studio-team-phase"></span>
            <span class="studio-team-clock">${timeIcon}<span class="sketch-clock" role="timer" aria-label="${teamName(team)} phase time remaining"></span></span>
          </div>
        </header>
        <div class="studio-paper">
          <div class="studio-paper-wait">
            <p class="studio-paper-progress" role="status"></p>
            <div class="studio-progress-dots" aria-hidden="true"></div>
            <p class="studio-paper-offline" hidden></p>
          </div>
          <canvas class="sketch-art" aria-label="${teamName(team)} combined picture" role="img" hidden></canvas>
        </div>
        <div class="studio-team-footer">
          <ul class="studio-team-roster" aria-label="${teamName(team)} team connections"></ul>
          <p class="battle-round"></p>
          <p class="battle-progress" role="status"></p>
        </div>
      </section>`).join('')}
    </div>
    <div class="sketch-actions"><button type="button" class="room-button end-room" id="battle-lobby" hidden>Baigti / End match</button></div>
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
    const paperWait = section.querySelector<HTMLElement>('.studio-paper-wait')!;
    const paperProgress = section.querySelector('.studio-paper-progress')!;
    const dots = section.querySelector<HTMLElement>('.studio-progress-dots')!;
    const paperOffline = section.querySelector<HTMLElement>('.studio-paper-offline')!;
    const phase = section.querySelector('.studio-team-phase')!;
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
        round.textContent = view ? `Raundas ${view.number}` + ('guesser' in view ? ` · Spėjikas: ${view.guesser}` : '') : '';
        phase.textContent = view?.phase === 'guessing' && view.paused ? '⏸ Laukiama / Paused' : view ? phaseNames[view.phase] : '';
        clock.set('', view && 'remainingMs' in view ? view.remainingMs : undefined, view?.phase === 'guessing' && view.paused);
        const picture = view && 'layers' in view ? view : undefined;
        section.toggleAttribute('data-edge-glow', view?.phase === 'guessing' && !view.paused);
        const drawing = view?.phase === 'drawing' ? view : undefined;
        paperWait.hidden = Boolean(picture);
        paperProgress.textContent = drawing ? `${drawing.submitted}/${drawing.total} pateikta`
          : view?.phase === 'waiting' ? 'Reikia 2 prisijungusių / Need 2 teammates.' : '';
        const submitted = drawing?.submitted ?? 0;
        dots.hidden = !drawing;
        dots.replaceChildren(...Array.from({ length: drawing?.total ?? 0 }, (_, i) => {
          const dot = document.createElement('span');
          dot.toggleAttribute('data-submitted', i < submitted);
          return dot;
        }));
        paperOffline.hidden = !drawing?.offline;
        paperOffline.textContent = drawing?.offline ? `${drawing.offline} offline` : '';
        progress.textContent = view?.phase === 'guessing' ? (view.usedDrafts
          ? 'Laikas baigėsi. Spėjama / Time’s up. Guessing.' : 'Spėjikas atsakinėja / Guessing.')
          : view?.phase === 'result' ? `${sketchOutcomeText[view.outcome]}. Atsakymas / Answer: ${view.answerLt} / ${view.answer}.` : '';
        art.hidden = !picture;
        if (picture && lastArt !== picture.roundId) paintComposite(art, picture.layers);
        if (!picture && lastArt) art.width = 0;
        lastArt = picture?.roundId;
      },
      offline() { clock.set(''); section.removeAttribute('data-edge-glow'); },
    };
  });

  return {
    header: panel.querySelector<HTMLElement>('.studio-battle-nav')!,
    button: panel.querySelector<HTMLButtonElement>('#battle-lobby')!,
    render(state: BattleState | undefined) {
      panel.hidden = !state || state.phase === 'lobby';
      const playing = state?.phase === 'playing' ? state : undefined;
      live.hidden = !playing;
      victory(state);
      global.set('', playing?.remainingMs);
      for (const team of teams) team.render(playing?.teams[team.team], playing?.roster[team.team]);
    },
    offline() { global.set(''); teams.forEach(team => team.offline()); },
  };
}
