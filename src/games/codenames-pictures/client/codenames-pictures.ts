import { isPictureTeam, PICTURE_TEAMS, type PictureAssignment, type PictureKey, type PictureReply, type PictureSetup } from '../shared/codenames-pictures.js';
import { ROOM_GAMES } from '../../../shared/lobby.js';
import { libraryDisplayFont, librarySignFont, loadLibraryFonts } from '../../../client/library-fonts.js';
import { joinForm, mountPlayerJoin } from '../../../client/player-join.js';
import { mountPictureRules, pictureRules } from './pictures-rules.js';
import { keyPanel } from './pictures-key.js';
import { mountPicturesPlay, pictureBoard, playPanel } from './pictures-play.js';
import { mountPicturesSetup, setupPanel, teamName } from './pictures-setup.js';
import { connectRoom, mountEndRoom, showJoinLink, readPlayerToken } from '../../../client/rooms.js';

const game = 'codenames-pictures';
const { name, path } = ROOM_GAMES[game];

export const picturesViews = {
  display: showPicturesLobby,
  player: showPicturesPlayer,
  mark: '<span class="pictures-mark" aria-hidden="true">▦</span>',
  summary: 'Share a board on the TV and your phones.',
  directory: {
    title: 'Codenames: Pictures',
    lead: 'Užuominomis raskite savo kortas. / Find your team’s cards.',
    actions: { markup: pictureRules, mount: mountPictureRules },
  },
};

function mountPicturesTheme(app: HTMLElement) {
  const { classList } = document.body;
  const loading = document.createElement('p');
  loading.className = 'pictures-loading';
  loading.setAttribute('role', 'status');
  loading.textContent = 'Loading Codenames…';
  app.before(loading);
  classList.add('pictures-room', 'pictures-loading-fonts');
  void loadLibraryFonts(libraryDisplayFont, librarySignFont).then(([display, chalk]) => {
    classList.toggle('pictures-system-font', !display);
    classList.toggle('pictures-chalk-font', chalk);
    classList.remove('pictures-loading-fonts');
    loading.remove();
  });
}

function showPicturesLobby(app: HTMLElement, id: string) {
  document.title = `${name} · PartyHub`;
  mountPicturesTheme(app);
  app.classList.add('pictures-page', 'pictures-display');
  app.innerHTML = `
    <div class="picture-display-heading">
      <nav class="room-nav"><a class="back" href="${path}">← Kambariai / Rooms</a>
        <div class="picture-nav-actions">${pictureRules}<button class="room-button end-room" type="button" data-end-room hidden>Baigti / End room</button></div>
      </nav>
      <p class="eyebrow">Kambarys ${id.toUpperCase()}</p>
      <h1 class="picture-room-title library-chalk">${name}</h1>
    </div>
    <div class="pictures-layout">
      <section aria-label="Shared board">${pictureBoard()}</section>
      <aside class="pictures-sidebar">
        ${playPanel()}
        <section class="panel picture-wood-panel" id="pictures-join-panel" hidden>
          <h2>Prisijunk telefonu / Join</h2>
          <div class="qr-area"><p id="qr-status" role="status">Ruošiama nuoroda…</p>
            <img id="qr" alt="Scan to open the Codenames: Pictures join page" hidden>
          </div>
          <a id="join-link" class="join-link" hidden></a>
        </section>
        <section class="panel picture-wood-panel picture-display-roster" aria-labelledby="picture-roster-title">
          <header class="picture-roster-heading">
            <h2 id="picture-roster-title">Žaidėjai / Players</h2>
            <p class="picture-roster-count" role="status"><strong id="pictures-count">—</strong> connected</p>
          </header>
          <p class="muted" id="pictures-status" role="status">Connecting to lobby…</p>
          ${setupPanel}
        </section>
      </aside>
    </div>`;
  mountPictureRules(app);
  const status = app.querySelector('#pictures-status')!;
  const count = app.querySelector('#pictures-count')!;
  const joinPanel = app.querySelector<HTMLElement>('#pictures-join-panel')!;
  const socket = connectRoom(game, id);
  mountEndRoom(app, socket);
  mountPicturesSetup(app, socket);
  mountPicturesPlay(app, socket);
  socket.on('pictures:setup', state => { joinPanel.hidden = state.phase !== 'setup'; });
  socket.on('lobby:state', state => {
    status.textContent = '';
    count.textContent = String(state.count);
  });
  const offline = () => {
    joinPanel.hidden = true;
    status.textContent = 'Lobby offline. Reconnecting…';
    count.textContent = '—';
  };
  socket.on('disconnect', offline);
  socket.on('connect_error', offline);
  void showJoinLink(game, id);
}

