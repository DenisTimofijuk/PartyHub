import type { PictureCell, PictureKey } from '../shared/codenames-pictures.js';
import { teamName } from './pictures-setup.js';

export const cellLabels: Record<PictureCell, { symbol: string; name: string }> = {
  red: { symbol: 'R', name: 'Red' },
  blue: { symbol: 'B', name: 'Blue' },
  neutral: { symbol: 'N', name: 'Neutral' },
  assassin: { symbol: 'X', name: 'Assassin' },
};

export const keyPanel = `
  <section class="picture-key" id="picture-key" aria-label="Private spymaster key" hidden>
    <p id="picture-key-start" class="eyebrow"></p>
    <p class="picture-key-legend muted">
      ${Object.values(cellLabels).map(({ symbol, name }) => `<span><strong>${symbol}</strong> ${name}</span>`).join('')}
    </p>
  </section>`;

export function mountPictureKey(app: HTMLElement) {
  const panel = app.querySelector<HTMLElement>('#picture-key')!;
  const starter = panel.querySelector('#picture-key-start')!;
  return (key?: PictureKey) => {
    panel.hidden = !key;
    starter.textContent = key ? `Private spymaster key · ${teamName[key.startingTeam]} starts` : '';
  };
}
