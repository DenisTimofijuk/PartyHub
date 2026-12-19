import { header, preview, reveal } from './common.js';
import { facing, player } from './fixture.js';
import { robotIcon } from './robot-art.js';

const slots = 5;
// UI samples only; neither actions nor their availability imply final rules.
const commands = [
  { label: 'Forward 1', short: 'Fwd 1', path: 'M12 20V4m-6 6 6-6 6 6' },
  { label: 'Forward 2', short: 'Fwd 2', path: 'm6 11 6-6 6 6M6 19l6-6 6 6' },
  { label: 'Back up', short: 'Back', path: 'M12 4v16m-6-6 6 6 6-6' },
  { label: 'Turn left', short: 'Left', path: 'M19 19v-5q0-5-5-5H5m5-5L5 9l5 5' },
  { label: 'Turn right', short: 'Right', path: 'M5 19v-5q0-5 5-5h9m-5-5 5 5-5 5' },
  { label: 'U-turn', short: 'U-turn', path: 'M6 20v-9a6 6 0 0 1 12 0v8m-4-4 4 4 4-4' },
  { label: 'Slide left', short: 'Slide L', path: 'M19 12H5m5-5-5 5 5 5' },
  { label: 'Wait', short: 'Wait', path: 'M9 5v14m6-14v14' },
  { label: 'Slide right', short: 'Slide R', path: 'M5 12h14m-5-5 5 5-5 5' },
] as const;
const icon = (path: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
const face = facing[player.front];
const startOrder = [0, 4, 1, 3, 7, 2, 5, 6, 8] as const;
const previewMs = 60_000;
let order = [...startOrder] as number[];
const history: number[][] = [];
let picked: number | null = null;
let submitted: 'manual' | 'time' | undefined;
let deadline = 0;
let tick: number | undefined;

const cardButtons = (start: number, end: number) => Array.from({ length: end - start }, (_, i) =>
  `<button class="action-card" type="button" data-position="${start + i}"></button>`).join('');

preview.innerHTML = header('Phone', '<a class="button" href="./tv.html">TV preview</a>') + `
  <section class="panel identity" aria-label="Your robot">
    ${robotIcon(player)}
    <div><p class="eyebrow">YOUR ROBOT · ${player.id}</p><h2>${player.name}</h2></div>
    <div class="compass"><strong><span aria-hidden="true">${face.arrow}</span> ${face.label}</strong><small>Facing</small></div>
    <div class="objective"><strong>${player.next}</strong><div><b>Next</b><small>${player.next - 1}/3 reached</small></div></div>
  </section>
  <section class="panel programming" aria-labelledby="plan-title">
    <div class="section-title"><h2 id="plan-title">Your program</h2><span id="time-left" role="timer" aria-label="Time remaining">1:00</span></div>
    <p id="plan-hint" aria-live="polite"></p>
    <div class="slots" aria-label="Program order">${cardButtons(0, slots)}</div>
  </section>
  <section class="panel command-bank" id="bank" aria-labelledby="command-title">
    <div class="section-title"><h2 id="command-title">Spare cards</h2><span>Drop on a step to swap</span></div>
    <div class="command-grid">${cardButtons(slots, commands.length)}</div>
  </section>
  <div class="edit-actions" id="edit-actions">
    <button type="button" id="undo">Undo</button>
    <button type="button" id="restore">Reset order</button>
  </div>
  <section class="panel waiting" id="waiting" aria-labelledby="waiting-title" hidden>
    <p class="eyebrow">ROUND 02 · READY</p>
    <h2 id="waiting-title">Plan locked</h2>
    <p id="waiting-status" role="status"></p>
    <button class="gold" type="button" id="reset">Try again</button>
  </section>
  <footer id="confirm-area"><button class="gold" id="confirm" type="button">Submit program</button></footer>`;

const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id}`)!;
const cards = [...preview.querySelectorAll<HTMLButtonElement>('[data-position]')];
const undo = button('undo'), restore = button('restore'), confirm = button('confirm'), reset = button('reset');
const editor = ['edit-actions', 'bank', 'confirm-area'].map(id => document.getElementById(id)!);
const planHint = document.getElementById('plan-hint')!;
const timer = document.getElementById('time-left')!;
const waiting = document.getElementById('waiting')!;
const waitingStatus = document.getElementById('waiting-status')!;

function render(message?: string) {
  planHint.textContent = message ?? (submitted ? 'Locked in this order, from 1 to 5.'
    : picked !== null ? `${commands[order[picked]].label} selected. Tap where it goes.`
      : 'Drag cards into order, or tap a card then its destination.');
  cards.forEach((card, index) => {
    const command = commands[order[index]];
    card.disabled = Boolean(submitted);
    card.setAttribute('aria-pressed', String(index === picked));
    card.setAttribute('aria-label', index < slots ? `Step ${index + 1}: ${command.label}` : `Spare: ${command.label}`);
    card.innerHTML = `${index < slots ? `<span class="slot-index">${index + 1}</span>` : ''}
      ${icon(command.path)}<span>${index < slots ? command.short : command.label}</span>`;
  });
  undo.disabled = !history.length;
  restore.disabled = order.every((card, i) => card === startOrder[i]);
  waiting.hidden = !submitted;
  timer.hidden = Boolean(submitted);
  editor.forEach(el => { el.hidden = Boolean(submitted); });
}

function lock(reason: 'manual' | 'time') {
  if (submitted) return;
  submitted = reason;
  picked = null;
  window.clearTimeout(tick);
  endDrag();
  waitingStatus.textContent = reason === 'time'
    ? 'Time’s up. The program was submitted in the order shown.'
    : 'Program submitted. Waiting for the other robots.';
  render();
  reset.focus();
}

function checkDeadline(now = Date.now()) {
  if (submitted) return false;
  if (now >= deadline) { lock('time'); return false; }
  return true;
}

function updateTimer() {
  window.clearTimeout(tick);
  const now = Date.now();
  if (!checkDeadline(now)) return;
  const ms = deadline - now;
  const seconds = Math.ceil(ms / 1000);
  timer.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  timer.classList.toggle('ending', seconds <= 10);
  tick = window.setTimeout(updateTimer, ms % 1000 || 1000);
}

function arrange(from: number, to: number) {
  if (from === to || !checkDeadline()) return;
  history.push([...order]);
  const name = commands[order[from]].label;
  if (from < slots && to < slots) {
    order.splice(to, 0, order.splice(from, 1)[0]);
  } else {
    [order[from], order[to]] = [order[to], order[from]];
  }
  picked = null;
  render(to < slots ? `${name} is now step ${to + 1}.` : 'Cards swapped.');
}

// Use Pointer Events so dragging works under a finger as well as with a mouse.
let drag: { id: number; from: number; x: number; y: number; ghost?: HTMLElement; over?: HTMLElement } | undefined;
let suppressClick = false;
function endDrag() {
  const active = drag;
  if (!active) return;
  drag = undefined;
  suppressClick = Boolean(active.ghost);
  active.ghost?.remove();
  active.over?.classList.remove('drop-target');
  const source = cards[active.from];
  source.classList.remove('drag-source');
  if (source.hasPointerCapture(active.id)) source.releasePointerCapture(active.id);
}
function targetAt(event: PointerEvent) {
  return document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLButtonElement>('[data-position]') ?? undefined;
}
cards.forEach((card, index) => {
  card.addEventListener('pointerdown', event => {
    if (drag || !event.isPrimary || event.button !== 0 || !checkDeadline()) return;
    suppressClick = false;
    drag = { id: event.pointerId, from: index, x: event.clientX, y: event.clientY };
    card.setPointerCapture(event.pointerId);
  });
  card.addEventListener('pointermove', event => {
    if (!drag || drag.id !== event.pointerId || !checkDeadline()) return;
    if (!drag.ghost) {
      if (Math.hypot(drag.x - event.clientX, drag.y - event.clientY) < 8) return;
      const ghost = document.createElement('span');
      ghost.className = 'card-ghost';
      ghost.textContent = commands[order[index]].label;
      ghost.setAttribute('aria-hidden', 'true');
      document.body.append(ghost);
      drag.ghost = ghost;
      card.classList.add('drag-source');
    }
    drag.ghost.style.transform = `translate(${event.clientX}px, ${event.clientY}px) translate(-50%, calc(-100% - 13px))`;
    const target = targetAt(event);
    if (target !== drag.over) {
      drag.over?.classList.remove('drop-target');
      drag.over = target === card ? undefined : target;
      drag.over?.classList.add('drop-target');
    }
  });
  card.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return;
    const target = drag.ghost ? targetAt(event) : undefined;
    endDrag();
    if (target) arrange(index, Number(target.dataset.position));
  });
  for (const event of ['pointercancel', 'lostpointercapture'] as const) {
    card.addEventListener(event, pointer => { if (drag?.id === pointer.pointerId) endDrag(); });
  }
  card.addEventListener('click', event => {
    if ((suppressClick && event.detail !== 0) || !checkDeadline()) return;
    if (picked !== null && picked !== index) arrange(picked, index);
    else { picked = picked === index ? null : index; render(); }
  });
});

undo.addEventListener('click', () => {
  if (!checkDeadline()) return;
  const previous = history.pop();
  if (!previous) return;
  order = previous;
  picked = null;
  render('Last change undone.');
  if (undo.disabled) cards[0].focus();
});
restore.addEventListener('click', () => {
  if (!checkDeadline()) return;
  history.push([...order]);
  order = [...startOrder];
  picked = null;
  render('Starting order restored.');
  undo.focus();
});
confirm.addEventListener('click', () => { if (checkDeadline()) lock('manual'); });

function startPreview() {
  order = [...startOrder];
  history.length = 0;
  submitted = undefined;
  picked = null;
  deadline = Date.now() + previewMs;
  render();
  updateTimer();
}
reset.addEventListener('click', () => { startPreview(); cards[0].focus(); });
window.addEventListener('pagehide', () => { window.clearTimeout(tick); endDrag(); });
window.addEventListener('pageshow', event => { if (event.persisted) updateTimer(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && deadline) updateTimer(); });
void reveal().then(startPreview);
