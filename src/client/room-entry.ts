import type { RoomGame } from '../shared/lobby.js';
import { loadLibraryFonts, libraryDisplayFont } from './library-fonts.js';

// Directories and pre-join forms share a theme; joining or resuming restores the original phone view.
export function mountRoomEntry(app: HTMLElement, game: RoomGame, message: string) {
  const loading = document.createElement('p');
  loading.className = 'entry-loading';
  loading.setAttribute('role', 'status');
  loading.textContent = message;
  app.before(loading);

  const eyebrow = app.querySelector(':scope > .eyebrow')!;
  const title = app.querySelector(':scope > h1')!;
  const heading = document.createElement('div');
  heading.className = 'entry-heading';
  const labels = document.createElement('div');
  // The text already identifies the game; the cover is a visual cue only.
  const cover = document.createElement('img');
  cover.className = 'entry-cover';
  cover.alt = '';
  cover.width = 1024;
  cover.height = 1536;
  cover.src = `/game-covers/${game}.webp`;
  heading.append(cover, labels);

  let ready: boolean | undefined;
  function show(active: boolean) {
    const body = document.body.classList;
    body.toggle('room-entry', active);
    body.toggle('entry-awaiting-font', active && ready === undefined);
    body.toggle('entry-system-font', active && ready === false);
    if (active && !heading.isConnected) {
      eyebrow.before(heading);
      labels.append(eyebrow, title);
    } else if (!active && heading.isConnected) {
      heading.replaceWith(eyebrow, title);
    }
    loading.hidden = !active || ready !== undefined;
  }

  show(true);
  void loadLibraryFonts(libraryDisplayFont).then(([loaded]) => {
    ready = loaded;
    show(document.body.classList.contains('room-entry'));
  });
  return show;
}
