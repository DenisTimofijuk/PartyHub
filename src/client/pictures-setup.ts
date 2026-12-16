import { PICTURE_TEAMS, picturesReady, type PictureSetup } from '../shared/codenames-pictures.js';
import type { connectRoom } from './rooms.js';

export const teamName = { red: 'Red', blue: 'Blue' } as const;

export const setupPanel = `
  <div class="picture-setup">
    <p id="picture-readiness" class="muted" role="status">Waiting for team setup…</p>
    <button id="picture-start" class="room-button" type="button" disabled hidden>Start Game</button>
    <p id="picture-start-feedback" class="status" role="status" hidden></p>
    <div class="picture-teams">
      ${PICTURE_TEAMS.map(team => `
        <section class="picture-team picture-team-${team}" aria-labelledby="picture-heading-${team}">
          <h3 id="picture-heading-${team}">${teamName[team]} team</h3>
          <p class="muted picture-team-status" id="picture-status-${team}"></p>
          <ul class="roster" id="picture-roster-${team}"></ul>
        </section>`).join('')}
    </div>
  </div>`;

export function mountPicturesSetup(app: HTMLElement, socket: ReturnType<typeof connectRoom>) {
  const start = app.querySelector<HTMLButtonElement>('#picture-start')!;
  const feedback = app.querySelector<HTMLElement>('#picture-start-feedback')!;
  let isHost = false;
  let pending = false;
  let latest: PictureSetup | undefined;

  function renderStart() {
    start.hidden = !isHost || latest?.phase !== 'setup';
    start.disabled = !socket.connected || pending || !latest || !picturesReady(latest) || latest.phase !== 'setup';
  }
  function showFeedback(message: string) {
    feedback.textContent = message;
    feedback.hidden = !message;
  }

  function render(setup?: PictureSetup) {
    latest = setup;
    renderStart();
    app.querySelector('#picture-readiness')!.textContent = !setup ? 'Waiting for team setup…'
      : setup.phase === 'playing' ? 'Game started. Teams and roles are locked.'
      : picturesReady(setup) ? 'Both teams are ready.'
      : 'Each team needs a connected spymaster and at least one connected operative.';
    for (const team of PICTURE_TEAMS) {
      const current = setup?.[team];
      app.querySelector(`#picture-status-${team}`)!.textContent = !current || setup.phase === 'playing' ? ''
        : current.ready ? 'Ready' : 'Not ready';
      const list = app.querySelector(`#picture-roster-${team}`)!;
      list.replaceChildren(...(current?.players.map(player => {
        const row = document.createElement('li');
        const name = document.createElement('span');
        name.textContent = player.nickname;
        const label = document.createElement('span');
        label.className = 'readiness-badge';
        const role = player.role === 'operative' ? 'Operative' : 'Spymaster';
        label.textContent = player.connected ? role : `${role} · Offline`;
        row.append(name, label);
        return row;
      }) ?? []));
    }
  }
  socket.on('connect', () => socket.emit('lobby:watch'));
  socket.on('pictures:setup', render);
  socket.on('room:role', host => { isHost = host; renderStart(); });
  const offline = () => {
    pending = false;
    showFeedback('');
    render();
  };
  socket.on('disconnect', offline);
  socket.on('connect_error', offline);
  start.addEventListener('click', async () => {
    if (start.disabled || start.hidden || !latest) return;
    const roundId = latest.roundId;
    const connection = socket.id;
    pending = true;
    showFeedback('');
    renderStart();
    try {
      const result = await socket.timeout(4000).emitWithAck('pictures:start', roundId);
      if (socket.id === connection && !result.ok) showFeedback(result.message);
    } catch {
      if (socket.id === connection) showFeedback('Could not start the game. Try again.');
    } finally {
      if (socket.id === connection) {
        pending = false;
        renderStart();
      }
    }
  });
}
