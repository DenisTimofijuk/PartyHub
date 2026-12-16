import { ROOM_GAMES, readDirectoryPath, readRoomPath } from '../shared/lobby.js';
import { mountRoomDirectory } from './rooms.js';
import { showRaceLobby, showRacePlayer } from '../games/micro-racing/client/micro-racing.js';
import { showPicturesLobby, showPicturesPlayer } from '../games/codenames-pictures/client/codenames-pictures.js';
import './style.css';
import '../games/micro-racing/client/style.css';
import '../games/codenames-pictures/client/style.css';

const app = document.querySelector<HTMLElement>('#app')!;
const path = window.location.pathname;
const room = readRoomPath(path);
const directory = readDirectoryPath(path);

if (room?.game === 'micro-racing') {
  (room.phone ? showRacePlayer : showRaceLobby)(app, room.id);
} else if (room?.game === 'codenames-pictures') {
  (room.phone ? showPicturesPlayer : showPicturesLobby)(app, room.id);
} else if (directory) {
  mountRoomDirectory(app, directory);
} else {
  showHome();
}

function showHome() {
  app.innerHTML = `
    <p class="eyebrow">Game night · Local multiplayer</p>
    <h1>Pick a game</h1>
    <p class="lead">Put PartyHub on the big screen. Everyone joins with their phone.</p>
    <a class="game-card" href="${ROOM_GAMES['micro-racing'].path}">
      <span class="race-mark" aria-hidden="true"></span>
      <span><span class="eyebrow">Browse rooms</span><strong>Micro Racing</strong>
        <span class="muted">Get your drivers connected.</span></span>
      <span class="arrow" aria-hidden="true">→</span>
    </a>
    <a class="game-card" href="${ROOM_GAMES['codenames-pictures'].path}">
      <span class="pictures-mark" aria-hidden="true">▦</span>
      <span><span class="eyebrow">Browse rooms</span><strong>Codenames: Pictures</strong>
        <span class="muted">Share a board on the TV and your phones.</span></span>
      <span class="arrow" aria-hidden="true">→</span>
    </a>`;
}
