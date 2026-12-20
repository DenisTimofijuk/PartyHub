import { connectRoom, mountEndRoom, showJoinLink } from '../../../client/rooms.js';
import { joinForm, mountPlayerJoin } from '../../../client/player-join.js';
import { libraryDisplayFont, librarySignFont, loadLibraryFonts } from '../../../client/library-fonts.js';
import { countUp, startFireworks } from '../../../client/celebration/effects.js';
import { createTurnHaptics } from '../../../client/turn-haptics.js';
import { CLUE_LIMIT, GUESS_LIMIT, type LanternSettings, type LanternState, type LanternPrivate,
  type LanternCard, type LanternReply } from '../shared/lantern.js';
import lantern from './lantern.webp';

const game = 'clue-lantern';
const path = '/clue-lantern';
const flame = `<img class="lantern-art" src="${lantern}" width="550" height="706" alt="">`;
const rules = `<ol class="lantern-rules">
  <li><b>Write in secret.</b> Everyone except the guesser gets the word in English and Lithuanian. With 3–4 players, each writer sends two different one-word clues. With 5–8, each sends one. Matching clues share one envelope.</li>
  <li><b>Review together.</b> Only writers see all clues. Group versions of the same word quietly, then tap Ready. There is no review timer.</li>
  <li><b>Open clues.</b> Up to two unique clues are free for 3 points. Spend a point for another clue, then one more to open all the rest. If every clue repeats, one opens automatically for 2 possible points.</li>
  <li><b>Make one guess.</b> You get one final attempt. Your answer can be multiple words, in English or Lithuanian. Lithuanian accents are optional. A miss, pass, or timeout earns no points. Then see who wrote what and swap roles.</li>
</ol>`;

const escape = (value: string) => value.replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] ?? char));
const element = <T extends HTMLElement = HTMLElement>(parent: ParentNode, selector: string) => parent.querySelector<T>(selector)!;
const end = '<button class="lantern-secondary" data-end-room type="button" hidden>End room</button>';

function theme(app: HTMLElement, phone: boolean) {
  document.body.classList.add('lantern-room', 'lantern-loading');
  app.classList.add('lantern-app', phone ? 'lantern-phone' : 'lantern-tv');
  const status = document.createElement('p');
  status.className = 'lantern-loader';
  status.role = 'status';
  status.textContent = 'Lighting the lantern…';
  app.before(status);
  void loadLibraryFonts(libraryDisplayFont, librarySignFont).then(([display, chalk]) => {
    document.body.classList.toggle('lantern-system', !display);
    document.body.classList.toggle('lantern-kalam', chalk);
    document.body.classList.remove('lantern-loading');
    status.remove();
  });
}

function clock(element: HTMLElement) {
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
  return (state?: LanternState) => {
    const next = state?.round?.deadline ?? null;
    // Translate the server's deadline only on receipt, never during a local render.
    // Updates for the same phase can refine the clock but must not give time back.
    const key = state?.round ? `${state.round.key}:${state.phase}` : '';
    if (next !== null && state) {
      const estimatedEnd = performance.now() + next - state.serverNow;
      end = key === phaseKey && next === deadline ? Math.min(end, estimatedEnd) : estimatedEnd;
    }
    deadline = next;
    phaseKey = key;
    tick();
  };
}

function renderCards(cards: LanternCard[], phone = false, previous: LanternCard[] = []) {
  return `<ul class="lantern-cards ${phone ? 'lantern-cards-phone' : ''}" aria-label="Clue cards">${cards.map(card => card.text
    ? `<li class="lantern-slip" ${previous[card.index]?.text ? '' : 'data-new-slip'}>${escape(card.text)}</li>`
    : '<li class="lantern-sealed"><span aria-hidden="true">✦</span><span class="lantern-sr">Locked clue</span></li>').join('')}</ul>`;
}

