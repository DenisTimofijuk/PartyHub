import { quickStart } from '../../../client/quick-start.js';

export const pictureRules = `<button class="room-button picture-rules-button" type="button"
  aria-haspopup="dialog" aria-controls="picture-rules-dialog">
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
    <path d="M12 5v15M12 5C9 3 6 3 3 4v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1Z"/>
  </svg>
  Taisyklės <small lang="en">/ Rules</small>
</button>`;

export function mountPictureRules(app: HTMLElement) {
  app.insertAdjacentHTML('beforeend', `<dialog id="picture-rules-dialog" class="picture-rules-dialog"
    aria-labelledby="picture-rules-title">
    <header>
      <h2 id="picture-rules-title">Codenames: Pictures · Taisyklės</h2>
      <form method="dialog"><button class="room-button" autofocus>Uždaryti / Close</button></form>
    </header>
    <div class="picture-rules-content" tabindex="0" role="region" aria-label="Game rules">
      ${quickStart("codenames-pictures")}
      <h3>Komandos / Set up</h3><p>Pasirinkite raudonus arba mėlynus. Kiekvienai komandai reikia vado ir bent vieno agento. Tik vadai mato slaptą kortų raktą.</p>
      <p>Join Red or Blue. Each team needs a spymaster and at least one operative. Only the two spymasters see the secret key for the 20 cards. The starting team has eight agents to find; the other has seven. The board also hides four bystanders and one assassin.</p>

      <h3>Užuomina / Give one clue</h3><p>Vadas duoda vieną žodį ir skaičių, kiek savų kortų jis apibūdina. Negalima nurodyti pozicijų ar numerių.</p>
      <p>The active spymaster gives one word and a number: how many of their team's cards the word describes. Clues are about what's in the pictures, not their positions, numbers or shading. Don't give extra hints. Numbered placeholders are used when no playable local deck is available.</p>

      <h3>Spėkite kartu / Guess together</h3><p>Agentai privalo spėti bent kartą. Galima spėti iki užuominos skaičiaus + 1. Visi prisijungę agentai turi pasirinkti tą pačią kortą. Po 3 sekundžių korta atverčiama; iki tol galima pakeisti pasirinkimą. Po spėjimo visi gali balsuoti baigti ėjimą.</p>
      <p>Operatives must make at least one guess. A clue of 2 allows up to 3 guesses; you can use any of them to follow up on an earlier clue. You don't get another clue in the same turn.</p>
      <p>In PartyHub, all connected operatives on the active team must pick the same card. Agreement starts a three-second countdown. Tap your choice again or pick another to cancel that guess. After a committed guess, you can all choose <strong>End turn</strong> instead, with the same countdown.</p>

      <h3>Rezultatas / Reveal cards and win</h3><p>Sava korta – tęskite, jei dar galite. Neutrali ar priešininko – ėjimas baigiasi. Žudiko korta – iškart pralaimite. Laimi pirmoji visas savo kortas radusi komanda.</p>
      <ul>
        <li><strong>Your agent:</strong> Keep guessing if you have guesses left, or end the turn.</li>
        <li><strong>Bystander or other team's agent:</strong> The turn ends. An opposing agent counts for that team.</li>
        <li><strong>Assassin:</strong> Your team loses immediately.</li>
      </ul>
      <p>Reveals stay on the board. The turn passes when guesses run out. The first team to find all its agents wins, even if the other team reveals its final agent.</p>
      <p><a href="/codenames-pictures/rulebook.pdf" target="_blank" rel="noopener noreferrer">Oficialios taisyklės / Official rules (PDF)</a></p>
    </div>
  </dialog>`);
  const dialog = app.querySelector<HTMLDialogElement>('#picture-rules-dialog')!;
  app.querySelector('.picture-rules-button')!.addEventListener('click', () => dialog.showModal());
}
