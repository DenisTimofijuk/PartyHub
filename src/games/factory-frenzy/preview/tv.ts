import { header, preview, reveal } from './common.js';
import { board, facing, roster, type Robot } from './fixture.js';
import { robotGraphic, robotIcon } from './robot-art.js';

// Independent public snapshots for inspecting the HUD, not a simulator or
// a proposed turn order. No other robot's programmed card is rendered.
type Cell = readonly [number, number];
type Sample = {
  robot: Robot; action: string; phase: string; step: number; consequence: string;
  kind: 'move' | 'belt' | 'impact' | 'recovery';
  from?: Cell; to?: Cell; next?: number; affected?: Robot; done: readonly string[];
};
const samples: readonly Sample[] = [
  { robot: roster[3], action: 'Forward 1', phase: 'Movement', step: 2,
    consequence: 'Checkpoint 2 reached · Next 3', kind: 'move', from: [4, 4], to: [4, 5], next: 3, done: ['01', '02'] },
  { robot: roster[4], action: 'Conveyor east', phase: 'Factory machinery', step: 2,
    consequence: 'Belt carries Rivet one tile east', kind: 'belt', from: [7, 5], to: [8, 5], done: ['01', '02', '03', '04'] },
  { robot: roster[0], action: 'Forward 1', phase: 'Impact', step: 3,
    consequence: 'Blocked by Weld · Bolt stays put', kind: 'impact', affected: roster[1], done: [] },
  { robot: roster[5], action: 'Recovery', phase: 'Recovery', step: 4,
    consequence: 'Crank returns to a recovery point', kind: 'recovery', to: [2, 7], done: ['01', '02', '03', '04', '05'] },
];
const publicBadges: Readonly<Record<string, string>> = { '01': 'Worn', '05': 'Shield on', '06': 'Anchor' };
const fixedStepCount = 5;
const tile = 100;
const cell = (x: number, y: number, art: string) => `<g transform="translate(${x * tile} ${y * tile})">${art}</g>`;
const belt = (angle: number) => `<g transform="rotate(${angle} 50 50)">
  <rect x="15" y="4" width="70" height="92" rx="7" fill="#173f45" stroke="#76a7a5" stroke-width="3"/>
  <path d="M22 22h56m-56 17h56m-56 20h56m-56 19h56" stroke="#5b8d92" stroke-width="4" opacity=".55"/>
  <path d="m31 54 19-16 19 16m-38 17 19-16 19 16" stroke="#bcebe0" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
</g>`;
const turntable = `<circle cx="50" cy="50" r="37" fill="#483655" stroke="#a285a9" stroke-width="3"/>
  <circle cx="50" cy="50" r="30" fill="#725378" stroke="#bea3c6" stroke-dasharray="3 7" stroke-width="2"/>
  <path d="M70 46a21 21 0 1 0-5 19m6-36 1 18-17-1" fill="none" stroke="#f6dbf4" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
const pit = `<rect x="8" y="8" width="84" height="84" rx="7" fill="url(#hazard)"/>
  <rect x="16" y="16" width="68" height="68" rx="4" fill="url(#pit)" stroke="#181624" stroke-width="4"/>
  <path d="m38 42 12 10 12-10m-24 13 12 10 12-10" fill="none" stroke="#a19aaf" stroke-width="4" stroke-linecap="round"/>`;
const objective = (number: number) => `<circle cx="50" cy="50" r="41" fill="#261b2e" stroke="#ffdc83" stroke-width="2" stroke-dasharray="4 5"/>
  <path d="M27 36l23-13 23 13v28L50 77 27 64z" fill="url(#brass)" stroke="#fff1b1" stroke-width="3"/>
  <text x="50" y="51" dominant-baseline="central" text-anchor="middle" fill="#26152b" font-size="37" font-weight="1000">${number}</text>`;
const frame = `<svg id="factory-board" viewBox="0 0 ${tile * board.width} ${tile * board.height}" role="img" aria-labelledby="board-title board-description">
  <title id="board-title">Foundry floor</title>
  <desc id="board-description">Sample 12 by 10 factory. Three numbered checkpoints, with walls, pits, belts and turntables.
  ${roster.map(r => `${r.name}, robot ${r.id}, column ${r.x + 1}, row ${r.y + 1}, facing ${facing[r.front].label}, next checkpoint ${r.next}.`).join(' ')}</desc>
  <defs>
    <pattern id="floor" width="200" height="200" patternUnits="userSpaceOnUse">
      <path d="M0 0h200v200H0z" fill="#303345"/>
      <path d="M0 0h100v100H0zm100 100h100v100H100z" fill="#353849"/>
      <path d="M0 0h200v200H0zM100 0v200M0 100h200" fill="none" stroke="#53566b" stroke-width="1.7"/>
      <path d="M7 8h6m94 0h6M7 108h6m94 0h6" stroke="#777b92" stroke-width="2" stroke-linecap="round" opacity=".48"/>
      <path d="M87 92h6m94 0h6M87 192h6m94 0h6" stroke="#171827" stroke-width="2" stroke-linecap="round"/>
    </pattern>
    <pattern id="hazard" width="18" height="18" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <path d="M0 0h18v18H0z" fill="#4a3641"/><path d="M0 0h9v18H0z" fill="#d0a15b"/>
    </pattern>
    <radialGradient id="pit"><stop stop-color="#292234"/><stop offset="1" stop-color="#110f1b"/></radialGradient>
    <linearGradient id="brass" x2="0" y2="1"><stop stop-color="#fff3a4"/><stop offset="1" stop-color="#eaaa37"/></linearGradient>
    <marker id="event-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="#ffe185"/></marker>
  </defs>
  <path d="M0 0h1200v1000H0z" fill="url(#floor)"/>
  ${board.belts.map(([x, y, angle]) => cell(x, y, belt(angle))).join('')}
  ${board.pits.map(([x, y]) => cell(x, y, pit)).join('')}
  ${board.turntables.map(([x, y]) => cell(x, y, turntable)).join('')}
  ${board.objectives.map(([x, y], i) => cell(x, y, objective(i + 1))).join('')}
  ${board.walls.map(([x, y, endX, endY]) => {
    const path = `M${x * tile} ${y * tile}L${endX * tile} ${endY * tile}`;
    return `<path d="${path}" stroke="#171523" stroke-width="17" stroke-linecap="round"/>
      <path d="${path}" stroke="#a4a8ba" stroke-width="10" stroke-linecap="round"/>
      <path d="${path}" stroke="#e1dfeb" stroke-width="2" stroke-dasharray="13 8"/>`;
  }).join('')}
  <g id="event-map" aria-hidden="true"></g>
  ${roster.map(robot => `<g data-robot="${robot.id}" transform="translate(${robot.x * tile} ${robot.y * tile})">
    <rect class="active-robot" x="3" y="3" width="94" height="94" rx="12" fill="#ffc85b28" stroke="#fff18b" stroke-width="5"/>
    ${robotGraphic(robot)}
    <g class="occupied-cue" aria-hidden="true"></g>
  </g>`).join('')}
  <g id="impact-map" aria-hidden="true"></g>