function score(state: LanternState) { return state.match ? `${state.match.score} / ${state.match.rounds * 3}` : '0'; }
function guesser(state: LanternState) { return state.roster.find(player => player.id === state.round?.guesser); }
function writersFor(state: LanternState) { return state.roster.filter(player => player.id !== state.round?.guesser); }
function reviewProgress(state: LanternState) {
  const connected = writersFor(state).filter(player => player.online);
  return connected.length ? `${connected.filter(player => player.ready).length} of ${connected.length} writers ready` : 'No writers connected';
}
const outcomeLabels = { correct: 'Word found!', wrong: 'Not this time', pass: 'Passed', timeout: 'Time’s up', empty: 'No clues submitted' };

function roundResult(round: NonNullable<LanternState['round']>, player?: string) {
  const result = round.result!;
  const title = result.outcome === 'correct' && player ? `${escape(player)} got it!` : outcomeLabels[result.outcome];
  const answer = `<div class="lantern-answer">
    <p class="lantern-kicker">${title} · +${result.earned} ${result.earned === 1 ? 'point' : 'points'}</p>
    <h2><span lang="en">${escape(result.target.en)}</span><span lang="lt">${escape(result.target.lt)}</span></h2>
    <p>${result.guess !== null ? `Final guess: <b>${escape(result.guess)}</b>` : 'No final guess'}</p>
  </div>`;
  const clues = result.clues.length ? `<ul class="lantern-result-clues" aria-label="All clues and authors">${result.clues.map(clue => `<li ${clue.used ? 'data-used' : ''}>
    <strong>${escape(clue.text)}</strong>
    ${clue.clues.map(({ text, author }) => `<span>${escape(text)} · ${escape(author)}</span>`).join('')}
    <small>${clue.used ? 'Shown' : 'Unopened'}${clue.manual ? ' · Grouped by writers' : clue.clues.length > 1 ? ' · Repeated' : ''}</small>
  </li>`).join('')}</ul>` : '';
  if (player === undefined) return answer + clues;
  const repeated = result.clues.find(clue => !clue.manual && clue.clues.length > 1);
  return `<div class="lantern-stage-play lantern-result-scene"><div class="lantern-pedestal">${flame}</div>
    <div class="lantern-scene-copy">${answer}${clues ? `<div class="lantern-rail">${clues}</div>` : ''}
    ${repeated ? `<p class="lantern-script">${repeated.clues.length} writers thought of <b>${escape(repeated.text)}</b>!</p>` : ''}</div></div>`;
}

function matchResult(state: LanternState) {
  const match = state.match!;
  return `<div class="lantern-finale">
    ${flame}
    <p class="lantern-kicker">Team results</p><h2>The final glow</h2>
    <p class="lantern-final-score"><strong data-final-score>${match.score}</strong> / ${match.rounds * 3}</p>
    <p>${match.correct} of ${match.rounds} correct · ${match.full} full-point rounds</p>
  </div>`;
}

function select<T extends number | string>(label: string, key: keyof LanternSettings,
  options: readonly T[], active: T, format: (value: T) => string = String) {
  return `<label>${label}<select name="${key}">${options.map(value => `<option value="${value}" ${value === active ? 'selected' : ''}>${format(value)}</option>`).join('')}</select></label>`;
}

