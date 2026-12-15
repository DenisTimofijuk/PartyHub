import type { Socket } from 'socket.io-client';
import type { ClientEvents, ServerEvents } from '../shared/lobby.js';
import { MAX_DRIVERS, TRACK, type RaceCar, type RaceSnapshot } from '../shared/racing.js';

type LobbySocket = Socket<ServerEvents, ClientEvents>;

export function mountRaceDisplay(socket: LobbySocket) {
  const panel = document.querySelector<HTMLElement>('#race-panel')!;
  const intro = document.querySelector<HTMLElement>('#lobby-intro')!;
  const title = document.querySelector<HTMLElement>('#race-title')!;
  const timer = document.querySelector<HTMLElement>('#race-timer')!;
  const results = document.querySelector<HTMLOListElement>('#race-order')!;
  const canvas = document.querySelector<HTMLCanvasElement>('#race-track')!;
  const draw = trackRenderer(canvas);
  const form = document.querySelector<HTMLFormElement>('#host-form')!;
  const key = document.querySelector<HTMLInputElement>('#host-key')!;
  const unlock = form.querySelector('button')!;
  const start = document.querySelector<HTMLButtonElement>('#host-start')!;
  const back = document.querySelector<HTMLButtonElement>('#host-lobby')!;
  const feedback = document.querySelector<HTMLElement>('#host-feedback')!;
  const limit = document.querySelector<HTMLElement>('#host-limit')!;
  let state: RaceSnapshot | undefined;
  let count = 0;
  let authorized = false;
  let busy = false;

  function buttons() {
    form.hidden = authorized;
    unlock.disabled = !socket.connected || busy;
    start.hidden = !authorized || state?.phase !== 'lobby';
    start.disabled = !socket.connected || count < 1 || count > MAX_DRIVERS || busy;
    limit.hidden = start.hidden || (count >= 1 && count <= MAX_DRIVERS);
    limit.textContent = count < 1 ? 'Connect a driver to start.' : `This race supports up to ${MAX_DRIVERS} drivers.`;
    back.hidden = !authorized || state?.phase !== 'results';
    back.disabled = !socket.connected || busy;
  }

  async function hostAction(action: 'unlock' | 'start' | 'lobby') {
    if (!socket.connected || busy) return;
    const connection = socket.id;
    busy = true;
    feedback.textContent = '';
    buttons();
    try {
      const result = action === 'unlock'
        ? await socket.timeout(4000).emitWithAck('host:unlock', { key: key.value })
        : await socket.timeout(4000).emitWithAck(action === 'start' ? 'host:start' : 'host:lobby');
      if (connection !== socket.id) return;
      if (!result.ok) feedback.textContent = result.message;
      else if (action === 'unlock') {
        authorized = true;
        feedback.textContent = 'Host controls unlocked.';
      }
    } catch {
      if (connection === socket.id) feedback.textContent = 'No response. Try again.';
    } finally {
      if (connection === socket.id) {
        if (action === 'unlock') key.value = '';
        busy = false;
        buttons();
      }
    }
  }

  form.addEventListener('submit', event => { event.preventDefault(); void hostAction('unlock'); });
  start.addEventListener('click', () => void hostAction('start'));
  back.addEventListener('click', () => void hostAction('lobby'));

  const offline = () => {
    authorized = false;
    busy = false;
    key.value = '';
    feedback.textContent = 'Disconnected. Unlock again after reconnecting.';
    buttons();
  };
  socket.on('disconnect', offline);
  socket.on('connect_error', offline);
  socket.on('connect', () => { feedback.textContent = ''; buttons(); });
  socket.on('lobby:state', lobby => { count = lobby.count; buttons(); });
  socket.on('race:state', snapshot => {
    state = snapshot;
    const active = snapshot.phase !== 'lobby';
    intro.hidden = active;
    panel.hidden = !active;
    if (active) {
      title.textContent = snapshot.phase === 'results' ? 'Race results' : 'Micro Racing';
      timer.textContent = snapshot.phase === 'countdown' ? `Starts in ${snapshot.seconds}…`
        : snapshot.phase === 'racing' ? `1 lap · ${snapshot.seconds}s left` : '1 lap · Finished';
      draw(snapshot);
      const standings = [...snapshot.cars].sort((a, b) => (a.place ?? MAX_DRIVERS + 1) - (b.place ?? MAX_DRIVERS + 1)
        || b.progress - a.progress);
      results.replaceChildren(...standings.map(car => {
        const row = document.createElement('li');
        const dot = document.createElement('span');
        dot.className = 'car-dot';
        dot.style.backgroundColor = car.color;
        const name = document.createElement('strong');
        name.textContent = car.nickname;
        const detail = document.createElement('span');
        detail.className = 'muted';
        if (car.place !== null && car.finishMs !== null) {
          detail.textContent = `#${car.place} · ${(car.finishMs / 1000).toFixed(2)}s`;
        } else if (snapshot.phase === 'results') {
          detail.textContent = 'Did not finish';
        } else {
          detail.textContent = `Lap 1 · ${Math.min(99, Math.floor(car.progress * 100))}%${car.connected ? '' : ' · offline'}`;
        }
        row.append(dot, name, detail);
        return row;
      }));
    }
    buttons();
  });
}