</svg>`;

preview.innerHTML = header('Shared screen', `
  <a class="button" href="./phone.html">Phone preview</a>
  <button type="button" id="reset">Reset</button>
  <button type="button" id="next-sample" disabled>Next example</button>
  <button class="gold" type="button" id="toggle" aria-pressed="false">Show execution</button>`) + `
  <div class="tv-layout">
    <figure class="floor-frame" aria-label="Factory board">${frame}</figure>
    <aside class="tv-sidebar" aria-label="Round and robot status">
      <section class="panel stage" aria-labelledby="stage-title" aria-live="polite">
        <div class="phase-heading"><p class="eyebrow" id="stage-caption"></p><span class="sample-tag" id="sample-count"></span></div>
        <div class="phase-metrics">
          <div class="phase-clock"><span id="clock-label"></span><strong id="phase-clock"></strong></div>
          <div class="stage-main"><h2 id="stage-title"></h2><p id="stage-detail"></p></div>
        </div>
        <div class="stage-progress"><span id="progress-label"></span><div id="step-progress" aria-hidden="true"></div></div>
      </section>
      <section class="panel manifest" aria-labelledby="manifest-title">
        <h2 id="manifest-title">Robot manifest</h2>
        <p class="manifest-key">WHITE ARROW = FRONT <span>· PUBLIC STATUS SAMPLES</span></p>
        <ul class="robot-list">${roster.map(robot => `
          <li data-seat="${robot.id}" style="--robot-color:${robot.color}">
            ${robotIcon(robot)}
            <div class="robot-label"><strong>${robot.name}</strong><div class="robot-meta"><span>${facing[robot.front].arrow} ${facing[robot.front].label}</span>${publicBadges[robot.id] ? `<span class="public-badge">${publicBadges[robot.id]}</span>` : ''}</div></div>
            <div class="robot-progress"><span class="next-badge" aria-hidden="true">${robot.next}</span>
              <span class="next-text"><strong>Next ${robot.next}</strong><small>${robot.next - 1}/3 reached</small></span></div>
            <span class="readiness"></span>
          </li>`).join('')}</ul>
      </section>
      <section class="panel legend" aria-label="Board legend">
        <span><i class="tile-badge goal" aria-hidden="true">#</i> Checkpoint</span>
        <span><i class="tile-badge belt" aria-hidden="true">»</i> Belt</span>
        <span><i class="tile-badge wall" aria-hidden="true">━</i> Wall</span>
        <span><i class="tile-badge turntable" aria-hidden="true">↻</i> Turntable</span>
        <span><i class="tile-badge pit" aria-hidden="true">⌄</i> Pit</span>
        <span><i class="tile-badge recovery" aria-hidden="true">+</i> Recovery</span>
      </section>
    </aside>
  </div>`;

const toggle = document.querySelector<HTMLButtonElement>('#toggle')!;
const nextSample = document.querySelector<HTMLButtonElement>('#next-sample')!;
const stageTitle = document.querySelector('#stage-title')!;
const stageDetail = document.querySelector('#stage-detail')!;
const stageCaption = document.querySelector('#stage-caption')!;
const phaseClock = document.querySelector('#phase-clock')!;
const clockLabel = document.querySelector('#clock-label')!;
const sampleCount = document.querySelector('#sample-count')!;
const progressLabel = document.querySelector('#progress-label')!;
const stepProgress = document.querySelector('#step-progress')!;
const eventMap = document.querySelector('#event-map')!;
const impactMap = document.querySelector('#impact-map')!;
const boardDescription = document.querySelector('#board-description')!;
const lockedCount = roster.filter(robot => robot.ready).length;
let sampleIndex = -1;

function cueAt(x: number, y: number, recovering: boolean) {
  const objectiveIndex = board.objectives.findIndex(([cx, cy]) => cx === x && cy === y);
  const conveyor = board.belts.find(([cx, cy]) => cx === x && cy === y);
  const turn = board.turntables.some(([cx, cy]) => cx === x && cy === y);
  const cue = recovering ? { fill: '#356c63', text: '+' }
    : objectiveIndex >= 0 ? { fill: '#ffe185', text: String(objectiveIndex + 1) }
      : conveyor ? { fill: '#83dad0', text: ['↑', '→', '↓', '←'][conveyor[2] / 90] }
        : turn ? { fill: '#d8b5ff', text: '↻' } : undefined;
  if (!cue) return '';
  // Show the underlying tile in a corner not obscured by the robot body,
  // ID or facing arrow. This is especially important at projector distance.
  return `<rect x="3" y="3" width="27" height="27" rx="5" fill="${cue.fill}" stroke="#20172b" stroke-width="2"/>
    <text x="16.5" y="17" text-anchor="middle" dominant-baseline="central" fill="#20172b" font-size="21" font-weight="1000">${cue.text}</text>`;
}

function showEvent(sample: Sample | undefined) {
  eventMap.innerHTML = '';
  impactMap.innerHTML = '';
  if (!sample) return;
  if (sample.from && sample.to) {
    const [fx, fy] = sample.from, [tx, ty] = sample.to;
    const dx = tx-fx, dy = ty-fy;
    eventMap.innerHTML = `<rect x="${fx*tile+8}" y="${fy*tile+8}" width="84" height="84" rx="10" fill="#ffe18516" stroke="#ffe185" stroke-width="3" stroke-dasharray="8 6"/>
      <path d="M${(fx+.5)*tile} ${(fy+.5)*tile}L${(tx+.5-dx*.40)*tile} ${(ty+.5-dy*.40)*tile}" fill="none" stroke="#ffe185" stroke-width="7" stroke-linecap="round" marker-end="url(#event-arrow)"/>`;
  } else if (sample.affected) {
    const x = (sample.robot.x+sample.affected.x+1)*tile/2, y = (sample.robot.y+sample.affected.y+1)*tile/2-35;
    impactMap.innerHTML = `<g transform="translate(${x} ${y}) scale(.8)"><path d="M-19-13l9 5-5-16M14-15l-6 7 15-3M-14 16l7-9-15 4M16 14l-8-7 6 16" stroke="#ffd27b" stroke-width="5" stroke-linecap="round" fill="none"/><circle r="8" fill="#fff1ba" stroke="#ce713e" stroke-width="3"/></g>`;
  } else if (sample.kind === 'recovery' && sample.to) {
    const [x,y] = sample.to;
    eventMap.innerHTML = `<circle cx="${(x+.5)*tile}" cy="${(y+.5)*tile}" r="44" fill="#78dbc329" stroke="#a9f4d0" stroke-width="4" stroke-dasharray="7 5"/>`;
  }
}

function render() {
  const sample = samples[sampleIndex];
  const executing = Boolean(sample);
  preview.dataset.phase = executing ? 'execution' : 'planning';
  stageCaption.textContent = sample ? `Round 02 · ${sample.phase}` : 'Round 02 · Programming';
  sampleCount.textContent = sample ? `Example ${sampleIndex+1}/${samples.length}` : 'Sample HUD';
  clockLabel.textContent = sample ? 'Step' : 'Time left';
  phaseClock.textContent = sample ? `${sample.step}/${fixedStepCount}` : '0:42';
  stageTitle.textContent = sample ? `${sample.robot.name} · ${sample.action}` : 'Planning';
  stageDetail.textContent = sample ? sample.consequence : 'Programs stay private until revealed.';
  progressLabel.textContent = sample ? 'Program progress' : `${lockedCount} of ${roster.length} locked`;
  const count = sample ? fixedStepCount : roster.length;
  stepProgress.innerHTML = Array.from({ length: count }, (_, i) =>
    `<span data-progress="${i < (sample ? sample.step-1 : lockedCount) ? 'done' : sample && i===sample.step-1 ? 'current' : 'waiting'}">${sample ? i+1 : i<lockedCount ? '✓' : '·'}</span>`).join('');
  toggle.setAttribute('aria-pressed', String(executing));
  toggle.textContent = executing ? 'Show planning' : 'Show execution';
  nextSample.disabled = !executing;

  const descriptions: string[] = [];
  for (const robot of roster) {
    const active = sample?.robot.id === robot.id;
    const affected = sample?.affected?.id === robot.id;
    const [x,y] = active && sample?.to ? sample.to : [robot.x,robot.y];
    const next = active && sample?.next ? sample.next : robot.next;
    const g = preview.querySelector<SVGGElement>(`[data-robot="${robot.id}"]`)!;
    g.setAttribute('transform', `translate(${x*tile} ${y*tile})`);
    g.classList.toggle('is-current',active);
    g.classList.toggle('is-affected',affected);
    g.querySelector('.occupied-cue')!.innerHTML = cueAt(x,y,active&&sample?.kind==='recovery');
    const row = preview.querySelector<HTMLElement>(`[data-seat="${robot.id}"]`)!;
    row.classList.toggle('is-current',active);
    row.classList.toggle('is-affected',affected);
    row.querySelector('.next-badge')!.textContent = String(next);
    row.querySelector('.next-text strong')!.textContent = `Next ${next}`;
    row.querySelector('.next-text small')!.textContent = `${next-1}/3 reached`;
    const status = row.querySelector<HTMLElement>('.readiness')!;
    const label = !sample ? robot.ready ? 'Locked' : 'Editing'
      : active ? 'Active' : affected ? 'Affected' : robot.id==='06' && sample.kind!=='recovery' ? 'Recovering'
        : sample.done.includes(robot.id) ? 'Done' : 'Queued';
    status.textContent = label;
    status.dataset.status = label.toLowerCase();
    descriptions.push(`${robot.name}, robot ${robot.id}, column ${x+1}, row ${y+1}, facing ${facing[robot.front].label}, next checkpoint ${next}, ${label}.`);
  }
  boardDescription.textContent = `Sample 12 by 10 factory. Three numbered checkpoints, walls, pits, belts and turntables. ${descriptions.join(' ')}`;
  showEvent(sample);
}
toggle.addEventListener('click', () => { sampleIndex = sampleIndex < 0 ? 0 : -1; render(); });
nextSample.addEventListener('click', () => { sampleIndex = (sampleIndex+1)%samples.length; render(); });
document.querySelector('#reset')!.addEventListener('click', () => { sampleIndex = -1; render(); });
render();
void reveal();
