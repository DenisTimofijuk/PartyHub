import { shuffleIcon } from '../../../client/shuffle-icon.js';
import { PICTURE_CARD_COUNT, PICTURE_MIN_PLAYERS, PICTURE_TEAMS, picturesReady, type PictureSetup } from '../shared/codenames-pictures.js';
import type { connectRoom } from '../../../client/rooms.js';

export const teamName = { red: 'Raudoni / Red', blue: 'Mėlyni / Blue' } as const;

export const setupPanel = `
  <div class="picture-setup">
    <p id="picture-readiness" class="muted" role="status">Waiting for team setup…</p>
    <div class="picture-setup-actions">
      <div class="picture-randomize room-shuffle" hidden>
        <span id="picture-randomize-label">Maišyti / Shuffle</span>
        <button id="picture-randomize" class="room-button" type="button" aria-labelledby="picture-randomize-label" disabled>
          ${shuffleIcon}
        </button>
      </div>
      <button id="picture-start" class="room-button" type="button" disabled hidden>Pradėti / Start</button>
    </div>
    <p id="picture-deck-status" class="muted" hidden></p>
    <p id="picture-setup-feedback" class="status" role="status" hidden></p>
    <div class="picture-teams">
      ${PICTURE_TEAMS.map(team => `
        <section class="picture-team picture-team-${team} edge-glow" data-picture-team-card="${team}" aria-labelledby="picture-heading-${team}">
          <span class="picture-team-glow edge-glow-sweep" aria-hidden="true"></span>
          <h3 id="picture-heading-${team}">${teamName[team]} team</h3>
          <p class="muted picture-team-status" id="picture-status-${team}"></p>
          <ul class="roster" id="picture-roster-${team}"></ul>
        </section>`).join('')}
    </div>
  </div>`;

export function mountPicturesSetup(app: HTMLElement, socket: ReturnType<typeof connectRoom>) {
  const start = app.querySelector<HTMLButtonElement>('#picture-start')!;
  const randomizeControl = app.querySelector<HTMLElement>('.picture-randomize')!;
  const randomize = app.querySelector<HTMLButtonElement>('#picture-randomize')!;
  const feedback = app.querySelector<HTMLElement>('#picture-setup-feedback')!;
  const deckStatus = app.querySelector<HTMLElement>('#picture-deck-status')!;
  let isHost = false;
  let pending = false;
  let latest: PictureSetup | undefined;

  function renderActions() {
    start.hidden = randomizeControl.hidden = !isHost || latest?.phase !== 'setup';
    const setup = latest;
    const connected = setup ? PICTURE_TEAMS.reduce((count, team) =>
      count + setup[team].players.filter(player => player.connected).length, 0) : 0;
    const unavailable = start.hidden || !socket.connected || pending;
    start.disabled = unavailable || !latest || !picturesReady(latest);
    randomize.disabled = unavailable || connected < PICTURE_MIN_PLAYERS;
  }
  function showFeedback(message: string) {
    feedback.textContent = message;
    feedback.hidden = !message;
  }

  function render(setup?: PictureSetup) {
    latest = setup;
    renderActions();
    deckStatus.hidden = setup?.phase !== 'setup' || setup.pictureCount >= PICTURE_CARD_COUNT;
    deckStatus.textContent = !setup || deckStatus.hidden ? '' : `Using numbered cards: ${setup.pictureCount}/${PICTURE_CARD_COUNT} pictures available.`;
    app.querySelector('#picture-readiness')!.textContent = !setup ? 'Waiting for team setup…'
      : setup.phase === 'playing' ? 'Game started. Teams and roles are locked.'
      : picturesReady(setup) ? 'Komandos pasiruošusios / Ready'
      : 'Kiekvienai komandai reikia vado ir agento. / Each team needs a leader and operative.';
    for (const team of PICTURE_TEAMS) {
      const current = setup?.[team];
      app.querySelector(`#picture-status-${team}`)!.textContent = !current || setup.phase === 'playing' ? ''
        : current.ready ? 'Pasiruošta / Ready' : 'Nepasiruošta / Not ready';
      const list = app.querySelector(`#picture-roster-${team}`)!;
      list.replaceChildren(...(current?.players.map(player => {
        const row = document.createElement('li');
        const name = document.createElement('span');
        name.textContent = player.nickname;
        const label = document.createElement('span');
        label.className = 'readiness-badge';
        const role = player.role === 'operative' ? 'Agentas / Operative' : 'Vadas / Spymaster';
        label.textContent = role;
        const presence = document.createElement('span');
        presence.className = 'picture-presence';
        presence.dataset.connected = String(player.connected);
        presence.textContent = player.connected ? 'Prisijungęs' : 'Atsijungęs / Offline';
        row.append(name, label, presence);
        return row;
      }) ?? []));
    }
  }
  socket.on('connect', () => socket.emit('lobby:watch'));
  socket.on('pictures:setup', render);
  socket.on('room:role', host => { isHost = host; renderActions(); });
  const offline = () => {
    pending = false;
    showFeedback('');
    render();
  };
  socket.on('disconnect', offline);
  socket.on('connect_error', offline);
  async function act(button: HTMLButtonElement, event: 'pictures:start' | 'pictures:randomize') {
    if (button.disabled || !latest) return;
    const roundId = latest.roundId;
    const connection = socket.id;
    pending = true;
    showFeedback('');
    renderActions();
    try {
      const result = await socket.timeout(4000).emitWithAck(event, roundId);
      if (socket.id === connection && !result.ok) showFeedback(result.message);
    } catch {
      if (socket.id === connection) showFeedback(event === 'pictures:start'
        ? 'Could not start the game. Try again.' : 'Could not randomize teams. Try again.');
    } finally {
      if (socket.id === connection) {
        pending = false;
        renderActions();
      }
    }
  }
  start.addEventListener('click', () => void act(start, 'pictures:start'));
  randomize.addEventListener('click', () => void act(randomize, 'pictures:randomize'));
}
