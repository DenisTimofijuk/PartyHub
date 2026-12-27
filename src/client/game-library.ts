import { ROOM_GAMES, roomGames, type RoomGame } from '../shared/lobby.js';
import { loadLibraryFonts, libraryDisplayFont, librarySignFont } from './library-fonts.js';
import './game-library.css';

const details: Record<RoomGame, { description: string; players: string; style: string; genre: string }> = {
  'music-timeline': { description: 'Klausyk ir rask dainos vietą laike. / Place songs in time.', players: '2–8 žaid.', style: 'Eilėmis / Turns', genre: 'Muzika / Music' },
  'micro-racing': {
    description: 'Lenktyniauk valdydamas telefonu! / Race with your phone!',
    players: '1–8 žaid.', style: 'Greitas / Fast', genre: 'Lenktynės / Racing',
  },
  'codenames-pictures': {
    description: 'Užuominomis raskite savo kortas. / Find your team’s cards.',
    players: '4+ žaid.', style: '2 komandos', genre: 'Dedukcija / Deduction',
  },
  'split-sketch': {
    description: 'Nupiešk dalį, atspėk visumą. / Draw a part, guess the whole.',
    players: '2–8 žaid.', style: 'Kartu / Teams', genre: 'Piešimas / Drawing',
  },
  'sound-sabotage': {
    description: 'Klausyk, atspėk vietą. / Listen and guess the place.',
    players: '2–8 žaid.', style: 'Slaptas vaidmuo', genre: 'Garsai / Sounds',
  },
  'clue-lantern': {
    description: 'Duok užuominų, atspėk žodį. / Give clues, guess the word.',
    players: '3–8 žaid.', style: 'Kartu / Teams', genre: 'Žodžiai / Words',
  },
};

const icons = {
  players: '<circle cx="9" cy="7" r="3"/><path d="M2 21v-3a7 7 0 0 1 14 0v3H2zM17 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v2h-3"/>',
  style: '<circle cx="12" cy="13" r="8"/><path d="M12 9v5l3 2M9 2h6m-3 0v3m6 1 2-2"/>',
  genre: '<path d="M5 22V3m0 1c5-5 9 5 15 0v11c-6 5-10-5-15 0m5-12v11m5-8v10m-10-7c5-5 9 5 15 0"/>',
  crown: '<path d="m3 7 4 4 5-7 5 7 4-4-2 12H5L3 7zM6 22h12"/>',
};
const icon = (name: keyof typeof icons) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const cover = (id: RoomGame) => `/game-covers/${id}.webp`;

// Let CSS reserve each slot from the full catalog, including when text wraps or fonts fall back.
const descriptionMarkup = (value: string) => {
  const [lt, en] = value.split(" / ");
  return `<span lang="lt">${lt}</span><small lang="en">${en}</small>`;
};
const copySlot = (value: (id: RoomGame) => string) =>
  `<span data-library-current></span>${roomGames.map(id => `<span class="library-copy-sizer" aria-hidden="true">${value(id)}</span>`).join('')}`;

