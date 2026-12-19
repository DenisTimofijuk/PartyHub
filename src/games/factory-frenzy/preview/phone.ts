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
type Draft = { plan: number[]; selected: number | null };
let draft: Draft = { plan: [], selected: null };
const history: Draft[] = [];
let waiting = false;

preview.innerHTML = header('Phone', '<a class="button" href="./tv.html">TV preview</a>') + `
  <section class="panel identity" aria-label="Your robot">
    ${robotIcon(player)}
    <div><p class="eyebrow">YOUR ROBOT · ${player.id}</p><h2>${player.name}</h2></div>
    <div class="compass"><strong><span aria-hidden="true">${face.arrow}</span> ${face.label}</strong><small>Facing</small></div>
    <div class="objective"><strong>${player.next}</strong><div><b>Next</b><small>${player.next - 1}/3 reached</small></div></div>
  </section>
  <section class="panel programming" aria-labelledby="plan-title">
    <div class="section-title"><h2 id="plan-title">Your program</h2><span id="plan-count"></span></div>
    <p id="plan-hint" aria-live="polite"></p>
    <div class="slots" aria-label="Program steps">${Array.from({ length: slots }, (_, i) =>
      `<button class="slot" type="button" data-slot="${i}"></button>`).join('')}</div>
    <div class="edit-actions" id="edit-actions" aria-label="Edit selected step">
      <button type="button" id="earlier" aria-label="Move selected step earlier">Earlier</button>
      <button type="button" id="later" aria-label="Move selected step later">Later</button>
      <button type="button" id="remove" aria-label="Remove selected step">Remove</button>
      <button type="button" id="undo">Undo</button>
      <button type="button" id="clear">Clear</button>
    </div>
  </section>
  <section class="panel command-bank" id="bank" aria-labelledby="command-title">
    <div class="section-title"><h2 id="command-title">Commands</h2><span>Sample choices</span></div>
    <div class="command-grid">${commands.map((command, i) =>
      `<button type="button" data-command="${i}">${icon(command.path)}<span>${command.label}</span></button>`).join('')}</div>
  </section>
  <section class="panel waiting" id="waiting" aria-labelledby="waiting-title" hidden>
    <p class="eyebrow">ROUND 02 · READY</p>
    <h2 id="waiting-title">Plan locked</h2>
    <p role="status">Waiting for the other robots. This preview isn’t connected to the TV.</p>
    <button class="gold" type="button" id="reset">Reset preview</button>
  </section>
  <footer id="confirm-area"><button class="gold" id="confirm" type="button">Confirm plan</button></footer>`;

const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id}`)!;
const slotButtons = [...preview.querySelectorAll<HTMLButtonElement>('[data-slot]')];
const commandButtons = [...preview.querySelectorAll<HTMLButtonElement>('[data-command]')];
const earlier = button('earlier'), later = button('later'), remove = button('remove');
const undo = button('undo'), clear = button('clear'), confirm = button('confirm'), reset = button('reset');
const hiddenWhileWaiting = ['edit-actions', 'bank', 'confirm-area'].map(id => document.getElementById(id)!);
const planHint = document.getElementById('plan-hint')!;
const planCount = document.getElementById('plan-count')!;

function render(message?: string) {
  const { plan, selected } = draft;
  const length = plan.length;
  planCount.textContent = `${length} / ${slots} set`;
  planHint.textContent = message ?? (waiting ? 'Confirmed program'
    : selected !== null && selected < length ? `Step ${selected + 1} selected. Tap a command to replace it.`
      : length === slots ? 'Tap a step to edit, or confirm.' : 'Tap a command to add. Tap a step to edit.');
  slotButtons.forEach((element, index) => {
    const command = commands[plan[index]];
    element.disabled = waiting || index > length;
    element.setAttribute('aria-pressed', String(index === selected));
    element.setAttribute('aria-label', `Step ${index + 1}: ${command?.label ?? 'empty'}`);
    element.classList.toggle('has-command', Boolean(command));
    element.innerHTML = `<span class="slot-index">${index + 1}</span>${command
      ? `${icon(command.path)}<span class="slot-name">${command.short}</span>`
      : '<span class="slot-placeholder" aria-hidden="true">+</span>'}`;
  });
  const editable = selected !== null && selected < length;
  earlier.disabled = !editable || selected === 0;
  later.disabled = !editable || selected === length - 1;
  remove.disabled = !editable;
  undo.disabled = !history.length;
  clear.disabled = !length;
  confirm.disabled = length !== slots;
  for (const command of commandButtons) command.disabled = length === slots && !editable;
  for (const element of hiddenWhileWaiting) element.hidden = waiting;
  document.getElementById('waiting')!.hidden = !waiting;
}

function change(plan: number[], selected: number | null, message?: string) {
  history.push(draft);
  draft = { plan, selected };
  render(message);
}

slotButtons.forEach((element, index) => element.addEventListener('click', () => {
  draft = { ...draft, selected: draft.selected === index ? null : index };
  render();
}));

commandButtons.forEach((element, index) => element.addEventListener('click', () => {
  const plan = [...draft.plan];
  const step = draft.selected ?? plan.length;
  const replaced = step < plan.length;
  plan[step] = index;
  change(plan, replaced ? step : null, `Step ${step + 1} ${replaced ? 'replaced' : 'set'}: ${commands[index].label}.`);
  if (element.disabled) confirm.focus();
}));

function move(delta: number) {
  const from = draft.selected;
  if (from === null) return;
  const to = from + delta;
  const plan = [...draft.plan];
  [plan[from], plan[to]] = [plan[to], plan[from]];
  change(plan, to, `Moved step ${from + 1} to ${to + 1}.`);
  if (document.activeElement?.matches(':disabled')) slotButtons[to].focus();
}
earlier.addEventListener('click', () => move(-1));
later.addEventListener('click', () => move(1));
remove.addEventListener('click', () => {
  const index = draft.selected!;
  change(draft.plan.filter((_, i) => i !== index), null, `Removed step ${index + 1}.`);
  slotButtons[index].focus();
});
undo.addEventListener('click', () => {
  const last = history.pop();
  if (last) { draft = last; render('Last change undone.'); }
  if (undo.disabled) slotButtons[draft.selected ?? Math.min(draft.plan.length, slots - 1)].focus();
});
clear.addEventListener('click', () => {
  change([], null, 'Program cleared. Undo to bring it back.');
  undo.focus();
});
confirm.addEventListener('click', () => {
  waiting = true;
  draft = { ...draft, selected: null };
  render();
  reset.focus();
});
reset.addEventListener('click', () => {
  waiting = false;
  history.length = 0;
  draft = { plan: [], selected: null };
  render();
  commandButtons[0].focus();
});

render();
void reveal();
