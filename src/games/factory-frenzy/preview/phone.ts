import { header, preview, reveal } from './common.js';
import { facing, player } from './fixture.js';
import { robotIcon } from './robot-art.js';

const slots = 5;
const handSize = 9;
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
// Provisional 20-card movement deck: duplicated types are distinct cards.
// Only the 9 dealt instances can be arranged. No permanent deck/rule engine
// exists in R01; command weights and exact vocabulary remain open for R02.
const deck = [0,0,0,0,1,1,1,2,2,3,3,3,4,4,4,5,6,7,7,8] as const;
const commandFor = (id: number) => commands[deck[id]];
function deal() {
  const ids = deck.map((_, i) => i);
  for (let i = ids.length-1; i>0; i--) {
    const j = Math.floor(Math.random()*(i+1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids.slice(0,handSize);
}
let startOrder: number[] = [];
const previewMs = 60_000;
let order: number[] = [];
const history: number[][] = [];
let picked: number | null = null;
let submitted: 'manual' | 'time' | undefined;
let deadline = 0;
let tick: number | undefined;

const cardButtons = Array.from({ length: handSize }, (_, i) =>
  `<button class="action-card" type="button" data-position="${i}"></button>`).join('');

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
    <div class="hand-caption"><strong>9 dealt · 20-card deck</strong><span>First 5 execute</span></div>
    <div class="hand-grid" aria-label="Dealt cards; first five execute">${cardButtons}</div>
    <p class="hand-note">The four unnumbered cards will not be played.</p>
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
const editor = ['edit-actions', 'confirm-area'].map(id => document.getElementById(id)!);
const hand = preview.querySelector<HTMLElement>('.hand-grid')!;
const caption = preview.querySelector<HTMLElement>('.hand-caption')!;
const handNote = preview.querySelector<HTMLElement>('.hand-note')!;
const planHint = document.getElementById('plan-hint')!;
const timer = document.getElementById('time-left')!;
const waiting = document.getElementById('waiting')!;
const waitingStatus = document.getElementById('waiting-status')!;

function paintCards(displayOrder: readonly number[], placeholder = -1) {
  cards.forEach((card, index) => {
    const id = displayOrder[index];
    const command = commandFor(id);
    card.disabled = Boolean(submitted);
    card.hidden = Boolean(submitted) && index>=slots;
    card.dataset.cardId = String(id);
    card.classList.toggle('programmed',index<slots);
    card.classList.toggle('insertion-placeholder',index===placeholder);
    card.setAttribute('aria-pressed', String(index === picked));
    card.setAttribute('aria-label', index < slots ? `Step ${index + 1}: ${command.label}` : `Unplayed: ${command.label}`);
    card.innerHTML = `${index < slots ? `<span class="slot-index">${index + 1}</span>` : ''}${icon(command.path)}<span>${command.short}</span>`;
  });
}

function render(message?: string) {
  planHint.textContent = message ?? (submitted ? 'Locked in this order, from 1 to 5.'
    : picked !== null ? `${commandFor(order[picked]).label} selected. Tap where it goes.`
      : 'Drag any card into order, or tap a card then its destination.');
  paintCards(order);
  undo.disabled = !history.length;
  restore.disabled = order.every((card, i) => card === startOrder[i]);
  waiting.hidden = !submitted;
  timer.hidden = Boolean(submitted);
  caption.hidden = Boolean(submitted);
  handNote.hidden = Boolean(submitted);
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

function reordered(source: readonly number[], from: number, to: number) {
  const next = [...source];
  next.splice(to,0,next.splice(from,1)[0]);
  return next;
}
function arrange(from: number, to: number) {
  if (from === to || !checkDeadline()) return;
  history.push([...order]);
  const name = commandFor(order[from]).label;
  order = reordered(order,from,to);
  picked = null;
  render(to < slots ? `${name} is now step ${to + 1}.` : `${name} is now unplayed.`);
}

// Fixed slot rectangles are the drop targets, not the animated card nodes.
// The displayed order during dragging is provisional. The timer, undo and
// submitted program use only the last committed order.
type Drag = {
  id: number; from: number; x: number; y: number; to: number;
  rects: DOMRect[]; bounds: DOMRect; ghost?: HTMLElement;
};
let drag: Drag | undefined;
let suppressClick = false;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
function cancelCardAnimations() {
  for (const card of cards) for (const animation of card.getAnimations()) animation.cancel();
}
function endDrag() {
  const active = drag;
  if (!active) return;
  drag = undefined;
  suppressClick = Boolean(active.ghost);
  active.ghost?.remove();
  hand.classList.remove('sorting');
  cancelCardAnimations();
  if (active.ghost) paintCards(order);
  const source = cards[active.from];
  if (source.hasPointerCapture(active.id)) source.releasePointerCapture(active.id);
}
function targetAt(event: PointerEvent, active: Drag) {
  const {clientX:x,clientY:y}=event, {bounds,rects}=active;
  if (x<bounds.left||x>bounds.right||y<bounds.top||y>bounds.bottom) return -1;
  let index=-1, distance=Infinity;
  for (let i=0;i<rects.length;i++) {
    const r=rects[i];
    // Small gaps between slots are valid; a blank area outside the cards is not.
    if (x<r.left-5||x>r.right+5||y<r.top-5||y>r.bottom+5) continue;
    const d=Math.hypot(x-(r.left+r.width/2),y-(r.top+r.height/2));
    if (d<distance) { index=i; distance=d; }
  }
  return index;
}
function previewInsertion(active: Drag,to: number) {
  if (to===active.to) return;
  const previous = new Map<number,DOMRect>();
  for (const card of cards) if (!card.classList.contains('insertion-placeholder')) {
    previous.set(Number(card.dataset.cardId),card.getBoundingClientRect());
  }
  cancelCardAnimations();
  active.to=to;
  paintCards(reordered(order,active.from,to),to);
  if (reduceMotion.matches) return;
  for (const card of cards) {
    if (card.classList.contains('insertion-placeholder')) continue;
    const old=previous.get(Number(card.dataset.cardId));
    if (!old) continue;
    const now=card.getBoundingClientRect(),dx=old.left-now.left,dy=old.top-now.top;
    if (Math.abs(dx)+Math.abs(dy)>.5)
      card.animate([{transform:`translate(${dx}px,${dy}px)`},{transform:'translate(0,0)'}],
        {duration:150,easing:'ease-out'});
  }
}
cards.forEach((card, index) => {
  card.addEventListener('pointerdown', event => {
    if (drag || !event.isPrimary || event.button !== 0 || !checkDeadline()) return;
    suppressClick = false;
    cancelCardAnimations();
    drag = { id: event.pointerId, from: index, to:index, x: event.clientX, y: event.clientY,
      rects:cards.map(c=>c.getBoundingClientRect()), bounds:hand.getBoundingClientRect() };
    card.setPointerCapture(event.pointerId);
  });
  card.addEventListener('pointermove', event => {
    if (!drag || drag.id !== event.pointerId || !checkDeadline()) return;
    const active=drag;
    if (!active.ghost) {
      if (Math.hypot(active.x-event.clientX,active.y-event.clientY)<8) return;
      // A real card clone, with artwork, text, dimensions and styling.
      const ghost=card.cloneNode(true) as HTMLButtonElement;
      ghost.classList.add('card-ghost');
      ghost.removeAttribute('data-position');
      ghost.removeAttribute('data-card-id');
      ghost.removeAttribute('aria-pressed');
      ghost.removeAttribute('aria-label');
      ghost.setAttribute('aria-hidden','true');
      ghost.tabIndex=-1;
      const rect=active.rects[active.from];
      ghost.style.width=`${rect.width}px`;
      ghost.style.height=`${rect.height}px`;
      document.body.append(ghost);
      active.ghost=ghost;
      hand.classList.add('sorting');
      picked=null;
      paintCards(order,active.from);
    }
    const source=active.rects[active.from];
    active.ghost.style.transform=`translate(${event.clientX-(active.x-source.left)}px,${event.clientY-(active.y-source.top)-22}px)`;
    const to=targetAt(event,active);
    if (to>=0) previewInsertion(active,to);
  });
  card.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return;
    const active=drag;
    const to=active.ghost ? targetAt(event,active) : -1;
    endDrag();
    if (to>=0) arrange(active.from,to);
  });
  for (const event of ['pointercancel','lostpointercapture'] as const) {
    card.addEventListener(event,pointer=>{if(drag?.id===pointer.pointerId)endDrag();});
  }
  card.addEventListener('click', event => {
    if ((suppressClick && event.detail !== 0) || !checkDeadline()) return;
    if (picked !== null && picked !== index) arrange(picked,index);
    else { picked = picked === index ? null : index; render(); }
  });
});
window.addEventListener('blur',endDrag);
window.addEventListener('resize',endDrag);

undo.addEventListener('click', () => {
  if (!checkDeadline()) return;
  endDrag();
  const previous = history.pop();
  if (!previous) return;
  order = previous;
  picked = null;
  render('Last change undone.');
  if (undo.disabled) cards[0].focus();
});
restore.addEventListener('click', () => {
  if (!checkDeadline()) return;
  endDrag();
  history.push([...order]);
  order = [...startOrder];
  picked = null;
  render('Starting order restored.');
  undo.focus();
});
confirm.addEventListener('click', () => { if (checkDeadline()) lock('manual'); });

function startPreview() {
  endDrag();
  startOrder = deal();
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
document.addEventListener('visibilitychange', () => { if (document.hidden) endDrag(); else if (deadline) updateTimer(); });
void reveal().then(startPreview);
