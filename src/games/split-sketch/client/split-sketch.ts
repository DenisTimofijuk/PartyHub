import { ROOM_GAMES } from '../../../shared/lobby.js';
import { joinForm, mountPlayerJoin } from '../../../client/player-join.js';
import { connectRoom, mountEndRoom, showJoinLink } from '../../../client/rooms.js';

const game = 'split-sketch';
const { name, path } = ROOM_GAMES[game];

export const sketchViews = {
  display: showSketchLobby,
  player: showSketchPlayer,
  mark: '<span class="sketch-mark" aria-hidden="true">✎</span>',
  summary: 'Draw separate pieces for one player to guess. Lobby preview.',
  directory: {
    title: 'Split Sketch rooms',
    lead: 'Host a room on the big screen, or join an existing room.',
  },
};

function showSketchLobby(app: HTMLElement, id: string) {
  document.title = `${name} · PartyHub`;
  app.classList.add('sketch-page');
  app.innerHTML = `
    <nav class="room-nav"><a class="back" href="${path}">← Split Sketch rooms</a>
      <button class="room-button end-room" type="button" data-end-room hidden>End room</button>
    </nav>
    <p class="eyebrow">Room ${id.toUpperCase()} · Lobby preview</p>
    <h1>${name}</h1>
    <p class="lead">Everyone but one player draws a different piece of the same picture. The last player guesses what the assembled picture shows. Drawing and guessing aren't available in this preview.</p>
    <div class="sketch-lobby">
      <section class="panel">
        <h2>Join with your phone</h2>
        <div class="qr-area">
          <p id="qr-status" role="status">Preparing join link…</p>
          <img id="qr" alt="Scan to open the Split Sketch join page" hidden>
        </div>
        <a id="join-link" class="join-link" hidden></a>
      </section>
      <section class="panel" aria-label="Live roster">
        <p class="eyebrow">Live roster</p>
        <h2 id="sketch-count" aria-live="polite">Connecting to lobby…</h2>
        <ul class="roster" id="sketch-roster"></ul>
      </section>
    </div>`;
  const count = app.querySelector('#sketch-count')!;
  const roster = app.querySelector('#sketch-roster')!;
  const socket = connectRoom(game, id);
  mountEndRoom(app, socket);
  socket.on('connect', () => socket.emit('lobby:watch'));
  socket.on('lobby:state', state => {
    count.textContent = `${state.count} connected`;
    roster.replaceChildren(...(state.count ? state.players : ['No players yet.']).map(nickname => {
      const row = document.createElement('li');
      row.textContent = nickname;
      return row;
    }));
  });
  const offline = () => {
    count.textContent = 'Lobby offline. Reconnecting…';
    roster.replaceChildren();
  };
  socket.on('disconnect', offline);
  socket.on('connect_error', offline);
  void showJoinLink(game, id);
}

function showSketchPlayer(app: HTMLElement, id: string) {
  document.title = `Join ${name} · PartyHub`;
  app.classList.add('player-page', 'sketch-page');
  app.innerHTML = `
    <nav><a class="back" href="${path}">← Switch room</a></nav>
    <p class="eyebrow">Room ${id.toUpperCase()} · Lobby preview</p>
    <h1>${name}</h1>
    <section class="panel">
      ${joinForm('Pencil')}
      <div id="waiting" hidden>
        <h2 id="sketch-player"></h2>
        <p class="muted">You're in the lobby. Look at the shared screen to see who's joined. This preview doesn't start a round.</p>
      </div>
      <p class="status" id="player-status" role="status">Connecting…</p>
    </section>`;
  const player = app.querySelector('#sketch-player')!;
  const socket = connectRoom(game, id, true);
  mountPlayerJoin(game, id, socket, nickname => { player.textContent = nickname; });
}
