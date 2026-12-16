import { ROOM_GAMES } from '../shared/lobby.js';
import { joinForm, mountPlayerJoin } from './player-join.js';
import { connectRoom, mountEndRoom, showJoinLink } from './rooms.js';

const game = 'codenames-pictures';
const { name, path } = ROOM_GAMES[game];

// C01 is a fixed, public board: both views render the same numbered placeholders.
const board = `<ol class="pictures-board" aria-label="Picture board">
  ${Array.from({ length: 20 }, (_, i) => `<li>${String(i + 1).padStart(2, '0')}</li>`).join('')}
</ol>`;

export function showPicturesLobby(app: HTMLElement, id: string) {
  document.title = `${name} · PartyHub`;
  app.classList.add('pictures-page');
  app.innerHTML = `
    <nav class="room-nav"><a class="back" href="${path}">← Picture rooms</a>
      <button class="room-button end-room" type="button" data-end-room hidden>End room</button>
    </nav>
    <p class="eyebrow">Room ${id.toUpperCase()}</p>
    <h1>${name}</h1>
    <div class="pictures-layout">
      <section aria-label="Shared board">${board}</section>
      <aside class="pictures-sidebar">
        <section class="panel">
          <h2>Join with your phone</h2>
          <div class="qr-area"><p id="qr-status" role="status">Preparing join link…</p>
            <img id="qr" alt="Scan to open the Codenames: Pictures join page" hidden>
          </div>
          <a id="join-link" class="join-link" hidden></a>
        </section>
        <section class="panel">
          <p class="eyebrow" id="pictures-status" role="status">Connecting to lobby…</p>
          <h2><span id="pictures-count">—</span> connected</h2>
          <p class="muted" id="pictures-empty" hidden>No players yet. Scan to join.</p>
          <ul class="roster" id="pictures-roster" aria-label="Connected nicknames"></ul>
        </section>
      </aside>
    </div>`;
  const status = app.querySelector('#pictures-status')!;
  const count = app.querySelector('#pictures-count')!;
  const empty = app.querySelector<HTMLElement>('#pictures-empty')!;
  const roster = app.querySelector('#pictures-roster')!;
  const socket = connectRoom(game, id);
  mountEndRoom(app, socket);
  socket.on('connect', () => socket.emit('lobby:watch'));
  socket.on('lobby:state', state => {
    status.textContent = 'Live roster';
    count.textContent = String(state.count);
    empty.hidden = state.count !== 0;
    roster.replaceChildren(...state.players.map(nickname => {
      const row = document.createElement('li');
      row.textContent = nickname;
      return row;
    }));
  });
  const offline = () => {
    status.textContent = 'Lobby offline. Reconnecting…';
    count.textContent = '—';
    empty.hidden = true;
    roster.replaceChildren();
  };
  socket.on('disconnect', offline);
  socket.on('connect_error', offline);
  void showJoinLink(game, id);
}

export function showPicturesPlayer(app: HTMLElement, id: string) {
  document.title = `Join ${name} · PartyHub`;
  app.classList.add('player-page', 'pictures-page');
  app.innerHTML = `
    <a class="back" href="${path}">← Switch room</a>
    <p class="eyebrow">Room ${id.toUpperCase()}</p>
    <h1>${name}</h1>
    <section class="panel">
      ${joinForm('Scout')}
      <p class="status" id="player-status" role="status">Connecting…</p>
      <div id="waiting" hidden>
        <h2 id="pictures-player"></h2>
        ${board}
      </div>
    </section>`;
  const socket = connectRoom(game, id, true);
  mountPlayerJoin(game, id, socket, nickname => {
    app.querySelector('#pictures-player')!.textContent = nickname;
  });
}
