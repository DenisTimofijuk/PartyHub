import QRCode from 'qrcode';
import { isPhoneOrigin } from '../shared/join-origin.js';
import { JOIN_PATH, MAX_NICKNAME, RACING_PATH, readRoomPath, roomPath } from '../shared/lobby.js';
import { MAX_LAPS } from '../shared/racing.js';
import { connectRoom, mountRoomDirectory, readPlayerToken, savePlayerToken } from './rooms.js';
import { mountRaceDisplay } from './race-display.js';
import { mountPhoneDrive } from './phone-drive.js';
import { MUSIC_PATH } from '../shared/music-timeline.js';
import { mountMusicTimeline } from './music-timeline.js';
import './style.css';

const app = document.querySelector<HTMLElement>('#app')!;
const path = window.location.pathname;

const room = readRoomPath(path);
if (room?.phone) showPlayer(room.id);
else if (room) showLobby(room.id);
else if (path === RACING_PATH || path === JOIN_PATH) mountRoomDirectory(app);
else if (path === MUSIC_PATH) mountMusicTimeline(app);
else showHome();

function showHome() {
  app.innerHTML = `
    <p class="eyebrow">Game night · Local multiplayer</p>
    <h1>Pick a game</h1>
    <p class="lead">Put PartyHub on the big screen. Everyone joins with their phone.</p>
    <a class="game-card" href="${RACING_PATH}">
      <span class="race-mark" aria-hidden="true"></span>
      <span><span class="eyebrow">Browse rooms</span><strong>Micro Racing</strong>
        <span class="muted">Get your drivers connected.</span></span>
      <span class="arrow" aria-hidden="true">→</span>
    </a>
    <a class="game-card music-card" href="${MUSIC_PATH}">
      <span class="music-mark" aria-hidden="true">♫</span>
      <span><span class="eyebrow">YouTube experiment</span><strong>Music Timeline</strong>
        <span class="muted">Discover tracks and test playback.</span></span>
      <span class="arrow" aria-hidden="true">→</span>
    </a>`;
}

