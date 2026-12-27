import { ROOM_GAMES } from '../../../shared/lobby.js';
import { MAX_LAPS } from '../shared/racing.js';
import { connectRoom, mountEndRoom, showJoinLink } from '../../../client/rooms.js';
import { joinForm, mountPlayerJoin } from '../../../client/player-join.js';
import { mountRaceDisplay } from './race-display.js';
import { mountPhoneDrive } from './phone-drive.js';

const game = 'micro-racing';
const RACING_PATH = ROOM_GAMES[game].path;

export const racingViews = {
  display: showRaceLobby,
  player: showRacePlayer,
  mark: '<span class="race-mark" aria-hidden="true"></span>',
  summary: 'Get your drivers connected.',
  directory: {
    title: 'Micro Racing',
    lead: 'Lenktyniauk valdydamas telefonu! / Race with your phone!',
  },
};

function showRaceLobby(app: HTMLElement, id: string) {
  app.classList.add('lobby-page');
  document.title = 'Micro Racing Lobby · PartyHub';
  app.innerHTML = `
    <nav class="room-nav"><a class="back" href="${RACING_PATH}">← Kambariai / Rooms</a>
      <button class="room-button end-room" type="button" data-end-room hidden>Baigti / End room</button>
    </nav>
    <div id="lobby-intro"><p class="eyebrow">Micro Racing · Kambarys ${id.toUpperCase()}</p>
    <h1>Lenktynininkai / Drivers</h1>
    <p class="lead">Prisijunk telefonu ir pasiruošk. / Join and ready up.</p>
    <div class="race-settings">
      <label for="race-laps">Ratai / Laps</label>
      <select id="race-laps" disabled>${Array.from({ length: MAX_LAPS }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('')}</select>
      <span id="race-readiness" class="muted" role="status"></span>
    </div></div>
    <section id="race-panel" hidden>
      <div class="race-header"><h1 id="race-title">Micro Racing</h1><p id="race-timer"></p><button id="tv-fullscreen" type="button" hidden>Visas ekranas / Fullscreen</button><button class="room-button end-room" type="button" data-end-room hidden>Baigti / End room</button></div>
      <div class="race-grid">
        <div class="track-stage">
          <canvas id="race-track" aria-label="Micro Racing track"></canvas>
          <div id="race-countdown" class="race-countdown" aria-hidden="true" hidden></div>
        </div>
        <section class="panel standings"><h2>Vietos / Standings</h2><ol id="race-order"></ol></section>
      </div>
    </section>
    <section class="race-actions" aria-label="Race controls">
      <button type="button" id="race-lobby" hidden>Į laukiamąjį / Lobby</button>
      <p class="status" id="wait-for-host" hidden>Waiting for the host to return to the lobby.</p>
      <p class="status" id="race-feedback" role="status"></p>
    </section>
    <div class="lobby-grid">
      <section class="panel">
        <h2>Prisijunk telefonu / Join</h2>
        <div id="qr-area" class="qr-area"><p id="qr-status" role="status">Ruošiama nuoroda…</p>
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
  const socket = connectRoom(game, id);
  mountRaceDisplay(socket);
  mountEndRoom(app, socket);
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
      badge.textContent = state.phase !== 'lobby' ? 'Prisijungęs' : ready ? 'Pasiruošęs / Ready' : 'Nepasiruošęs / Not ready';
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
  void showJoinLink(game, id);
}

function showRacePlayer(app: HTMLElement, id: string) {
  document.title = 'Join Micro Racing · PartyHub';
  app.classList.add('player-page');
  app.innerHTML = `
    <a class="back phone-room-back" href="${RACING_PATH}">← Kambariai / Rooms</a>
    <p class="eyebrow">Micro Racing · Kambarys ${id.toUpperCase()}</p>
    <h1 id="player-title">Prisijunk / Join</h1>
    <section class="panel">
      ${joinForm('Turbo')}
      <div id="waiting" hidden><h2 id="driver"></h2>
        <p id="drive-hint" class="muted" role="status"></p>
        <button id="driver-ready" type="button" hidden>Pasiruošęs / Ready</button>
        <p id="ready-feedback" class="status" role="status" hidden></p>
        <div id="drive-controls" hidden>
          <div class="drive-axis">
            <label for="drive-steer">Vairas / Steering</label>
            <input id="drive-steer" type="range" min="-100" max="100" step="1" value="0">
            <div class="axis-labels" aria-hidden="true"><span>Kairė</span><span>Dešinė</span></div>
          </div>
          <div class="drive-axis pedal-axis">
            <label for="drive-pedal">Greitis / Speed</label>
            <span class="muted axis-end" aria-hidden="true">Greitėti / Go</span>
            <input id="drive-pedal" type="range" min="-100" max="100" step="1" value="0" aria-orientation="vertical">
            <span class="muted axis-end" aria-hidden="true">Stabdyti / Brake</span>
          </div>
        </div>
      </div>
      <p class="status" id="player-status" role="status">Jungiamasi… / Connecting…</p>
    </section>`;
  const title = app.querySelector('#player-title')!;
  const driver = app.querySelector('#driver')!;
  const socket = connectRoom(game, id, true);
  const drive = mountPhoneDrive(socket);
  mountPlayerJoin(game, id, socket, nickname => {
    driver.textContent = nickname;
    title.textContent = 'Micro Racing';
    drive.joined();
  }, drive.offline, () => { title.textContent = 'Prisijunk / Join'; });
}
