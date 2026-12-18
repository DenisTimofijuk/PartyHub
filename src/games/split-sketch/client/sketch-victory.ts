import { SKETCH_TEAMS, type BattleState } from '../shared/sketch.js';

type Final = Extract<BattleState, { phase: 'finished' }>;

export function mountSketchVictory(stage: HTMLElement) {
  stage.innerHTML = `
    <canvas class="victory-fireworks" aria-hidden="true" hidden></canvas>
    <p class="victory-time" aria-hidden="true">TIME’S UP!</p>
    <header class="victory-heading">
      <svg class="victory-trophy" viewBox="0 0 64 64" aria-hidden="true">
        <path d="M17 15H8v7c0 8 6 13 13 13m26-20h9v7c0 8-6 13-13 13M32 40v10m-12 5h24M16 9h32v10c0 13-6 21-16 21s-16-8-16-21z"
          fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="m32 15 2.4 4.8 5.3.8-3.8 3.8.9 5.3-4.8-2.5-4.8 2.5.9-5.3-3.8-3.8 5.3-.8z" fill="currentColor"/>
      </svg>
      <p class="victory-kicker">Split Sketch <span>·</span> Team Battle</p>
      <h2 id="victory-title" role="status"></h2>
    </header>
    <div class="victory-scores">
      ${SKETCH_TEAMS.map(team => `<section class="victory-card" data-team="${team}" aria-labelledby="victory-${team}">
        <p class="victory-rank"></p>
        <h3 id="victory-${team}">Team ${team === 'red' ? 'Red' : 'Blue'}</h3>
        <p class="victory-points"></p>
        <p class="victory-unit">Correct guesses</p>
        <ul class="victory-names" aria-label="Players"></ul>
      </section>`).join('')}
    </div>`;
  const title = stage.querySelector('#victory-title')!;
  const canvas = stage.querySelector('canvas')!;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let shown: string | undefined;
  let playing: string | undefined;
  let stopFireworks: (() => void) | undefined;

  function stop() {
    stopFireworks?.();
    stopFireworks = undefined;
    stage.classList.remove('victory-animate');
  }

  window.addEventListener('pagehide', stop);
  motion.addEventListener('change', () => { if (motion.matches) stop(); });

  return (state?: BattleState) => {
    const final = state?.phase === 'finished' ? state : undefined;
    stage.hidden = !final;
    if (!final) {
      playing = state?.phase === 'playing' ? state.gameId : undefined;
      shown = undefined;
      stop();
      return;
    }
    if (shown === final.gameId) return;
    shown = final.gameId;
    stop();
    const winner = final.scores.red === final.scores.blue ? 'tie' : final.scores.red > final.scores.blue ? 'red' : 'blue';
    stage.dataset.winner = winner;
    title.textContent = winner === 'tie' ? 'IT’S A TIE!' : winner === 'red' ? 'RED WINS!' : 'BLUE WINS!';
    for (const team of SKETCH_TEAMS) {
      const card = stage.querySelector<HTMLElement>(`[data-team="${team}"]`)!;
      card.classList.toggle('victory-highlight', winner === 'tie' || winner === team);
      card.querySelector('.victory-rank')!.textContent = winner === 'tie' ? 'Tied' : winner === team ? 'Winner' : '';
      card.querySelector('.victory-points')!.textContent = String(final.scores[team]);
      card.querySelector('.victory-names')!.replaceChildren(...final.members[team].map(nickname => {
        const name = document.createElement('li');
        name.textContent = nickname;
        return name;
      }));
    }
    // A reconnect or a late display opening completed results gets a static scoreboard.
    if (playing === final.gameId && !motion.matches) {
      stage.classList.add('victory-animate');
      stopFireworks = celebrate(canvas, winner);
    }
    playing = undefined;
  };
}

function celebrate(canvas: HTMLCanvasElement, winner: 'red' | 'blue' | 'tie') {
  const context = canvas.getContext('2d');
  if (!context) return;
  const ctx = context;
  const colors = winner === 'tie' ? ['#ffafb2', '#afe0ff'] : [winner === 'red' ? '#ffafb2' : '#afe0ff'];
  const gold = '#ffd98a';
  const bursts = [[.16, .21], [.84, .19], [.08, .53], [.92, .48], [.24, .12], [.76, .11],
    [.14, .72], [.87, .70], [.31, .22], [.70, .29]] as const;
  const delay = 1450;
  const duration = 5000;
  const start = performance.now();
  let frame: number;
  let width = 0, height = 0;
  let next = 0;
  let sparks: Array<{ x: number; y: number; vx: number; vy: number; born: number; life: number; color: string }> = [];

  function stop() {
    cancelAnimationFrame(frame);
    sparks = [];
    canvas.hidden = true;
    canvas.width = canvas.height = 0;
  }

  function draw(now: number) {
    const elapsed = now - start - delay;
    if (elapsed >= duration) return stop();
    if (elapsed >= 0) {
      canvas.hidden = false;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (w !== width || h !== height) {
        width = w;
        height = h;
        const scale = Math.min(1.5, window.devicePixelRatio || 1);
        canvas.width = Math.round(w * scale);
        canvas.height = Math.round(h * scale);
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
      }
      ctx.clearRect(0, 0, width, height);
      while (next < bursts.length && elapsed >= next * 350) {
        const [x, y] = bursts[next];
        const color = colors[next % colors.length];
        const born = next++ * 350;
        for (let i = 0; i < 38; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = 42 + Math.random() * Math.min(150, width * .10);
          sparks.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, born,
            life: 760 + Math.random() * 850, color: i % 4 === 0 ? gold : color });
        }
      }
      sparks = sparks.filter(spark => elapsed - spark.born < spark.life);
      for (const spark of sparks) {
        const age = elapsed - spark.born;
        const t = age / 1000;
        const x = spark.x * width + spark.vx * t;
        const y = spark.y * height + spark.vy * t + 47 * t * t;
        ctx.globalAlpha = (1 - age / spark.life) * Math.min(1, (duration - elapsed) / 850);
        ctx.strokeStyle = spark.color;
        ctx.lineWidth = 2.3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - spark.vx * .052, y - (spark.vy + 94 * t) * .052);
        ctx.stroke();
      }
    }
    frame = requestAnimationFrame(draw);
  }
  frame = requestAnimationFrame(draw);
  return stop;
}
