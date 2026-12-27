import type { PictureCell, PictureKey } from '../shared/codenames-pictures.js';

export const cellLabels: Record<PictureCell, { symbol: string; name: string }> = {
  red: { symbol: 'R', name: 'Raudona / Red' },
  blue: { symbol: 'B', name: 'Mėlyna / Blue' },
  neutral: { symbol: 'N', name: 'Neutrali / Neutral' },
  assassin: { symbol: 'X', name: 'Žudikas / Assassin' },
};

export const keyPanel = `
  <section class="picture-key" id="picture-key" aria-labelledby="picture-key-title" hidden>
    <h2 id="picture-key-title">Slaptas raktas / Private key</h2>
    <p class="picture-key-legend muted">
      ${Object.values(cellLabels).map(({ symbol, name }) => `<span><strong>${symbol}</strong> ${name}</span>`).join('')}
    </p>
  </section>`;

export function mountPictureKey(app: HTMLElement) {
  const panel = app.querySelector<HTMLElement>('#picture-key')!;
  return (key?: PictureKey) => {
    panel.hidden = !key;
  };
}