export function mountGameLibrary(app: HTMLElement) {
  document.body.classList.add('library-room');
  app.classList.add('game-library', 'library-awaiting-font');
  app.innerHTML = `
    <p class="library-loading" role="status">Loading Game Library…</p>
    <header class="library-sign">
      <h1 class="library-brand"><i aria-hidden="true"></i>Party<span>Hub</span><i aria-hidden="true"></i></h1>
      <p>Vakarėlių žaidimai / Party games</p>
    </header>
    <div class="library-lights" aria-hidden="true"></div>
    <section class="library-preview" aria-label="Selected game">
      <div class="library-hero-box"><img class="library-hero" width="1024" height="1536" alt=""></div>
      <div class="library-game-info">
        <div class="library-copy" aria-live="polite">
          <h2 class="library-title">${copySlot(id => ROOM_GAMES[id].name)}</h2>
          <p class="library-description">${copySlot(id => descriptionMarkup(details[id].description))}</p>
        </div>
        <ul class="library-meta">
          ${(['players', 'style', 'genre'] as const).map(key => `<li>${icon(key)}<span data-meta="${key}">${copySlot(id => details[id][key])}</span></li>`).join('')}
        </ul>
        <a class="library-browse"><span class="library-browse-label">Kambariai <small lang="en">Browse rooms</small></span><span aria-hidden="true">›</span></a>
      </div>
    </section>
    <section class="library-collection" aria-labelledby="library-label">
      <header class="library-collection-head"><h2 class="library-chalk" id="library-label">${icon('crown')}<span>Game <span>Library</span></span></h2></header>
      <div class="library-cabinet">
        <div class="library-vine" aria-hidden="true"></div>
        <div class="library-shelves" role="group" aria-label="Choose a game" aria-description="Use the arrow keys to select a game.">
          ${roomGames.map(id => `<button class="library-box edge-glow" type="button" aria-label="${ROOM_GAMES[id].name}"
            aria-pressed="false" tabindex="-1">
            <img src="${cover(id)}" alt="" width="1024" height="1536">
            <span class="library-box-spark edge-glow-sweep" aria-hidden="true"></span>
          </button>`).join('')}
        </div>
      </div>
    </section>
    <div class="library-foreground" aria-hidden="true">
      <div class="library-table"></div>
      <div class="library-leaves"></div>
    </div>`;

  const image = app.querySelector<HTMLImageElement>('.library-hero')!;
  const title = app.querySelector('.library-title [data-library-current]')!;
  const description = app.querySelector('.library-description [data-library-current]')!;
  const browse = app.querySelector<HTMLAnchorElement>('.library-browse')!;
  const meta = app.querySelectorAll<HTMLElement>('[data-meta]');
  const shelves = app.querySelector<HTMLElement>('.library-shelves')!;
  const boxes = [...shelves.querySelectorAll('button')];
  let selected = -1;

  function select(index: number) {
    if (index === selected) return;
    if (selected !== -1) {
      boxes[selected].setAttribute('aria-pressed', 'false');
      boxes[selected].removeAttribute('data-edge-glow');
      boxes[selected].tabIndex = -1;
    }
    selected = index;
    const id = roomGames[selected];
    const game = ROOM_GAMES[id];
    boxes[selected].setAttribute('aria-pressed', 'true');
    boxes[selected].setAttribute('data-edge-glow', '');
    boxes[selected].tabIndex = 0;
    title.textContent = game.name;
    description.innerHTML = descriptionMarkup(details[id].description);
    image.src = cover(id);
    browse.href = game.path;
    browse.setAttribute('aria-label', `Kambariai / Browse rooms: ${game.name}`);
    for (const item of meta) {
      item.querySelector('[data-library-current]')!.textContent = details[id][item.dataset.meta as 'players' | 'style' | 'genre'];
    }
  }

  for (const [index, box] of boxes.entries()) box.addEventListener('click', () => select(index));
  shelves.addEventListener('keydown', event => {
    const current = boxes.indexOf(event.target as HTMLButtonElement);
    if (current < 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    let next: number;
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = boxes.length - 1;
    else if (event.key === 'ArrowLeft') next = current - 1;
    else if (event.key === 'ArrowRight') next = current + 1;
    else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      const firstTop = boxes[0].offsetTop;
      const secondRow = boxes.findIndex(box => box.offsetTop !== firstTop);
      const columns = secondRow === -1 ? boxes.length : secondRow;
      next = current + (event.key === 'ArrowUp' ? -columns : columns);
    } else return;
    event.preventDefault();
    next = Math.max(0, Math.min(boxes.length - 1, next));
    select(next);
    boxes[next].focus({ preventScroll: true });
    boxes[next].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
  select(0);

  // Let the art load in parallel, but reveal the headings only in their final font.
  void loadLibraryFonts(libraryDisplayFont, librarySignFont).then(([displayReady, signReady]) => {
    app.classList.toggle('library-system-font', !displayReady);
    app.classList.toggle('library-chalk-font', signReady);
    app.querySelector('.library-loading')?.remove();
    app.classList.remove('library-awaiting-font');
  });
}