function showPicturesPlayer(app: HTMLElement, id: string) {
  document.title = `Join ${name} · PartyHub`;
  mountPicturesTheme(app);
  app.classList.add('player-page', 'pictures-page');
  app.innerHTML = `
    <nav class="room-nav"><a class="back" href="${path}">← Kambariai <small lang="en">/ Rooms</small></a>${pictureRules}</nav>
    <p class="eyebrow">Kambarys ${id.toUpperCase()}</p>
    <h1 class="picture-room-title library-chalk">${name}</h1>
    <section class="panel edge-glow">
      <span class="edge-glow-sweep" aria-hidden="true"></span>
      <span class="picture-action-status" role="status"></span>
      <div id="picture-join-fields">${joinForm('Scout', `
        <label for="picture-join-team">Komanda / Team</label>
        <select id="picture-join-team" required>
          <option value="">Pasirink komandą / Choose team</option>
          ${PICTURE_TEAMS.map(team => `<option value="${team}">${teamName[team]}</option>`).join('')}
        </select>`)}</div>
      <p class="status" id="player-status" role="status">Jungiamasi… / Connecting…</p>
      <p class="status" id="picture-play-status" role="status" hidden></p>
      <div id="waiting" hidden>
        <h2 id="pictures-player"></h2>
        <p id="picture-assignment" class="eyebrow" role="status"></p>
        <div class="picture-controls">
          <button type="button" class="room-button" data-picture-team="red" disabled>Raudoni / Red</button>
          <button type="button" class="room-button" data-picture-team="blue" disabled>Mėlyni / Blue</button>
          <button type="button" class="room-button" id="picture-spymaster" disabled>Būti vadu / Spymaster</button>
        </div>
        <p id="picture-feedback" class="muted" role="status"></p>
        ${playPanel(true)}
        ${keyPanel}
        ${pictureBoard(true)}
      </div>
    </section>`;
  mountPictureRules(app);
  const socket = connectRoom(game, id, true);
  const joinTeam = app.querySelector<HTMLSelectElement>('#picture-join-team')!;
  const joinFields = app.querySelector<HTMLElement>('#picture-join-fields')!;
  const controls = app.querySelector<HTMLElement>('.picture-controls')!;
  const playStatus = app.querySelector<HTMLElement>('#picture-play-status')!;
  const teamButtons = [...app.querySelectorAll<HTMLButtonElement>('[data-picture-team]')];
  const spymaster = app.querySelector<HTMLButtonElement>('#picture-spymaster')!;
  const feedback = app.querySelector<HTMLElement>('#picture-feedback')!;
  const playerStatus = app.querySelector<HTMLElement>('#player-status')!;
  const assignment = app.querySelector('#picture-assignment')!;
  const renderPlay = mountPicturesPlay(app, socket, true);
  let privateKey: PictureKey | undefined;
  let me: PictureAssignment | undefined;
  let setup: PictureSetup | undefined;
  let online = false;
  let pending = false;

  function render() {
    const playing = setup?.phase === 'playing';
    controls.hidden = playing;
    joinFields.hidden = playing;
    playStatus.hidden = !playing || online || Boolean(readPlayerToken(game, id));
    playerStatus.hidden = false;
    playStatus.textContent = playStatus.hidden ? '' : 'Game in progress. This room is closed to new players.';
    feedback.hidden = playing;
    const disabled = playing || !online || pending || !me || !setup;
    const spy = me && setup?.[me.team].players.find(player => player.role === 'spymaster');
    const isSpy = me?.role === 'spymaster';
    renderPlay(online ? me : undefined, online && playing && isSpy ? privateKey : undefined);
    assignment.textContent = me ? `${teamName[me.team]} · ${isSpy ? 'Vadas / Spymaster' : 'Agentas / Operative'}` : '';
    if (me) assignment.setAttribute('data-picture-team', me.team);
    else assignment.removeAttribute('data-picture-team');
    for (const button of teamButtons) button.disabled = disabled || button.dataset.pictureTeam === me?.team;
    spymaster.disabled = disabled || Boolean(!isSpy && spy?.connected);
    spymaster.textContent = isSpy ? 'Atsisakyti / Step down'
      : spy?.connected ? 'Vadas yra / Assigned' : spy ? 'Pakeisti vadą / Replace' : 'Būti vadu / Spymaster';
  }

  async function act(request: () => Promise<PictureReply>) {
    if (!online || pending || setup?.phase !== 'setup') return;
    const connection = socket.id;
    pending = true;
    feedback.textContent = '';
    render();
    try {
      const reply = await request();
      if (socket.id === connection && !reply.ok) feedback.textContent = reply.message;
    } catch {
      if (socket.id === connection) feedback.textContent = 'The lobby did not respond. Try again.';
    } finally {
      if (socket.id === connection) {
        pending = false;
        render();
      }
    }
  }

  teamButtons.forEach(button => button.addEventListener('click', () => {
    const team = button.dataset.pictureTeam;
    if (!setup || !isPictureTeam(team)) return;
    const intent = { team, roundId: setup.roundId };
    void act(() => socket.timeout(4000).emitWithAck('pictures:team', intent));
  }));
  spymaster.addEventListener('click', () => {
    if (!setup) return;
    const intent = { claim: me?.role !== 'spymaster', roundId: setup.roundId };
    void act(() => socket.timeout(4000).emitWithAck('pictures:spymaster', intent));
  });
  socket.on('pictures:assignment', next => {
    me = next;
    if (me.role !== 'spymaster') privateKey = undefined;
    render();
  });
  socket.on('pictures:key', key => {
    if (me?.role !== 'spymaster') return;
    privateKey = key;
    render();
  });
  function clearKey() {
    privateKey = undefined;
    renderPlay();
  }
  socket.on('room:closed', clearKey);
  window.addEventListener('pagehide', clearKey);
  // Keep the live seat status for the phone controls without rendering the TV roster.
  socket.on('connect', () => socket.emit('lobby:watch'));
  socket.on('pictures:setup', next => {
    setup = next;
    if (next.phase === 'setup') privateKey = undefined;
    render();
  });
  mountPlayerJoin(game, id, socket, nickname => {
    app.querySelector('#pictures-player')!.textContent = nickname;
    online = true;
    render();
  }, () => {
    online = pending = false;
    me = setup = undefined;
    clearKey();
    feedback.textContent = '';
    render();
  }, undefined, nickname => ({ nickname, team: isPictureTeam(joinTeam.value) ? joinTeam.value : undefined }));
}