function mountDisplay(app: HTMLElement, id: string) {
  document.title = 'Clue Lantern · PartyHub';
  app.innerHTML = `<header class="lantern-heading">
    <div><a class="lantern-brand" href="/">Party<span>Hub</span></a><h1>Clue Lantern</h1></div>
    <div class="lantern-meta"><span class="lantern-room-code">Room ${id.toUpperCase()}</span><strong id="lantern-clock" class="lantern-clock" aria-label="Time remaining" hidden></strong></div>
    <div class="lantern-links"><a href="${path}">Rooms</a>${end}</div>
  </header>
  <p id="lantern-display-message" class="lantern-notice" role="status"></p>
  <section id="lantern-lobby" class="lantern-lobby" hidden>
    <div class="lantern-panel lantern-lobby-main">
      <div class="lantern-intro">${flame}<div><p class="lantern-script">Light the way. Find the word.</p><h2>One team. One secret word.</h2>${rules}</div></div>
      <p class="lantern-kicker" id="lantern-count"></p><ul class="lantern-roster" id="lantern-lobby-roster"></ul>
      <div id="lantern-settings" hidden>
        <form id="lantern-options" aria-label="Match settings"></form>
        <button class="lantern-primary" id="lantern-start" type="button">Start game</button>
      </div>
      <p id="lantern-host-hint" hidden></p>
    </div>
    <aside class="lantern-panel lantern-qr"><h2>Join with your phone</h2>
      <img id="qr" width="320" height="320" alt="Scan to join Clue Lantern" hidden>
      <p id="qr-status">Preparing join link…</p><a id="join-link" hidden></a>
    </aside>
  </section>
  <section id="lantern-stage" class="lantern-stage lantern-panel" hidden>
    <canvas class="lantern-fireworks" aria-hidden="true" hidden></canvas>
    <div class="lantern-stage-top"><p id="lantern-round" class="lantern-kicker"></p><p id="lantern-score"></p></div>
    <div id="lantern-scene" class="lantern-scene"></div>
    <div class="lantern-stage-controls" id="lantern-stage-controls"></div>
  </section>`;
  theme(app, false);
  const socket = connectRoom(game, id);
  mountEndRoom(app, socket);
  void showJoinLink(game, id);

  const setTime = clock(element(app, '#lantern-clock'));
  const message = element(app, '#lantern-display-message');
  const lobby = element(app, '#lantern-lobby');
  const stage = element(app, '#lantern-stage');
  const scene = element(app, '#lantern-scene');
  const controls = element(app, '#lantern-stage-controls');
  const settings = element(app, '#lantern-settings');
  const form = element<HTMLFormElement>(app, '#lantern-options');
  const start = element<HTMLButtonElement>(app, '#lantern-start');
  let state: LanternState | undefined;
  let host = false, busy = false, sceneKey = '', optionsKey = '', controlsKey = '';
  let stopEffects = () => {};
  let cardsRound = 0, priorCards: LanternCard[] = [];

  function render() {
    if (!state) return;
    const { phase, roster, round, match } = state;
    lobby.hidden = phase !== 'lobby';
    stage.hidden = !lobby.hidden;
    if (phase === 'lobby') {
      element(app, '#lantern-count').textContent = `${roster.length} / 8 connected`;
      element(app, '#lantern-lobby-roster').innerHTML = roster.map(p => `<li>${escape(p.nickname)}</li>`).join('');
      settings.hidden = !host;
      const key = JSON.stringify(state.settings);
      if (optionsKey !== key) {
        optionsKey = key;
        const s = state.settings;
        form.innerHTML = select('Turns per player', 'turns', [1, 2, 3], s.turns)
          + select('Writing time', 'writing', [30, 45, 60], s.writing, n => `${n} s`)
          + select('Guessing time', 'guessing', [30, 45, 60], s.guessing, n => `${n} s`)
          + select('Difficulty', 'difficulty', ['easy', 'mixed', 'hard'], s.difficulty, v => v[0].toUpperCase() + v.slice(1));
      }
      start.disabled = !socket.connected || busy || roster.length < 3;
      for (const input of form.querySelectorAll('select')) input.disabled = busy || !socket.connected;
      const hint = element(app, '#lantern-host-hint');
      hint.hidden = host && roster.length >= 3;
      hint.textContent = roster.length < 3 ? 'At least three players are needed.' : 'Waiting for the host to start.';
    }
    element(app, '#lantern-round').textContent = round ? `Round ${round.number} / ${match!.rounds}`
      : phase === 'finished' ? 'Match complete' : '';
    element(app, '#lantern-score').textContent = match ? `Team score · ${score(state)}` : '';
    const action = host && phase === 'result' ? round!.number === match!.rounds ? 'Final results' : 'Next round'
      : host && phase === 'review' ? 'Finish review…' : host && phase === 'finished' ? 'Play again|Return to lobby' : '';
    if (controlsKey !== action) {
      controlsKey = action;
      controls.innerHTML = action ? action.split('|').map((label, index) =>
        `<button data-action="${index}" class="lantern-${index || phase === 'review' ? 'secondary' : 'primary'}" type="button">${label}</button>`).join('') : '';
    }
    for (const button of controls.querySelectorAll('button')) button.disabled = !socket.connected || busy;

    const guess = guesser(state);
    const key = JSON.stringify([phase, round?.key, round?.cards, round?.points, match?.key,
      phase === 'writing' || phase === 'review' ? roster : phase === 'guessing' ? guess?.online : null]);
    if (sceneKey === key) return;
    sceneKey = key;
    stopEffects();
    const previous = cardsRound === round?.key ? priorCards : [];
    cardsRound = round?.key ?? 0;
    priorCards = round?.cards ?? [];
    if (phase === 'writing' && round) {
      const writers = writersFor(state);
      const ready = writers.filter(p => p.submitted).length;
      scene.innerHTML = `<div class="lantern-stage-play lantern-writing" style="--lantern-progress:${ready / writers.length}">
        <div class="lantern-pedestal">${flame}</div><div class="lantern-scene-copy">
          <p class="lantern-kicker">Clue writing</p><h2>${escape(guess?.nickname ?? '')} will guess</h2>
          <ul class="lantern-envelopes" aria-label="Writer progress">${writers.map(p => `<li ${p.submitted ? 'data-sealed' : ''}>
            <div class="lantern-envelope" aria-hidden="true"><span>✦</span></div>
            <strong>${escape(p.nickname)}</strong><small>${p.submitted ? 'Submitted' : p.online ? 'Writing' : 'Offline'}</small>
          </li>`).join('')}</ul>
          <p class="lantern-progress-text">${ready} of ${writers.length} writers submitted${guess?.online ? '' : ' · Guesser offline'}</p>
        </div></div>`;
    } else if (phase === 'review') {
      scene.innerHTML = `<div class="lantern-stage-play lantern-review-scene">
        <div class="lantern-pedestal">${flame}</div><div class="lantern-scene-copy">
          <p class="lantern-kicker">Clue review</p><h2>Reviewing clues</h2>
          <p class="lantern-footnote">Writers are checking their associations on their phones.</p>
          <ul class="lantern-envelopes" aria-label="Writer readiness">${writersFor(state).map(player => `
            <li ${player.ready ? 'data-sealed' : ''}>
              <div class="lantern-envelope" aria-hidden="true"><span>${player.ready ? '✓' : '✦'}</span></div>
              <strong>${escape(player.nickname)}</strong><small>${!player.online ? 'Offline' : player.ready ? 'Ready' : 'Reviewing'}</small>
            </li>`).join('')}</ul>
          <p class="lantern-progress-text" role="status">${reviewProgress(state)}</p>
        </div></div>`;
    } else if (phase === 'guessing' && round) {
      scene.innerHTML = `<div class="lantern-stage-play lantern-guess-scene"><div class="lantern-pedestal">${flame}</div>
        <div class="lantern-scene-copy"><p class="lantern-kicker">Clues in the light</p>
        <h2>${escape(guess?.nickname ?? '')}, what’s the word?</h2>
        <div class="lantern-rail">${renderCards(round.cards, false, previous)}</div>
        <p class="lantern-progress-text">${round.points} possible points${guess?.online ? '' : ' · Guesser offline'}</p>
        <p class="lantern-footnote">Answer or open more clues from the guesser’s phone.</p></div></div>`;
    } else if (phase === 'result' && round) scene.innerHTML = roundResult(round, guess?.nickname ?? '');
    else if (phase === 'finished' && match) {
      scene.innerHTML = matchResult(state);
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const finishCount = countUp(element(scene, '[data-final-score]'), match.score, 150, 1000);
        const finishSparks = startFireworks(element<HTMLCanvasElement>(stage, 'canvas'), ['#ffc45c', '#d596fa'], 0, true);
        const stop = window.setTimeout(finishSparks, 5200);
        stopEffects = () => { window.clearTimeout(stop); finishCount(); finishSparks(); };
      }
    } else scene.replaceChildren();
  }

  async function send(action: () => Promise<LanternReply>) {
    if (!socket.connected || !host || busy) return;
    const connection = socket.id;
    busy = true;
    message.textContent = '';
    render();
    try {
      const result = await action();
      if (socket.id === connection && !result.ok) {
        message.textContent = result.message;
        optionsKey = '';
      }
    } catch { if (socket.id === connection) { message.textContent = 'Could not reach the room. Try again.'; optionsKey = ''; } }
    finally { busy = false; render(); }
  }
  form.addEventListener('change', () => {
    const data = new FormData(form);
    const options = { turns: Number(data.get('turns')), writing: Number(data.get('writing')),
      guessing: Number(data.get('guessing')), difficulty: data.get('difficulty') } as LanternSettings;
    void send(() => socket.timeout(4000).emitWithAck('lantern:settings', options));
  });
  start.addEventListener('click', () => void send(() => socket.timeout(4000).emitWithAck('lantern:start')));
  controls.addEventListener('click', event => {
    const target = (event.target as Element).closest<HTMLButtonElement>('button[data-action]');
    if (!target || !state) return;
    const key = state.round?.key;
    if (key !== undefined && state.phase === 'review') {
      if (window.confirm('Start guessing now with the current groups, even if some writers are not ready?')) {
        void send(() => socket.timeout(4000).emitWithAck('lantern:review-finish', { key }));
      }
    } else if (key !== undefined) void send(() => socket.timeout(4000).emitWithAck('lantern:next', { key }));
    else if (target.dataset.action === '1') void send(() => socket.timeout(4000).emitWithAck('lantern:lobby'));
    else void send(() => socket.timeout(4000).emitWithAck('lantern:start'));
  });
  socket.on('connect', () => { message.textContent = ''; socket.emit('lobby:watch'); });
  socket.on('room:role', value => { host = value; render(); });
  socket.on('lantern:state', value => { state = value; setTime(value); render(); });
  socket.on('disconnect', () => { message.textContent = 'Connection interrupted. Reconnecting…'; setTime(); render(); stopEffects(); });
  socket.on('connect_error', () => { message.textContent = 'Not connected. Waiting for the room…'; });
  window.addEventListener('pagehide', () => stopEffects());
}

