import { ROOM_GAMES, roomGames, readDirectoryPath, readRoomPath, type RoomGame } from '../shared/lobby.js';
import { mountRoomDirectory, type DirectoryView } from './rooms.js';
import { racingViews } from '../games/micro-racing/client/micro-racing.js';
import { picturesViews } from '../games/codenames-pictures/client/codenames-pictures.js';
import { sketchViews } from '../games/split-sketch/client/split-sketch.js';
import './style.css';
import '../games/micro-racing/client/style.css';
import '../games/codenames-pictures/client/style.css';
import '../games/split-sketch/client/style.css';

type RoomView = (app: HTMLElement, id: string) => void;
const views: Record<RoomGame, {
  display: RoomView;
  player: RoomView;
  mark: string;
  summary: string;
  directory: DirectoryView;
}> = {
  'micro-racing': racingViews,
  'codenames-pictures': picturesViews,
  'split-sketch': sketchViews,
};

const app = document.querySelector<HTMLElement>('#app')!;
const path = window.location.pathname;
const room = readRoomPath(path);
const directory = readDirectoryPath(path);

if (room) {
  const game = views[room.game];
  (room.phone ? game.player : game.display)(app, room.id);
} else if (directory) {
  mountRoomDirectory(app, directory, views[directory].directory);
} else {
  showHome();
}

function showHome() {
  app.innerHTML = `
    <p class="eyebrow">Game night · Local multiplayer</p>
    <h1>Pick a game</h1>
    <p class="lead">Put PartyHub on the big screen. Everyone joins with their phone.</p>
    ${roomGames.map(id => `<a class="game-card" href="${ROOM_GAMES[id].path}">
      ${views[id].mark}
      <span><span class="eyebrow">Browse rooms</span><strong>${ROOM_GAMES[id].name}</strong>
        <span class="muted">${views[id].summary}</span></span>
      <span class="arrow" aria-hidden="true">→</span>
    </a>`).join('\n')}`;
}
