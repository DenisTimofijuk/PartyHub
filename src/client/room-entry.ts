import { loadLibraryFonts, libraryDisplayFont } from './library-fonts.js';

// Directories and pre-join forms share a theme; joining or resuming restores the original phone view.
export function mountRoomEntry(app: HTMLElement, message: string) {
  const loading = document.createElement('p');
  loading.className = 'entry-loading';
  loading.setAttribute('role', 'status');
  loading.textContent = message;
  app.before(loading);

  let ready: boolean | undefined;
  function show(active: boolean) {
    const body = document.body.classList;
    body.toggle('room-entry', active);
    body.toggle('entry-awaiting-font', active && ready === undefined);
    body.toggle('entry-system-font', active && ready === false);
    loading.hidden = !active || ready !== undefined;
  }

  show(true);
  void loadLibraryFonts(libraryDisplayFont).then(([loaded]) => {
    ready = loaded;
    show(document.body.classList.contains('room-entry'));
  });
  return show;
}
