import { countUp, startFireworks } from './effects.js';
import { libraryDisplayFont, loadLibraryFonts } from '../library-fonts.js';
import trophy from './trophy.svg?url';
import meeple from './meeple.svg?url';
import './accents.css';
import './team-victory.css';

const teams = ['red', 'blue'] as const;
type Team = typeof teams[number];
type Celebration = { key: string | number } & ({ phase: 'playing' } | {
  phase: 'finished'; scores: Record<Team, number>; members: Record<Team, string[]>;
});

const revealMs = 1650;
const palettes = {
  red: ['#ff829a'],
  blue: ['#91cfff'],
  tie: ['#ff829a', '#91cfff'],
} as const;

export function mountTeamVictory(stage: HTMLElement, gameName: string, useLibraryRoom = false) {
  stage.classList.add('team-victory');
  stage.innerHTML = `
    <canvas class="victory-fireworks" aria-hidden="true" hidden></canvas>
    <p class="victory-time" aria-hidden="true">LAIKAS BAIGĖSI!</p>
    <div class="victory-content">
      <header class="victory-heading">
        <div class="victory-prize" aria-hidden="true">
          <span class="victory-sparkle"></span>
          <img class="celebration-trophy" src="${trophy}" alt="" width="220" height="202">
          <span class="victory-sparkle"></span>
        </div>
        <p class="victory-kicker"><span class="victory-game-name"></span> <span>·</span> Komandų kova</p>
        <h2 id="victory-title" aria-live="polite"></h2>
        <svg class="victory-underline" viewBox="0 0 360 28" aria-hidden="true">
          <path d="M7 6Q179 36 353 6" fill="none" stroke="#dc882b" stroke-width="8" stroke-linecap="round"/>
          <path d="M7 3Q179 33 353 3" fill="none" stroke="#ffda59" stroke-width="5" stroke-linecap="round"/>
          <path d="M35 7Q178 29 325 7" fill="none" stroke="#fff1a7" stroke-width="1.5" stroke-linecap="round"/>
        </svg>
      </header>
      <div class="victory-plinth">
        <div class="victory-scores">
          ${teams.map(team => `<section class="victory-card edge-glow" data-team="${team}" aria-labelledby="victory-${team}">
            <span class="edge-glow-sweep" aria-hidden="true"></span>
            <div class="victory-rank"><span class="celebration-ribbon"></span></div>
            <h3 id="victory-${team}">${team === 'red' ? 'Raudoni / Red' : 'Mėlyni / Blue'}</h3>
            <p class="victory-points"><span aria-hidden="true"></span><span class="victory-final-score"></span></p>
            <p class="victory-unit">Teisingi spėjimai / Correct</p>
            <ul class="victory-names" aria-label="Players"></ul>
          </section>`).join('')}
        </div>
        <div class="victory-platform" aria-hidden="true"></div>
        <img class="victory-meeple" src="${meeple}" alt="" width="120" height="126">
        <img class="victory-meeple" src="${meeple}" alt="" width="120" height="126">
      </div>
    </div>`;
  // Use the Library's existing theme only while displaying the victory scene.
  stage.querySelector('.victory-game-name')!.textContent = gameName;
  const room = useLibraryRoom ? stage.closest('main') : null;
  const title = stage.querySelector('#victory-title')!;
  const canvas = stage.querySelector('canvas')!;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const cards = teams.map(team => {
    const card = stage.querySelector<HTMLElement>(`[data-team="${team}"]`)!;
    return {
      team, card,
      rank: card.querySelector<HTMLElement>('.victory-rank')!,
      ribbon: card.querySelector('.celebration-ribbon')!,
      points: card.querySelector<HTMLElement>('.victory-points [aria-hidden]')!,
      finalScore: card.querySelector('.victory-final-score')!,
      names: card.querySelector('.victory-names')!,
    };
  });

  // Preload while the game is still in progress. Never swap in a font after the result is visible.
  let fontReady = false;
  void loadLibraryFonts(libraryDisplayFont).then(([ready]) => { fontReady = ready; });
  let shown: Celebration['key'] | undefined;
  let playing: Celebration['key'] | undefined;
  let winner: keyof typeof palettes = 'tie';
  let reveal: number | undefined;
  let stopScores: Array<() => void> = [];
  let stopFireworks: (() => void) | undefined;

  function illuminate() {
    for (const { team, card } of cards) card.toggleAttribute('data-edge-glow', winner === 'tie' || winner === team);
  }

  function stop() {
    window.clearTimeout(reveal);
    stopScores.forEach(finish => finish());
    stopScores = [];
    stopFireworks?.();
    stopFireworks = undefined;
    stage.classList.remove('victory-animate', 'victory-ambient');
  }

  function celebrate(delay = 0, intro = false) {
    if (motion.matches) return;
    stage.classList.add('victory-ambient');
    stopFireworks = startFireworks(canvas, palettes[winner], delay, intro);
  }

  window.addEventListener('pagehide', stop);
  window.addEventListener('pageshow', event => {
    if (event.persisted && shown) { illuminate(); celebrate(); }
  });
  motion.addEventListener('change', () => {
    stop();
    if (shown) { illuminate(); celebrate(); }
  });

  return (state?: Celebration) => {
    const final = state?.phase === 'finished' ? state : undefined;
    stage.hidden = !final;
    room?.classList.toggle('library-room', Boolean(final));
    if (!final) {
      playing = state?.phase === 'playing' ? state.key : undefined;
      shown = undefined;
      stop();
      return;
    }
    if (shown === final.key) return;
    stop();
    shown = final.key;
    winner = final.scores.red === final.scores.blue ? 'tie' : final.scores.red > final.scores.blue ? 'red' : 'blue';
    stage.dataset.winner = winner;
    stage.classList.toggle('victory-font-ready', fontReady);
    title.textContent = winner === 'tie' ? 'LYGIOSIOS!' : winner === 'red' ? 'RAUDONI LAIMĖJO!' : 'MĖLYNI LAIMĖJO!';
    const intro = playing === final.key && !motion.matches;
    for (const { team, card, rank, ribbon, points, finalScore, names } of cards) {
      const highlighted = winner === 'tie' || winner === team;
      card.classList.toggle('victory-highlight', highlighted);
      card.removeAttribute('data-edge-glow');
      rank.hidden = !highlighted;
      ribbon.textContent = winner === 'tie' ? 'Lygiosios' : 'Laimėtojai';
      const score = final.scores[team];
      finalScore.textContent = String(score);
      if (intro) stopScores.push(countUp(points, score, 910, 770));
      else points.textContent = String(score);
      names.replaceChildren(...final.members[team].map(nickname => {
        const name = document.createElement('li');
        name.textContent = nickname;
        return name;
      }));
    }
    // A display opening completed results skips the intro, not the ambient celebration.
    if (intro) {
      stage.classList.add('victory-animate');
      reveal = window.setTimeout(illuminate, revealMs);
    } else illuminate();
    celebrate(intro ? revealMs + 260 : 0, intro);
    playing = undefined;
  };
}
