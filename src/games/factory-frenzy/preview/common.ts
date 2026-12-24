import { libraryDisplayFont, loadLibraryFonts } from '../../../client/library-fonts.js';
import '../../../client/library-theme.css';
import './style.css';

export const preview = document.querySelector<HTMLElement>('#preview')!;

export function header(screen: string, controls: string) {
  return `<header class="masthead">
    <div><p class="eyebrow brand">Party<span>Hub</span> <b>·</b> <span>R01 / ${screen}</span></p>
    <h1>Factory Frenzy</h1></div>
    <nav aria-label="Prototype controls">${controls}</nav>
  </header>`;
}

export async function reveal() {
  const [ready] = await loadLibraryFonts(libraryDisplayFont);
  if (!ready) document.body.classList.add('system-font');
  document.querySelector('#loading')?.remove();
  preview.hidden = false;
}
