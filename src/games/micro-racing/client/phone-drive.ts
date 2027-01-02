import type { Socket } from 'socket.io-client';
import type { ClientEvents, ServerEvents } from '../../../shared/lobby.js';
import type { DriverState } from '../shared/racing.js';

type Axis = 'steer' | 'pedal';

export function mountPhoneDrive(socket: Socket<ServerEvents, ClientEvents>) {
  const pad = document.querySelector<HTMLElement>('#drive-controls')!;
  const hint = document.querySelector<HTMLElement>('#drive-hint')!;
  const ready = document.querySelector<HTMLButtonElement>('#driver-ready')!;
  const feedback = document.querySelector<HTMLElement>('#ready-feedback')!;
  let pending = false;
  function showError(text: string) {
    feedback.textContent = text;
    feedback.hidden = !text;
  }
  ready.addEventListener('click', async () => {
    if (!socket.connected || pending || state?.phase !== 'lobby') return;
    const id = socket.id;
    pending = true;
    showError('');
    render();
    try {
      const result = await socket.timeout(4000).emitWithAck('race:ready', !state.isReady);
      if (id === socket.id && !result.ok) showError(result.message);
    } catch {
      if (id === socket.id) showError('Could not update readiness. Try again.');
    } finally {
      if (id === socket.id) {
        pending = false;
        render();
      }
    }
  });
  const sliders = {
    steer: document.querySelector<HTMLInputElement>('#drive-steer')!,
    pedal: document.querySelector<HTMLInputElement>('#drive-pedal')!,
  };
  const axes: Axis[] = ['steer', 'pedal'];
  const held = new Map<Axis, number>();
  let state: DriverState | undefined;
  let online = false;
  let heartbeat: number | undefined;
  const active = () => online && socket.connected && state?.status === 'driving' && !state.paused;

  function send(replaceable = false) {
    if (!active() || !state) return;
    (replaceable ? socket.volatile : socket).emit('race:drive', {
      round: state.round,
      steer: sliders.steer.valueAsNumber / 100,
      pedal: sliders.pedal.valueAsNumber / 100,
    });
  }

  function paint(axis: Axis) {
    const slider = sliders[axis];
    const value = slider.valueAsNumber;
    const label = axis === 'steer' ? (value > 0 ? 'Right' : 'Left')
      : value > 0 ? 'Accelerate' : 'Brake';
    slider.setAttribute('aria-valuetext', value === 0 ? 'Neutral' : `${label} ${Math.abs(value)}%`);
  }

  function changed(edge = false) {
    const engaged = held.size > 0 || axes.some(axis => sliders[axis].valueAsNumber !== 0);
    if (edge || heartbeat === undefined) send();
    if (engaged && heartbeat === undefined) heartbeat = window.setInterval(() => send(true), 50);
    if (!engaged && heartbeat !== undefined) {
      window.clearInterval(heartbeat);
      heartbeat = undefined;
    }
  }

  function release(axis: Axis) {
    const slider = sliders[axis];
    const id = held.get(axis);
    if (id === undefined && slider.valueAsNumber === 0) return false;
    held.delete(axis);
    slider.value = '0';
    paint(axis);
    if (id !== undefined && slider.hasPointerCapture(id)) slider.releasePointerCapture(id);
    return true;
  }

  function releaseAll() {
    // Release both axes before sending neutral, including multi-touch cancellation.
    const steer = release('steer');
    const pedal = release('pedal');
    if (steer || pedal) changed(true);
  }

  for (const axis of axes) {
    const slider = sliders[axis];
    paint(axis);
    function move(event: PointerEvent) {
      const rect = slider.getBoundingClientRect();
      const raw = axis === 'steer' ? (event.clientX - rect.left) / rect.width
        : (rect.bottom - event.clientY) / rect.height;
      const value = Math.round(Math.max(-1, Math.min(1, (raw - 0.5) * 2.2)) * 100);
      slider.value = String(Math.abs(value) <= 3 ? 0 : value);
      paint(axis);
    }
    slider.addEventListener('pointerdown', event => {
      if (!active() || event.button !== 0 || held.has(axis)) return;
      event.preventDefault();
      slider.setPointerCapture(event.pointerId);
      held.set(axis, event.pointerId);
      move(event);
      changed(true);
    });
    slider.addEventListener('pointermove', event => {
      if (held.get(axis) === event.pointerId) move(event);
    });
    function end(event: PointerEvent) {
      if (held.get(axis) === event.pointerId && release(axis)) changed(true);
    }
    slider.addEventListener('pointerup', end);
    slider.addEventListener('pointercancel', end);
    slider.addEventListener('lostpointercapture', end);
    slider.addEventListener('contextmenu', event => event.preventDefault());
    slider.addEventListener('input', () => { paint(axis); changed(); });
    const center = () => { if (release(axis)) changed(true); };
    slider.addEventListener('keyup', center);
    slider.addEventListener('blur', center);
  }

  window.addEventListener('blur', releaseAll);
  window.addEventListener('pagehide', releaseAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });

  function render() {
    const s = state;
    const onTrack = online && (s?.status === 'ready' || s?.status === 'driving');
    pad.hidden = !onTrack;
    ready.hidden = !online || s?.phase !== 'lobby';
    ready.disabled = pending;
    ready.setAttribute('aria-pressed', String(Boolean(s?.isReady)));
    ready.toggleAttribute('data-vote-confirmed', Boolean(s?.isReady));
    ready.textContent = s?.isReady ? `✓ Laukiama ${s.readyCount}/${s.requiredCount} · Atšaukti / Undo` : 'Pasiruošęs / Ready';
    if (ready.hidden) showError('');
    for (const axis of axes) sliders[axis].disabled = !active();
    hint.textContent = !online || !s ? '' : s.paused ? 'Pauzė · Laukiama / Waiting: ' + s.waitingFor.join(', ') : s.status === 'ready' ? `Pasiruošk · ${s.seconds}s`
      : s.status === 'driving' ? ''
      : s.status === 'finished' ? `Finišas · Vieta ${s.place}`
      : s.status === 'dnf' ? 'Lenktynės baigtos / Did not finish'
      : s.phase === 'lobby' ? (s.readyDelay ? `Startas už ${s.readyDelay}s · Atšauk, jei reikia`
        : s.isReady ? '' : 'Pasiruošk lenktynėms / Ready up')
      : 'Lauk kitų lenktynių / Next race';
    document.body.classList.toggle('phone-driving', onTrack);
  }

  socket.on('race:driver', next => {
    if (next.paused || next.status !== 'driving' || next.round !== state?.round) releaseAll();
    state = next;
    render();
  });
  return {
    joined() { online = true; render(); },
    offline() { releaseAll(); online = false; state = undefined; pending = false; render(); },
  };
}