function trackRenderer(canvas: HTMLCanvasElement) {
  const { width, height, cx, cy, rx, ry, halfWidth } = TRACK;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const bg = document.createElement('canvas');
  bg.width = width;
  bg.height = height;
  const map = bg.getContext('2d')!;
  map.fillStyle = '#294438';
  map.fillRect(0, 0, width, height);
  function ellipse(radius: number, fill: string, stroke: string) {
    map.beginPath();
    map.ellipse(cx, cy, rx * radius, ry * radius, 0, 0, 2 * Math.PI);
    map.fillStyle = fill;
    map.fill();
    map.lineWidth = 5;
    map.strokeStyle = stroke;
    map.stroke();
  }
  ellipse(1 + halfWidth, '#303943', '#c8d3db');
  ellipse(1 - halfWidth, '#294438', '#c8d3db');
  map.beginPath();
  map.ellipse(cx, cy, rx, ry, 0, 0, 2 * Math.PI);
  map.setLineDash([12, 14]);
  map.lineWidth = 2;
  map.strokeStyle = '#87949f';
  map.stroke();
  map.setLineDash([]);
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 2; c++) {
      map.fillStyle = (r + c) % 2 ? '#0c1118' : '#f5f6fb';
      map.fillRect(cx - 8 + c * 8, cy - ry * (1 + halfWidth) + r * (ry * halfWidth / 4), 8, ry * halfWidth / 4);
    }
  }
  map.font = 'bold 33px system-ui, sans-serif';
  map.textAlign = 'center';
  map.fillStyle = '#f1f5ee';
  map.fillText('MICRO RACING', cx, cy);
  map.font = '18px system-ui, sans-serif';
  map.fillText('1 LAP · CLOCKWISE', cx, cy + 30);
  map.fillText('→', cx + 65, cy - ry - 9);

  let round = -1;
  let frame = 0;
  let last = 0;
  let current = new Map<string, RaceCar>();
  let targets: RaceCar[] = [];

  function paint(now: number) {
    frame = 0;
    if (canvas.closest<HTMLElement>('#race-panel')?.hidden) {
      last = 0;
      return;
    }
    const blend = last ? 1 - Math.exp(-(now - last) / 42) : 1;
    last = now;
    ctx.drawImage(bg, 0, 0);
    for (const target of targets) {
      const car = current.get(target.id) ?? { ...target };
      car.x += (target.x - car.x) * blend;
      car.y += (target.y - car.y) * blend;
      const delta = target.heading - car.heading;
      car.heading += Math.atan2(Math.sin(delta), Math.cos(delta)) * blend;
      current.set(car.id, car);
      ctx.save();
      ctx.translate(car.x, car.y);
      ctx.rotate(car.heading);
      ctx.fillStyle = target.color;
      ctx.strokeStyle = '#0c1118';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-15, -9, 30, 18, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#18232d';
      ctx.fillRect(2, -6, 6, 12);
      ctx.restore();
      ctx.font = 'bold 17px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#111622';
      ctx.strokeText(target.nickname, car.x, car.y - 17, 205);
      ctx.fillStyle = '#fff';
      ctx.fillText(target.nickname, car.x, car.y - 17, 205);
    }
    frame = requestAnimationFrame(paint);
  }

  return (snapshot: RaceSnapshot) => {
    if (round !== snapshot.round) {
      current = new Map();
      round = snapshot.round;
    }
    targets = snapshot.cars;
    if (!frame) frame = requestAnimationFrame(paint);
  };
}
