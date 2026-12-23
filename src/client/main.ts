import { soundViews } from '../games/sound-sabotage/client/sound-sabotage.js';
import '../games/sound-sabotage/client/style.css';
import { lanternViews } from '../games/clue-lantern/client/clue-lantern.js';
import '../games/clue-lantern/client/style.css';
import { readDirectoryPath, readRoomPath, type RoomGame } from '../shared/lobby.js';
import { mountRoomDirectory, type DirectoryView } from './rooms.js';
import { racingViews } from '../games/micro-racing/client/micro-racing.js';
import { picturesViews } from '../games/codenames-pictures/client/codenames-pictures.js';
import { sketchViews } from '../games/split-sketch/client/split-sketch.js';
import './style.css';
import './edge-glow.css';
import { mountGameLibrary } from './game-library.js';
import '../games/micro-racing/client/style.css';
import '../games/codenames-pictures/client/style.css';
import '../games/codenames-pictures/client/pictures-live.css';
import '../games/split-sketch/client/style.css';
import '../games/split-sketch/client/sketch-studio.css';
import './library-theme.css';
import './room-entry.css';

type RoomView = (app: HTMLElement, id: string) => void;
const views: Record<RoomGame, {
  display: RoomView;
  player: RoomView;
  directory: DirectoryView;
}> = {
  'micro-racing': racingViews,
  'codenames-pictures': picturesViews,
  'split-sketch': sketchViews,
  'clue-lantern': lanternViews,
  'sound-sabotage': soundViews,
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
  mountGameLibrary(app);
}
