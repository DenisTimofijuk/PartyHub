import type { RoomGame } from '../shared/lobby.js';

// Static examples only: never render a live target, role or assignment in help.
const step = (visual: string, lt: string, en: string) =>
  `<li><div class="quick-visual" aria-hidden="true">${visual}</div><strong lang="lt">${lt}</strong><small lang="en">${en}</small></li>`;
const sketchExample = `<svg viewBox="0 0 280 112" role="img" aria-label="Dvi piešinio dalys sujungiamos per raudonus taškus / Two drawing parts join at red dots">
  <g stroke="#382d32" stroke-width="2.8" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <rect x="3" y="4" width="60" height="49" rx="4" stroke="#ad8059" stroke-dasharray="4 3"/>
    <path d="M25 42 13 32 23 22 17 10 34 19 43 14 49 24 55 31M25 42 55 43"/><circle cx="27" cy="27" r="1" fill="#382d32"/>
    <rect x="3" y="58" width="111" height="50" rx="4" stroke="#ad8059" stroke-dasharray="4 3"/>
    <path d="M14 69Q51 61 78 71L86 79 82 101 73 101 70 84 44 85 36 102 27 102 32 84 14 81M86 79Q108 73 103 99"/>
    <g fill="#e24f50" stroke="none"><circle cx="55" cy="31" r="3"/><circle cx="55" cy="43" r="3"/><circle cx="14" cy="69" r="3"/><circle cx="14" cy="81" r="3"/></g>
    <path d="M121 56h18m-6-6 6 6-6 6" stroke="#99632a"/>
    <rect x="150" y="4" width="127" height="104" rx="5" stroke="#ad8059"/>
    <path d="M174 63 162 53 172 43 166 31 183 40 192 35 198 45 204 52Q224 44 251 54L259 62 255 84 246 84 243 67 217 68 209 85 200 85 205 67 204 64 174 63M259 62Q275 56 270 82"/><circle cx="176" cy="48" r="1" fill="#382d32"/>
  </g></svg>`;
const steps: Record<RoomGame, string> = {
  'music-timeline': step('♫ ▶', 'Pasirink dainą ir klausykis', 'Choose a song and listen') + step('1950 &nbsp; ← ♪ → &nbsp; 1980', 'Nutempk kortą į tinkamą vietą', 'Drag the card between the right years') + step('✓ &nbsp; 0', 'Pirmas be kortų laimi', 'First without cards wins'),
  'micro-racing': step('↔ &nbsp; ↕', 'Vairuok ir greitėk', 'Steer, accelerate and brake') + step('🏁', 'Pirmas finišuok', 'Race to the finish'),
  'codenames-pictures': step('💬 &nbsp; „Jūra“ · 2', 'Vadas: žodis + skaičius', 'Spymaster: word + count') + step('▦ &nbsp; ✓', 'Komanda: sutarkite dėl kortos', 'Operatives: agree on a card') + step('🟦 🟥 ⚠', 'Raskite savas kortas. Venkite žudiko.', 'Find your team’s cards. Avoid the assassin.'),
  'split-sketch': step(sketchExample, 'Piešk savo dalį. Taškai nurodo sujungimus.', 'Draw your part. Dots show where the pieces connect.') + step('👁 &nbsp; 💬', 'Spėjikas: atpažink bendrą piešinį', 'Guesser: name the combined picture'),
  'clue-lantern': step('🔒 &nbsp; KATĖ', 'Rašyk slaptas vieno žodžio užuominas', 'Write secret one-word clues') + step('<s>pienas · pienas</s><br>✓ murkia', 'Sutarkite, kurios kartojasi. Jos pašalinamos.', 'Agree on duplicates. They are eliminated.') + step('💬 &nbsp; „Katė?“', 'Spėjikui – vienas bandymas', 'Guesser gets one attempt'),
  'sound-sabotage': step('🎧 &nbsp; ♪', 'Kūrėjas: parink vietai tinkamą garsą', 'Designer: choose a fitting sound') + step('🎭 &nbsp; ♪', 'Sabotuotojas: suklaidink spėjiką', 'Saboteur: mislead the guesser') + step('▶ &nbsp; ❔', 'Spėjikas: klausyk ir pasirink vietą', 'Guesser: listen and pick the place'),
};

export function quickStart(game: RoomGame) {
  return `<p class="quick-example">Pavyzdys <small lang="en">/ Example</small></p><ol class="quick-steps">${steps[game]}</ol>`;
}

export function quickStartHelp(game: RoomGame) {
  return `<details class="quick-help"><summary>Kaip žaisti <small lang="en">/ How to play</small></summary>${quickStart(game)}</details>`;
}
