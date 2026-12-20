import type { LanternState } from '../shared/lantern.js';
import lantern from './lantern-stars.webp';
import lanternLarge from './lantern-stars-wide.webp';

export const flame = `<picture class="lantern-art" aria-hidden="true">
  <source media="(min-width: 60rem)" srcset="${lanternLarge}">
  <img src="${lantern}" width="184" height="236" alt="">
</picture>`;
export const escape = (value: string) => value.replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] ?? char));
export const element = <T extends HTMLElement = HTMLElement>(parent: ParentNode, selector: string) => parent.querySelector<T>(selector)!;

export function clock(element: HTMLElement) {
  let timer: number | undefined;
  let deadline: number | null = null;
  let end = 0;
  let phaseKey = '';
  let suspended = false;
  function tick() {
    window.clearTimeout(timer);
    element.hidden = deadline === null;
    if (deadline === null || suspended) return;
    const remaining = end - performance.now();
    const seconds = Math.max(0, Math.ceil(remaining / 1000));
    element.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    element.toggleAttribute('data-low-time', seconds <= 10);
    if (seconds) timer = window.setTimeout(tick, Math.max(1, remaining - 1000 * (seconds - 1)));
  }
  window.addEventListener('pagehide', () => { suspended = true; window.clearTimeout(timer); });
  window.addEventListener('pageshow', () => { suspended = false; tick(); });
  return (next: number | null = null, serverNow = 0, key = '') => {
    // Translate the server's deadline only on receipt, never during a local render.
    // Updates for the same phase can refine the clock but must not give time back.
    if (next !== null) {
      const estimatedEnd = performance.now() + next - serverNow;
      end = key === phaseKey && next === deadline ? Math.min(end, estimatedEnd) : estimatedEnd;
    }
    deadline = next;
    phaseKey = key;
    tick();
  };
}

export function renderCards(cards: string[], phone = false) {
  return `<ul class="lantern-cards ${phone ? 'lantern-cards-phone' : ''}" aria-label="Unique clues">${cards.map(text =>
    `<li class="lantern-slip" data-new-slip>${escape(text)}</li>`).join('')}</ul>`;
}

export function guesser(state: Pick<LanternState, 'roster' | 'round'>) { return state.roster.find(player => player.id === state.round?.guesser); }
export function writersFor(state: Pick<LanternState, 'roster' | 'round'>) { return state.roster.filter(player => player.id !== state.round?.guesser); }
export function reviewVotes(state: Pick<LanternState, 'roster' | 'round'>) {
  const connected = writersFor(state).filter(player => player.online);
  return { approved: connected.filter(player => player.approved).length, total: connected.length };
}
export function reviewProgress(state: Pick<LanternState, 'roster' | 'round'>) {
  const { approved, total } = reviewVotes(state);
  return total ? `${approved} of ${total} writers approved` : 'No writers connected';
}
export function nextVoteLabel(next: { ready: number; total: number }, final = false) {
  return `${final ? 'Final results' : 'Next round'} (${next.ready}/${next.total} ready)`;
}
export const outcomeLabels = { correct: 'Word found!', wrong: 'Not this time', pass: 'Passed', timeout: 'Time’s up', empty: 'No clues submitted', 'all-eliminated': 'All clues eliminated' };
