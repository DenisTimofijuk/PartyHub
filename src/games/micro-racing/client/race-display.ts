import type { Socket } from 'socket.io-client';
import type { ClientEvents, ServerEvents } from '../../../shared/lobby.js';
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
  const actions = document.querySelector<HTMLElement>('.race-actions')!;
  const countdown = document.querySelector<HTMLElement>('#race-countdown')!;
  const laps = document.querySelector<HTMLSelectElement>('#race-laps')!;
  const readiness = document.querySelector<HTMLElement>('#race-readiness')!;
  const fullscreen = document.querySelector<HTMLButtonElement>('#tv-fullscreen')!;
  const back = document.querySelector<HTMLButtonElement>('#race-lobby')!;
  const feedback = document.querySelector<HTMLElement>('#race-feedback')!;
  const waitHost = document.querySelector<HTMLElement>('#wait-for-host')!;
  let isHost = false;
  let state: RaceSnapshot | undefined;
  let count = 0;
  let busy = false;

  function controls() {
    laps.disabled = !isHost || !socket.connected || state?.phase !== 'lobby' || busy;
    back.hidden = !isHost || (state?.phase !== 'results' && !state?.paused);
    const backParent = state?.paused ? panel.querySelector('.race-header')! : actions;
    if (back.parentElement !== backParent) backParent.prepend(back);
    back.textContent = state?.paused ? 'Nutraukti / Cancel race' : 'Į laukiamąjį / Lobby';
    waitHost.hidden = isHost || state?.phase !== 'results';
    back.disabled = !socket.connected || busy;
    actions.hidden = back.hidden && waitHost.hidden && !feedback.textContent;
    const message = count > MAX_DRIVERS ? `Up to ${MAX_DRIVERS} drivers can race.`
      : state?.readyDelay ? `Everyone is ready · countdown in ${state.readyDelay}s`
      : count > 0 ? `${state?.readyCount ?? 0} / ${count} ready` : 'Waiting for drivers';
    if (readiness.textContent !== message) readiness.textContent = message;
  }

  async function raceAction(update?: number) {
    if (!isHost || !socket.connected || busy) return;
    const connection = socket.id;
    busy = true;
    feedback.textContent = '';
    controls();
    try {
      const sender = socket.timeout(4000);
      const result = update === undefined ? await sender.emitWithAck('race:lobby')
        : await sender.emitWithAck('race:laps', update);
      if (connection === socket.id && !result.ok) feedback.textContent = result.message;
    } catch {
      if (connection === socket.id) feedback.textContent = 'No response. Try again.';
    } finally {
      if (connection === socket.id) {
        laps.value = String(state?.laps ?? 1);
        busy = false;
        controls();
      }
    }
  }

  laps.addEventListener('change', () => void raceAction(Number(laps.value)));
  back.addEventListener('click', () => { if (!state?.paused || confirm('Nutraukti lenktynes? / Cancel race?')) void raceAction(); });
  fullscreen.addEventListener('click', async () => {
    try {
      await panel.requestFullscreen();
      if (!panel.classList.contains('race-presentation') && document.fullscreenElement === panel) {
        await document.exitFullscreen();
      }
    } catch {
      fullscreen.hidden = true; // The automatic viewport presentation still works.
    }
  });
  document.addEventListener('fullscreenchange', () => {
    fullscreen.hidden = !document.fullscreenEnabled || Boolean(document.fullscreenElement) ||
      !panel.classList.contains('race-presentation');
  });

  const offline = () => {
    busy = false;
    feedback.textContent = 'Disconnected. Reconnecting…';
    controls();
  };
  socket.on('disconnect', offline);
  socket.on('connect_error', offline);
  socket.on('connect', () => {
    state = undefined;
    count = 0;
    feedback.textContent = '';
    controls();
  });
  socket.on('room:role', host => { isHost = host; controls(); });
  socket.on('lobby:state', lobby => { count = lobby.count; controls(); });
  socket.on('race:state', snapshot => {
    state = snapshot;
    const presenting = snapshot.phase === 'countdown' || snapshot.phase === 'racing';
    const wasPresenting = panel.classList.contains('race-presentation');
    panel.classList.toggle('race-presentation', presenting);
    document.body.classList.toggle('tv-racing', presenting);
    panel.dataset.phase = snapshot.phase;
    if (presenting !== wasPresenting) {
      fullscreen.hidden = !presenting || !document.fullscreenEnabled || Boolean(document.fullscreenElement);
      if (!presenting && document.fullscreenElement === panel) void document.exitFullscreen().catch(() => {});
    }
    laps.value = String(snapshot.laps);
    const active = snapshot.phase !== 'lobby';
    intro.hidden = active;
    panel.hidden = !active;
    countdown.hidden = snapshot.phase !== 'countdown' || snapshot.paused;
    if (!countdown.hidden) countdown.textContent = String(snapshot.seconds);
    if (active) {
      title.textContent = snapshot.phase === 'results' ? 'Rezultatai / Results' : 'Micro Racing';
      const distance = `${snapshot.laps} lap${snapshot.laps === 1 ? '' : 's'}`;
      timer.textContent = snapshot.paused ? `⏸ ${snapshot.seconds}s · Laukiama / Waiting: ` + snapshot.waitingFor.join(', ') : snapshot.phase === 'countdown' ? `Startas už ${snapshot.seconds}…`
        : snapshot.phase === 'racing' ? `${distance} · ${snapshot.seconds}s left` : `${distance} · Finished`;
      if (presenting) draw(snapshot);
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
          detail.textContent = `DNF · ${car.lapsCompleted}/${snapshot.laps} ratai`;
        } else {
          detail.textContent = `Ratas ${car.lapsCompleted + 1}/${snapshot.laps} · ${Math.min(99, Math.floor(car.progress * 100))}% race${car.connected ? '' : ' · offline'}`;
        }
        const presence = document.createElement('span');
        presence.className = 'connection-dot';
        presence.dataset.online = String(car.connected);
        presence.setAttribute('role','img');
        presence.setAttribute('aria-label', car.connected ? 'Prisijungęs / Online' : 'Atsijungęs / Offline');
        name.prepend(presence, ' ');
        row.append(dot, name, detail);
        if (snapshot.phase === 'results' && snapshot.laps > 1 && car.bestLapMs !== null) {
          const best = document.createElement('span');
          best.className = 'muted';
          best.textContent = `Geriausias ratas / Best lap ${(car.bestLapMs / 1000).toFixed(2)}s`;
          row.append(best);
        }
        return row;
      }));
    }
    controls();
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
  map.fillText('CLOCKWISE', cx, cy + 30);
  map.fillText('→', cx + 65, cy - ry - 9);

  let round = -1;
  let frame = 0;
  let last = 0;
  let current = new Map<string, RaceCar>();
  let targets: RaceCar[] = [];

  function paint(now: number) {
    frame = 0;
    if (!canvas.closest('.race-presentation')) {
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
