import { timelineViews } from '../games/music-timeline/client/music-timeline.js';
import '../games/music-timeline/client/style.css';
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
import './playtest-usability.css';
import { quickStartHelp } from './quick-start.js';

type RoomView = (app: HTMLElement, id: string) => void;
const views: Record<RoomGame, {
  display: RoomView;
  player: RoomView;
  directory: DirectoryView;
}> = {
  'music-timeline': timelineViews,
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
  if (room.phone) document.body.classList.add('partyhub-phone');
  (room.phone ? game.player : game.display)(app, room.id);
  if (room.phone && room.game !== 'clue-lantern' && room.game !== 'codenames-pictures') app.insertAdjacentHTML('beforeend', quickStartHelp(room.game));
} else if (directory) {
  mountRoomDirectory(app, directory, views[directory].directory);
  if (directory !== 'codenames-pictures') app.insertAdjacentHTML('beforeend', quickStartHelp(directory));
} else {
  mountGameLibrary(app);
}
