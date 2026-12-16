import { PICTURE_TEAMS, type PictureSetup } from '../shared/codenames-pictures.js';
import type { connectRoom } from './rooms.js';

export const teamName = { red: 'Red', blue: 'Blue' } as const;

export const setupPanel = `
  <div class="picture-setup">
    <p id="picture-readiness" class="muted" role="status">Waiting for team setup…</p>
    <div class="picture-teams">
      ${PICTURE_TEAMS.map(team => `
        <section class="picture-team picture-team-${team}" aria-labelledby="picture-heading-${team}">
          <h3 id="picture-heading-${team}">${teamName[team]} team</h3>
          <p class="muted picture-team-status" id="picture-status-${team}"></p>
          <ul class="roster" id="picture-roster-${team}"></ul>
        </section>`).join('')}
    </div>
  </div>`;

export function mountPicturesSetup(app: HTMLElement, socket: ReturnType<typeof connectRoom>,
  onSetup?: (setup: PictureSetup | undefined) => void) {
  function render(setup?: PictureSetup) {
    app.querySelector('#picture-readiness')!.textContent = !setup ? 'Waiting for team setup…'
      : setup.red.ready && setup.blue.ready ? 'Both teams are ready. Setup only; no game starts yet.'
      : 'Each team needs a connected spymaster and at least one connected operative.';
    for (const team of PICTURE_TEAMS) {
      const current = setup?.[team];
      app.querySelector(`#picture-status-${team}`)!.textContent = !current ? ''
        : current.ready ? 'Ready' : 'Not ready';
      const list = app.querySelector(`#picture-roster-${team}`)!;
      list.replaceChildren(...(current?.players.map(player => {
        const row = document.createElement('li');
        const name = document.createElement('span');
        name.textContent = player.nickname;
        const label = document.createElement('span');
        label.className = 'readiness-badge';
        label.textContent = player.role === 'operative' ? 'Operative'
          : player.connected ? 'Spymaster' : 'Spymaster · Offline';
        row.append(name, label);
        return row;
      }) ?? []));
    }
    onSetup?.(setup);
  }
  socket.on('connect', () => socket.emit('lobby:watch'));
  socket.on('pictures:setup', render);
  socket.on('disconnect', () => render());
  socket.on('connect_error', () => render());
}