function showLobby(id: string) {
  app.classList.add('lobby-page');
  document.title = 'Micro Racing Lobby · PartyHub';
  app.innerHTML = `
    <nav class="room-nav"><a class="back" href="${RACING_PATH}">← Race rooms</a>
      <button class="room-button end-room" type="button" data-end-room hidden>End room</button>
    </nav>
    <div id="lobby-intro"><p class="eyebrow">Micro Racing · Room ${id.toUpperCase()}</p>
    <h1>Drivers, check in.</h1>
    <p class="lead">Scan to join, then tap Ready on each phone.</p>
    <div class="race-settings">
      <label for="race-laps">Laps</label>
      <select id="race-laps" disabled>${Array.from({ length: MAX_LAPS }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('')}</select>
      <span id="race-readiness" class="muted" role="status"></span>
    </div></div>
    <section id="race-panel" hidden>
      <div class="race-header"><h1 id="race-title">Micro Racing</h1><p id="race-timer"></p><button id="tv-fullscreen" type="button" hidden>Enter fullscreen</button><button class="room-button end-room" type="button" data-end-room hidden>End room</button></div>
      <div class="race-grid">
        <div class="track-stage">
          <canvas id="race-track" aria-label="Micro Racing track"></canvas>
          <div id="race-countdown" class="race-countdown" aria-hidden="true" hidden></div>
        </div>
        <section class="panel standings"><h2>Standings</h2><ol id="race-order"></ol></section>
      </div>
    </section>
    <section class="race-actions" aria-label="Race controls">
      <button type="button" id="race-lobby" hidden>Return to Lobby</button>
      <p class="status" id="wait-for-host" hidden>Waiting for the host to return to the lobby.</p>
      <p class="status" id="race-feedback" role="status"></p>
    </section>
    <div class="lobby-grid">
      <section class="panel">
        <h2>Join with your phone</h2>
        <div id="qr-area" class="qr-area"><p id="qr-status" role="status">Preparing join link…</p>
          <img id="qr" alt="Scan to open the Micro Racing join page" hidden>
        </div>
        <a id="join-link" class="join-link" hidden></a>
      </section>
      <section class="panel">
        <p class="eyebrow" id="lobby-status" role="status">Connecting to lobby…</p>
        <h2><span id="count">—</span> connected</h2>
        <p class="muted" id="empty" hidden>No drivers yet. Scan the code to be first.</p>
        <ul class="roster" id="roster" aria-label="Connected nicknames"></ul>
      </section>
    </div>`;
  const status = document.querySelector<HTMLElement>('#lobby-status')!;
  const roster = document.querySelector('#roster')!;
  const count = document.querySelector('#count')!;
  const empty = document.querySelector<HTMLElement>('#empty')!;
  const socket = connectRoom(id);
  mountRaceDisplay(socket);
  const endButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-end-room]')];
  let isHost = false;
  let ending = false;
  function updateEndButtons() {
    endButtons.forEach(button => { button.hidden = !isHost; button.disabled = !socket.connected || ending; });
  }
  socket.on('room:role', host => { isHost = host; updateEndButtons(); });
  socket.on('disconnect', updateEndButtons);
  endButtons.forEach(button => button.addEventListener('click', async () => {
    if (ending || !socket.connected || !isHost || !window.confirm('End this room and disconnect everyone in it?')) return;
    ending = true;
    updateEndButtons();
    try {
      const result = await socket.timeout(4000).emitWithAck('room:end');
      if (!result.ok) window.alert(result.message);
    } catch {
      if (socket.connected) window.alert('Could not end the room. Try again.');
    } finally {
      ending = false;
      updateEndButtons();
    }
  }));
  socket.on('connect', () => socket.emit('lobby:watch'));
  socket.on('lobby:state', state => {
    status.textContent = 'Live roster';
    count.textContent = String(state.count);
    empty.hidden = state.count !== 0;
  });
  let rosterKey = '';
  socket.on('race:state', state => {
    const key = JSON.stringify([state.phase === 'lobby', state.lobbyDrivers]);
    if (key === rosterKey) return;
    rosterKey = key;
    roster.replaceChildren(...state.lobbyDrivers.map(({ nickname, ready }) => {
      const row = document.createElement('li');
      const name = document.createElement('span');
      name.textContent = nickname;
      const badge = document.createElement('span');
      badge.className = 'readiness-badge';
      badge.classList.toggle('is-ready', state.phase === 'lobby' && ready);
      badge.textContent = state.phase !== 'lobby' ? 'Connected' : ready ? 'Ready' : 'Not ready';
      row.append(name, badge);
      return row;
    }));
  });
  const offline = () => {
    status.textContent = 'Lobby offline. Reconnecting…';
    count.textContent = '—';
    empty.hidden = true;
    rosterKey = '';
    roster.replaceChildren();
  };
  socket.on('disconnect', offline);
  socket.on('connect_error', offline);
  void showJoinLink(id);
}

async function showJoinLink(id: string) {
  const hint = document.querySelector<HTMLElement>('#qr-status')!;
  const qr = document.querySelector<HTMLImageElement>('#qr')!;
  const link = document.querySelector<HTMLAnchorElement>('#join-link')!;
  try {
    const response = await fetch('/config.json');
    if (!response.ok) throw new Error('Configuration not available');
    const config: { joinOrigin: string | null } = await response.json();
    const origin = config.joinOrigin ?? window.location.origin;
    if (!isPhoneOrigin(origin)) {
      hint.textContent = 'Open this lobby using the server’s LAN address, or configure PARTYHUB_JOIN_ORIGIN.';
      return;
    }
    const join = new URL(roomPath(id, true), origin).href;
    link.href = join;
    link.textContent = join;
    link.hidden = false;
    qr.src = await QRCode.toDataURL(join, { width: 320, margin: 4 });
    qr.hidden = false;
    hint.hidden = true;
  } catch {
    hint.textContent = link.hidden ? 'Could not load the join link. Refresh to try again.'
      : 'Could not generate the QR code. Open the link below.';
  }
}

