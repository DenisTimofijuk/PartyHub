import { header, preview, reveal } from './common.js';
import { board, execution, facing, roster } from './fixture.js';
import { robotGraphic, robotIcon } from './robot-art.js';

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
  ${roster.map(robot => `<g data-robot="${robot.id}" transform="translate(${robot.x * tile} ${robot.y * tile})">
    <rect class="active-robot" x="3" y="3" width="94" height="94" rx="12" fill="#ffc85b28" stroke="#fff18b" stroke-width="5"/>
    ${robotGraphic(robot)}
  </g>`).join('')}
</svg>`;

preview.innerHTML = header('Shared screen', `
  <a class="button" href="./phone.html">Phone preview</a>
  <button type="button" id="reset">Reset</button>
  <button class="gold" type="button" id="toggle" aria-pressed="false">Show execution</button>`) + `
  <div class="tv-layout">
    <figure class="floor-frame" aria-label="Factory board">${frame}</figure>
    <aside class="tv-sidebar" aria-label="Round and robot status">
      <section class="panel stage" aria-labelledby="stage-title" aria-live="polite">
        <p class="eyebrow" id="stage-caption">Foundry floor · Round 02</p>
        <h2 id="stage-title"></h2>
        <p id="stage-detail"></p>
      </section>
      <section class="panel manifest" aria-labelledby="manifest-title">
        <h2 id="manifest-title">Robot manifest</h2>
        <p class="manifest-key">WHITE ARROW = ROBOT FRONT</p>
        <ul class="robot-list">${roster.map(robot => `
          <li data-seat="${robot.id}" style="--robot-color:${robot.color}">
            ${robotIcon(robot)}
            <div class="robot-label"><strong>${robot.name}</strong><span>Facing ${facing[robot.front].label}</span></div>
            <div class="robot-progress"><span class="next-badge" aria-hidden="true">${robot.next}</span>
              <span class="next-text"><strong>Next ${robot.next}</strong><small>${robot.next - 1}/3 reached</small></span></div>
            <span class="readiness" data-ready="${robot.ready}">${robot.ready ? 'Ready' : 'Editing'}</span>
          </li>`).join('')}</ul>
      </section>
      <section class="panel legend" aria-label="Board legend">
        <span><i class="tile-badge goal" aria-hidden="true">#</i> Checkpoint</span>
        <span><i class="tile-badge belt" aria-hidden="true">»</i> Belt</span>
        <span><i class="tile-badge wall" aria-hidden="true">━</i> Wall</span>
        <span><i class="tile-badge turntable" aria-hidden="true">↻</i> Turntable</span>
        <span><i class="tile-badge pit" aria-hidden="true">⌄</i> Pit</span>
      </section>
    </aside>
  </div>`;

const toggle = document.querySelector<HTMLButtonElement>('#toggle')!;
const stageTitle = document.querySelector('#stage-title')!;
const stageDetail = document.querySelector('#stage-detail')!;
const readyCount = roster.filter(robot => robot.ready).length;
let executing = false;

function render() {
  preview.dataset.phase = executing ? 'execution' : 'planning';
  stageTitle.textContent = executing ? `${execution.robot.name} · ${execution.action}` : 'Planning';
  stageDetail.textContent = executing
    ? `Robot ${execution.robot.id} · Step ${execution.step} of ${execution.total} · Sample action`
    : `${readyCount} of ${roster.length} ready · Plans stay private`;
  toggle.setAttribute('aria-pressed', String(executing));
  toggle.textContent = executing ? 'Show planning' : 'Show execution';
  preview.querySelector(`[data-robot="${execution.robot.id}"]`)?.classList.toggle('is-current', executing);
  preview.querySelector(`[data-seat="${execution.robot.id}"]`)?.classList.toggle('is-current', executing);
}
toggle.addEventListener('click', () => { executing = !executing; render(); });
document.querySelector('#reset')!.addEventListener('click', () => { executing = false; render(); });
render();
void reveal();
