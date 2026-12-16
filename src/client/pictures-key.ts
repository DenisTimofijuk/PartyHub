import type { PictureCell, PictureKey } from '../shared/codenames-pictures.js';
import { teamName } from './pictures-setup.js';

const labels: Record<PictureCell, { symbol: string; name: string }> = {
  red: { symbol: 'R', name: 'Red' },
  blue: { symbol: 'B', name: 'Blue' },
  neutral: { symbol: 'N', name: 'Neutral' },
  assassin: { symbol: 'X', name: 'Assassin' },
};

export const keyPanel = `
  <section class="picture-key" id="picture-key" aria-label="Private spymaster key" hidden>
    <p id="picture-key-start" class="eyebrow"></p>
    <p class="picture-key-legend muted">
      ${Object.values(labels).map(({ symbol, name }) => `<span><strong>${symbol}</strong> ${name}</span>`).join('')}
    </p>
  </section>`;

export function mountPictureKey(app: HTMLElement) {
  const panel = app.querySelector<HTMLElement>('#picture-key')!;
  const starter = panel.querySelector('#picture-key-start')!;
  const tiles = [...app.querySelectorAll<HTMLElement>('.pictures-board li')];
  let shown: PictureKey | undefined;

  return (key?: PictureKey) => {
    if (key === shown) return;
    shown = key;
    panel.hidden = !key;
    starter.textContent = key ? `Private spymaster key · ${teamName[key.startingTeam]} starts` : '';
    tiles.forEach((tile, index) => {
      const number = String(index + 1).padStart(2, '0');
      const cell = key?.cells[index];
      tile.textContent = number;
      if (cell) {
        tile.dataset.pictureCell = cell;
        tile.setAttribute('aria-label', `Card ${number}: ${labels[cell].name}`);
        const marker = document.createElement('span');
        marker.className = 'picture-cell-mark';
        marker.setAttribute('aria-hidden', 'true');
        marker.textContent = labels[cell].symbol;
        tile.append(marker);
      } else {
        delete tile.dataset.pictureCell;
        tile.removeAttribute('aria-label');
      }
    });
  };
}
