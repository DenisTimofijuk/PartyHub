import type { Socket } from 'socket.io-client';
import type { ClientEvents, ServerEvents } from '../shared/lobby.js';
import type { DriverState } from '../shared/racing.js';

type Action = 'left' | 'right' | 'throttle' | 'brake';

export function mountPhoneDrive(socket: Socket<ServerEvents, ClientEvents>) {
  const pad = document.querySelector<HTMLElement>('#drive-controls')!;
  const hint = document.querySelector<HTMLElement>('#drive-hint')!;
  const buttons = [...pad.querySelectorAll<HTMLButtonElement>('button[data-drive]')];
  const held = new Map<number, Action>();
  let state: DriverState | undefined;
  let online = false;
  let heartbeat: number | undefined;
  const active = () => online && socket.connected && state?.status === 'driving';

  function send(replaceable = false) {
    if (!active() || !state) return;
    const down = new Set(held.values());
    const steer = down.has('left') === down.has('right') ? 0 : down.has('left') ? -1 : 1;
    (replaceable ? socket.volatile : socket).emit('race:drive', {
      round: state.round, steer, throttle: down.has('throttle'), brake: down.has('brake'),
    });
  }

  function paint() {
    const down = new Set(held.values());
    for (const button of buttons) button.classList.toggle('held', down.has(button.dataset.drive as Action));
  }

  function changed() {
    send();
    paint();
    if (held.size && heartbeat === undefined) heartbeat = window.setInterval(() => send(true), 50);
    if (!held.size && heartbeat !== undefined) {
      window.clearInterval(heartbeat);
      heartbeat = undefined;
    }
  }

  function releaseAll() {
    if (!held.size) return;
    const pointers = [...held.keys()];
    held.clear();
    changed();
    for (const button of buttons) {
      for (const id of pointers) if (button.hasPointerCapture(id)) button.releasePointerCapture(id);
    }
  }

  for (const button of buttons) {
    button.addEventListener('pointerdown', event => {
      if (!active() || event.button !== 0) return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      held.set(event.pointerId, button.dataset.drive as Action);
      changed();
    });
    function release(event: PointerEvent) {
      if (held.delete(event.pointerId)) changed();
    }
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('lostpointercapture', release);
    button.addEventListener('contextmenu', event => event.preventDefault());
  }

  window.addEventListener('blur', releaseAll);
  window.addEventListener('pagehide', releaseAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });

  function render() {
    const s = state;
    const onTrack = online && (s?.status === 'ready' || s?.status === 'driving');
    pad.hidden = !onTrack;
    for (const button of buttons) button.disabled = !active();
    hint.textContent = !online || !s ? '' : s.status === 'ready' ? `Get ready · ${s.seconds}s`
      : s.status === 'driving' ? 'Hold Go and steer. Watch the shared screen.'
      : s.status === 'finished' ? `Finished · Place ${s.place}`
      : s.status === 'dnf' ? 'Race ended · Did not finish'
      : s.phase === 'lobby' ? 'Waiting in the lobby'
      : 'You’re in for the next race.';
    document.body.classList.toggle('phone-driving', onTrack);
  }

  socket.on('race:driver', next => {
    if (next.status !== 'driving' || next.round !== state?.round) releaseAll();
    state = next;
    render();
  });
  return {
    joined() { online = true; render(); },
    offline() { releaseAll(); online = false; state = undefined; render(); },
  };
}