function showPlayer(id: string) {
  document.title = 'Join Micro Racing · PartyHub';
  app.classList.add('player-page');
  app.innerHTML = `
    <a class="back phone-room-back" href="${RACING_PATH}">← Switch room</a>
    <p class="eyebrow">Micro Racing · Room ${id.toUpperCase()}</p>
    <h1 id="player-title">Join the lobby</h1>
    <section class="panel">
      <form id="join-form">
        <label for="nickname">Nickname</label>
        <input id="nickname" name="nickname" autocomplete="nickname" placeholder="e.g. Turbo"
          maxlength="${MAX_NICKNAME}" required>
        <button type="submit" disabled>Join lobby</button>
      </form>
      <div id="waiting" hidden><h2 id="driver"></h2>
        <p id="drive-hint" class="muted" role="status"></p>
        <button id="driver-ready" type="button" hidden>Ready</button>
        <p id="ready-feedback" class="status" role="status" hidden></p>
        <div id="drive-controls" hidden>
          <div class="drive-axis">
            <label for="drive-steer">Steering</label>
            <input id="drive-steer" type="range" min="-100" max="100" step="1" value="0">
            <div class="axis-labels" aria-hidden="true"><span>Left</span><span>Right</span></div>
          </div>
          <div class="drive-axis pedal-axis">
            <label for="drive-pedal">Accelerate / Brake</label>
            <span class="muted axis-end" aria-hidden="true">Accelerate</span>
            <input id="drive-pedal" type="range" min="-100" max="100" step="1" value="0" aria-orientation="vertical">
            <span class="muted axis-end" aria-hidden="true">Brake</span>
          </div>
        </div>
      </div>
      <p class="status" id="player-status" role="status">Connecting…</p>
    </section>`;
  const form = document.querySelector<HTMLFormElement>('#join-form')!;
  const input = document.querySelector<HTMLInputElement>('#nickname')!;
  const button = form.querySelector('button')!;
  const waiting = document.querySelector<HTMLElement>('#waiting')!;
  const status = document.querySelector('#player-status')!;
  const title = document.querySelector('#player-title')!;
  const driver = document.querySelector('#driver')!;
  let token = readPlayerToken(id);
  const socket = connectRoom(id, true);
  const drive = mountPhoneDrive(socket);
  let joined = false;

  function connected(nickname: string, credential: string) {
    token = credential;
    savePlayerToken(id, credential);
    joined = true;
    driver.textContent = nickname;
    title.textContent = 'Micro Racing';
    form.hidden = true;
    waiting.hidden = false;
    status.textContent = 'Connected';
    drive.joined();
  }

  socket.on('connect', async () => {
    button.disabled = true;
    if (!token) {
      status.textContent = 'Choose a name to get started.';
      button.disabled = false;
      return;
    }
    const connection = socket.id;
    status.textContent = 'Restoring your spot…';
    try {
      const result = await socket.timeout(4000).emitWithAck('player:resume', { token });
      if (socket.id !== connection) return;
      if (result.ok) return connected(result.nickname, result.token);
      token = null;
      joined = false;
      savePlayerToken(id, null);
      form.hidden = false;
      title.textContent = 'Join the lobby';
      waiting.hidden = true;
      status.textContent = result.message;
      button.disabled = false;
    } catch {
      if (socket.id === connection) status.textContent = 'The lobby did not respond. Refresh to retry.';
    }
  });

  const offline = () => {
    drive.offline();
    button.disabled = true;
    status.textContent = joined ? 'Disconnected. Restoring your spot when the connection returns…'
      : 'Not connected. Waiting for the lobby…';
  };
  socket.on('disconnect', offline);
  socket.on('connect_error', offline);

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!socket.connected || button.disabled) return;
    const connection = socket.id;
    button.disabled = true;
    status.textContent = 'Joining…';
    try {
      const result = await socket.timeout(4000).emitWithAck('player:join', { nickname: input.value });
      if (socket.id !== connection) return;
      if (result.ok) return connected(result.nickname, result.token);
      status.textContent = result.message;
    } catch {
      if (socket.id === connection) status.textContent = 'The lobby did not respond. Try again.';
    }
    if (socket.id === connection) button.disabled = false;
  });
}