function mountPhone(app: HTMLElement, id: string) {
  document.title = 'Clue Lantern · PartyHub';
  app.innerHTML = `<nav class="room-nav"><a class="back" href="${path}/join">← Switch room</a></nav>
    <p class="eyebrow">Room ${id.toUpperCase()}</p><h1>Clue Lantern</h1><div class="lantern-phone-emblem" aria-hidden="true">${flame}</div>
    ${joinForm('Aistė')}
    <p class="status" id="player-status" role="status"></p>
    <div id="waiting" hidden>
      <header class="lantern-phone-meta"><strong id="lantern-nickname"></strong><p id="lantern-phone-round"></p>
        <strong id="lantern-phone-clock" class="lantern-clock" aria-label="Time remaining" hidden></strong></header>
      <section id="lantern-console" class="lantern-panel edge-glow">
        <span class="edge-glow-sweep" aria-hidden="true"></span>
        <div id="lantern-phone-view"></div><p class="lantern-notice" id="lantern-error" role="status"></p>
      </section>
      <details class="lantern-phone-rules"><summary>How to play</summary>${rules}</details>
    </div>`;
  theme(app, true);
  const socket = connectRoom(game, id, true);
  const haptics = createTurnHaptics();
  const view = element(app, '#lantern-phone-view');
  const panel = element(app, '#lantern-console');
  const error = element(app, '#lantern-error');
  const setTime = clock(element(app, '#lantern-phone-clock'));
  let joined = false, busy = false, viewKey = '', cardKey = '';
  let state: LanternState | undefined;
  let priorCards: LanternCard[] = [];
  let priv: LanternPrivate | null = null;
  let reviewRevision = -1;
  const selectedGroups = new Set<number>();

  function render() {
    if (!joined || !state || !socket.connected) return;
    const { phase, round } = state;
    const mine = priv && priv.key === round?.key ? priv : null;
    const isWriting = phase === 'writing' && mine?.role === 'writer' && mine.target;
    const hasClues = Boolean(mine?.submitted?.length);
    const isGuessing = phase === 'guessing' && mine?.role === 'guesser';
    const review = phase === 'review' ? mine?.review : undefined;
    const actionable = Boolean(isWriting && !hasClues || isGuessing);
    if (!(phase === 'writing' || phase === 'guessing') || mine || phase === 'guessing') {
      haptics.update(`${round?.key ?? 0}:${phase}`, actionable);
    }
    panel.toggleAttribute('data-edge-glow', actionable);
    element(app, '#lantern-phone-round').textContent = round ? `Round ${round.number} / ${state.match!.rounds}` : phase === 'finished' ? 'Match complete' : 'In lobby';

    const key = `${round?.key ?? state.match?.key ?? 0}:${phase}:${mine?.role ?? ''}:${hasClues}:${Boolean(review)}`;
    if (key !== viewKey) {
      viewKey = key;
      cardKey = '';
      priorCards = [];
      reviewRevision = -1;
      selectedGroups.clear();
      error.textContent = '';
      if (isWriting && mine?.target) {
        const { en, lt } = mine.target;
        view.innerHTML = `<p class="lantern-kicker">Secret word · Slaptas žodis</p>
          <h2 class="lantern-target"><span lang="en">${escape(en)}</span><span lang="lt">${escape(lt)}</span></h2>
          ${hasClues ? `<p><b>Sealed:</b> ${mine.submitted!.map(escape).join(' · ')}</p><p>Watch the shared screen.</p>`
          : `<form data-clues>
            ${mine.slots === 2 ? '<p class="lantern-footnote" id="lantern-clue-hint">Write two different clues, one word in each field.</p>' : ''}
            ${Array.from({ length: mine.slots! }, (_, i) => `<label>Clue ${mine.slots === 1 ? '' : i + 1}<input name="clue" ${mine.slots === 2 ? 'aria-describedby="lantern-clue-hint"' : ''} maxlength="${CLUE_LIMIT}" placeholder="One word" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>`).join('')}
            <button type="submit" class="lantern-primary">Send ${mine.slots === 1 ? 'clue' : 'clues'}</button>
          </form>`}`;
      } else if (review && mine?.target) {
        view.innerHTML = `<p class="lantern-kicker">Clue review · Užuominų peržiūra</p>
          <h2 class="lantern-target"><span lang="en">${escape(mine.target.en)}</span><span lang="lt">${escape(mine.target.lt)}</span></h2>
          <p>Select clues to group. Don’t say them aloud.</p>
          <details class="lantern-review-help"><summary>What counts as a duplicate?</summary>
            <p>Group singular and plural forms, other grammatical forms, word families, spelling variations and direct translations. Leave words that are only related separate. Editing groups resets everyone’s Ready status.</p>
          </details>
          <ul class="lantern-review-groups" aria-label="Clues to review" data-review-groups></ul>
          <div class="lantern-review-actions">
            <button type="button" class="lantern-secondary" data-review-merge>Group as duplicates</button>
            <button type="button" class="lantern-secondary" data-review-split hidden>Separate group</button>
          </div>
          <p class="lantern-review-progress" role="status" data-review-progress></p>
          <button type="button" class="lantern-primary lantern-review-ready" data-review-ready></button>`;
      } else if (phase === 'review') {
        view.innerHTML = `${flame}<h2>${mine?.role === 'guesser' ? 'Get ready to guess!' : 'Reviewing clues'}</h2>
          <p>${mine?.role === 'guesser' ? 'Your teammates are reviewing their clues.' : 'Only the writers can review the clues.'}</p>`;
      } else if (isGuessing) {
        view.innerHTML = `<p class="lantern-kicker">Your guess · Tavo spėjimas</p><h2>Find the word</h2>
          <p id="lantern-potential"></p><div id="lantern-phone-cards"></div>
          <form data-guess><label>Your answer <span>EN / LT</span><input name="guess" aria-describedby="lantern-guess-hint" maxlength="${GUESS_LIMIT}" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>
            <p class="lantern-footnote" id="lantern-guess-hint">Multiple words are OK. Lithuanian accents are optional.</p>
            <button class="lantern-primary" type="submit">Guess</button>
          </form><div class="lantern-guess-actions"><button class="lantern-secondary" data-reveal type="button"></button>
            <button class="lantern-secondary" data-pass type="button">Give up</button></div>`;
      } else if (phase === 'writing') {
        view.innerHTML = `${flame}<h2>${mine?.role === 'guesser' ? 'You’re the guesser' : 'Waiting for your role…'}</h2><p>Watch the lantern while the clues are sealed.</p>`;
      } else if (phase === 'guessing') {
        view.innerHTML = '<h2>Clues are open</h2><p>Watch the shared screen. Only the guesser can open more clues or answer.</p><div id="lantern-phone-cards"></div>';
      } else if (phase === 'result' && round) {
        view.innerHTML = roundResult(round) + `<p>Team score: <b>${score(state)}</b></p>`;
      } else if (phase === 'finished') view.innerHTML = matchResult(state);
      else view.innerHTML = `${flame}<h2>Ready to play</h2><p>Read the rules below or watch the shared screen. The host starts the game.</p>`;
    }

    if (phase === 'guessing' && round) {
      const cards = element(view, '#lantern-phone-cards');
      const key = JSON.stringify(round.cards);
      if (cardKey !== key) {
        cardKey = key;
        cards.innerHTML = renderCards(round.cards, true, priorCards);
        priorCards = round.cards;
      }
      if (isGuessing) {
        element(view, '#lantern-potential').textContent = `${round.points} possible points · one final guess`;
        const reveal = element<HTMLButtonElement>(view, '[data-reveal]');
        reveal.hidden = !round.nextReveal;
        reveal.textContent = round.nextReveal === 'one' ? 'Reveal 1 clue → play for 2' : 'Reveal all → play for 1';
      }
    }
    for (const button of view.querySelectorAll('button')) button.disabled = busy;
    if (review) {
      if (reviewRevision !== review.revision) {
        reviewRevision = review.revision;
        selectedGroups.clear();
        element(view, '[data-review-groups]').innerHTML = review.groups.map(group => `<li>
          <button type="button" class="lantern-review-clue" aria-pressed="false" data-group-id="${group.id}" ${busy ? 'disabled' : ''}>
            <strong>${group.words.map(escape).join(' / ')}</strong>
            <small>${group.manual ? 'Grouped by writers' : group.repeated ? 'Automatic duplicate' : 'Unique'}</small>
          </button></li>`).join('');
      }
      for (const tile of view.querySelectorAll<HTMLButtonElement>('[data-group-id]')) {
        tile.setAttribute('aria-pressed', String(selectedGroups.has(Number(tile.dataset.groupId))));
      }
      const split = selectedGroups.size === 1 && review.groups.some(group => group.manual && selectedGroups.has(group.id));
      element<HTMLButtonElement>(view, '[data-review-merge]').disabled = busy || selectedGroups.size < 2;
      element<HTMLButtonElement>(view, '[data-review-split]').hidden = !split;
      element(view, '[data-review-progress]').textContent = reviewProgress(state);
      element(view, '[data-review-ready]').textContent = review.ready ? 'Undo ready' : 'Ready';
    }
  }

  function offline() {
    joined = false;
    state = undefined;
    priv = null;
    viewKey = '';
    panel.removeAttribute('data-edge-glow');
    view.replaceChildren();
    error.textContent = '';
    haptics.reset();
    setTime();
  }

  async function send(action: () => Promise<LanternReply>) {
    if (!joined || busy || !socket.connected) return;
    const connection = socket.id;
    const key = state?.round?.key;
    const phase = state?.phase;
    error.textContent = '';
    busy = true;
    render();
    try {
      const result = await action();
      if (!result.ok && socket.id === connection && key === state?.round?.key && phase === state?.phase) error.textContent = result.message;
    } catch {
      if (socket.id === connection && key === state?.round?.key && phase === state?.phase) error.textContent = 'Room did not respond. Try again.';
    } finally { busy = false; render(); }
  }

  mountPlayerJoin(game, id, socket, nickname => {
    joined = true;
    element(app, '#lantern-nickname').textContent = nickname;
    render();
  }, offline, offline);
  socket.on('connect', () => socket.emit('lobby:watch'));
  socket.on('lantern:state', value => { state = value; setTime(value); render(); });
  socket.on('lantern:private', value => { priv = value; render(); });

  view.addEventListener('submit', event => {
    event.preventDefault();
    const round = state?.round;
    if (!round || !(event.target instanceof HTMLFormElement)) return;
    const data = new FormData(event.target);
    if (event.target.hasAttribute('data-clues')) {
      const clues = data.getAll('clue').map(String);
      void send(() => socket.timeout(4000).emitWithAck('lantern:clues', { key: round.key, clues }));
    } else if (event.target.hasAttribute('data-guess')) {
      const guess = String(data.get('guess'));
      void send(() => socket.timeout(4000).emitWithAck('lantern:guess', { key: round.key, guess }));
    }
  });
  view.addEventListener('click', event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button');
    const round = state?.round;
    if (!button || !round) return;
    const review = state?.phase === 'review' && priv?.key === round.key ? priv.review : undefined;
    if (review) {
      const request = { key: round.key, revision: review.revision };
      if (button.hasAttribute('data-group-id')) {
        const id = Number(button.dataset.groupId);
        if (!selectedGroups.delete(id)) selectedGroups.add(id);
        render();
      } else if (button.hasAttribute('data-review-merge')) {
        const ids = [...selectedGroups];
        void send(() => socket.timeout(4000).emitWithAck('lantern:review-edit', { ...request, action: 'group', ids }));
      } else if (button.hasAttribute('data-review-split')) {
        const [id] = selectedGroups;
        void send(() => socket.timeout(4000).emitWithAck('lantern:review-edit', { ...request, action: 'split', id }));
      } else if (button.hasAttribute('data-review-ready')) {
        void send(() => socket.timeout(4000).emitWithAck('lantern:review-ready', { ...request, ready: !review.ready }));
      }
    } else if (button.hasAttribute('data-reveal')) {
      void send(() => socket.timeout(4000).emitWithAck('lantern:reveal', { key: round.key, points: round.points }));
    } else if (button.hasAttribute('data-pass') && window.confirm('Give up? This round will earn 0 points.')) {
      void send(() => socket.timeout(4000).emitWithAck('lantern:guess', { key: round.key, guess: null }));
    }
  });
}

export const lanternViews = {
  display: mountDisplay,
  player: mountPhone,
  directory: { title: 'Clue Lantern rooms', lead: 'Light the way. Find the word. A cooperative game for 3–8 players.' },
};
