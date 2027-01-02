import { quickStart } from '../../../client/quick-start.js';
import { connectRoom, mountEndRoom, showJoinLink } from '../../../client/rooms.js';
import { joinForm, mountPlayerJoin } from '../../../client/player-join.js';
import { libraryDisplayFont, librarySignFont, loadLibraryFonts } from '../../../client/library-fonts.js';
import { countUp, startFireworks } from '../../../client/celebration/effects.js';
import { createTurnHaptics } from '../../../client/turn-haptics.js';
import { CLUE_LIMIT, GUESS_LIMIT, LANTERN_MINUTES, LANTERN_TEAMS, type LanternSettings, type LanternState, type LanternPrivate,
  type LanternReply } from '../shared/lantern.js';
import { localizedTeam, clock, element, escape, flame, guesser, outcomeLabels, renderCards, reviewProgress, reviewVotes, nextVoteLabel, writersFor } from './lantern-view.js';
import { mountLanternBattle, renderTeams } from './lantern-battle.js';

const game = 'clue-lantern';
const path = '/clue-lantern';
const rules = `<ol class="lantern-rules">
  <li><b lang="lt">Rašyk.</b> Visi, išskyrus spėjiką, mato slaptą žodį. Jei komandoje 2–4 žmonės, rašyk dvi skirtingas vieno žodžio užuominas, jei 5–8 – vieną. <br><b>Write in secret.</b> Everyone except the guesser gets the word in English and Lithuanian. With 2–4 people on a team, each writer sends two different one-word clues. With 5–8, each sends one. Matching clues share one envelope.</li>
  <li><b lang="lt">Peržiūrėkite.</b> Sujunkite vienodas užuominas ir visi patvirtinkite grupes. Pakeitimai atšaukia patvirtinimus. Komandų kovos laikas nesustoja, vienas rašytojas peržiūrą praleidžia. <br><b>Review together.</b> Only writers see all clues. Group versions of the same word quietly. Approve the complete grouping to confirm the grey exclusions. Any edit resets approvals. There is no review timer. In Team Battle, the match clock keeps running; a solo writer skips review.</li>
  <li><b lang="lt">Atverkite.</b> Visos pasikartojančios užuominos pašalinamos. Jei neliko nė vienos, taškų nėra. <br><b>Show unique clues.</b> All duplicates are eliminated. The guesser sees every remaining clue at once. If none remain, skip guessing and score zero.</li>
  <li><b lang="lt">Spėk.</b> Vienas bandymas lietuviškai arba angliškai. Teisingai – 1 taškas. Visi balsuoja dėl kito raundo. Komandų kovoje laimi daugiau taškų surinkusi komanda. <br><b>Make one guess.</b> You get one final attempt. Your answer can be multiple words, in English or Lithuanian. Lithuanian accents are optional. A correct answer earns one point; a miss, pass, or timeout earns zero. Then see who wrote what. Everyone on your side votes on their phone before the next round. In Team Battle, most correct guesses before time runs out wins.</li>
</ol>`;

const end = '<button class="lantern-secondary" data-end-room type="button" hidden>Baigti / End room</button>';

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

function score(state: LanternState) { return state.match ? `${state.match.score} / ${state.match.rounds}` : '0'; }

function roundResult(round: NonNullable<LanternState['round']>, player?: string, action = '') {
  const result = round.result!;
  const title = result.outcome === 'correct' && player ? `${escape(player)} got it!` : outcomeLabels[result.outcome];
  const answer = `<div class="lantern-answer">
    <p class="lantern-kicker">${title} · +${result.earned} ${result.earned === 1 ? 'point' : 'points'}</p>
    <h2><span lang="lt">${escape(result.target.lt)}</span><span lang="en">${escape(result.target.en)}</span></h2>
    <p>${result.guess !== null ? `Spėjimas / Guess: <b>${escape(result.guess)}</b>` : 'Neatsakyta / No guess'}</p>
  </div>`;
  const clues = result.clues.length ? `<ul class="lantern-result-clues" aria-label="All clues and authors">${result.clues.map(clue => `<li ${clue.eliminated ? 'data-eliminated' : 'data-used'}>
    <strong>${escape(clue.text)}</strong>
    ${clue.clues.map(({ text, author }) => `<span>${escape(text)} · ${escape(author)}</span>`).join('')}
    <small>${clue.eliminated ? 'Pašalinta / Eliminated' : 'Parodyta / Shown'}${clue.manual ? ' · Grouped by writers' : clue.eliminated ? ' · Automatic duplicate' : ''}</small>
  </li>`).join('')}</ul>` : '';
  if (player === undefined) return answer + action;
  return `<div class="lantern-stage-play lantern-result-scene"><div class="lantern-pedestal">${flame}</div>
    <div class="lantern-scene-copy">${answer}${clues ? `<div class="lantern-rail">${clues}</div>` : ''}
</div></div>`;
}

function matchResult(state: LanternState) {
  const match = state.match!;
  return `<div class="lantern-finale">
    ${flame}
    <p class="lantern-kicker">Rezultatai / Results</p><h2>Galutinis rezultatas / Final score</h2>
    <p class="lantern-final-score"><strong data-final-score>${match.score}</strong> / ${match.rounds}</p>
    <p>${match.correct} of ${match.rounds} correct</p>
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
    <div class="lantern-meta"><span class="lantern-room-code">Kambarys ${id.toUpperCase()}</span><span class="lantern-battle-brand">✦ Team Battle ✦</span><strong id="lantern-clock" class="lantern-clock" aria-label="Time remaining" hidden></strong></div>
    <div class="lantern-links"><a href="${path}">Kambariai / Rooms</a>${end}</div>
  </header>
  <p id="lantern-display-message" class="lantern-notice" role="status"></p>
  <section id="lantern-lobby" class="lantern-lobby" hidden>
    <div class="lantern-panel lantern-lobby-main">
      <div class="lantern-intro">${flame}<div><p class="lantern-script">Atspėk žodį / Find the word</p><h2>Vienas slaptas žodis / One secret word</h2>${quickStart(game)}<details class="quick-help"><summary>Visos taisyklės / Full rules</summary>${rules}</details></div></div>
      <p class="lantern-kicker" id="lantern-count"></p><ul class="lantern-roster" id="lantern-lobby-roster"></ul>
      <div id="lantern-lobby-teams" class="lantern-lobby-teams" hidden></div>
      <div id="lantern-settings" hidden>
        <form id="lantern-options" aria-label="Match settings"></form>
        <div class="lantern-lobby-actions"><button class="lantern-primary" id="lantern-start" type="button">Pradėti / Start</button>
          <div id="lantern-shuffle-wrap" hidden><span>Maišyti komandas / Shuffle</span>
            <button type="button" class="lantern-primary" id="lantern-shuffle" aria-label="Randomize teams" title="Randomize teams">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h3c4 0 8 12 12 12h3m-4-4 4 4-4 4M3 18h3c4 0 8-12 12-12h3m-4-4 4 4-4 4"/></svg></button>
          </div></div>
      </div>
      <p id="lantern-host-hint" hidden></p>
    </div>
    <aside class="lantern-panel lantern-qr"><h2>Prisijunk telefonu / Join</h2>
      <img id="qr" width="320" height="320" alt="Scan to join Clue Lantern" hidden>
      <p id="qr-status">Ruošiama nuoroda…</p><a id="join-link" hidden></a>
    </aside>
  </section>
  <section id="lantern-stage" class="lantern-stage lantern-panel" hidden>
    <canvas class="lantern-fireworks" aria-hidden="true" hidden></canvas>
    <div class="lantern-stage-top"><p id="lantern-round" class="lantern-kicker"></p><p id="lantern-score"></p></div>
    <div id="lantern-scene" class="lantern-scene"></div>
    <ul id="lantern-stage-roster" class="lantern-roster" aria-label="Player connections"></ul><p id="lantern-vote-status" class="lantern-vote-status" role="status" hidden></p>
    <div class="lantern-stage-controls" id="lantern-stage-controls"></div>
  </section>
  <div id="lantern-battle" hidden></div>`;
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
  const shuffle = element<HTMLButtonElement>(app, '#lantern-shuffle');
  const battleDisplay = mountLanternBattle(element(app, '#lantern-battle'));
  let state: LanternState | undefined;
  let host = false, busy = false, sceneKey = '', optionsKey = '', controlsKey = '';
  let stopEffects = () => {};

  function render() {
    if (!state) return;
    const { phase, roster, round, match } = state;
    lobby.hidden = phase !== 'lobby';
    stage.hidden = !lobby.hidden || Boolean(state.battle);
    app.classList.toggle('lantern-battle-live', Boolean(state.battle?.deadline));
    app.classList.toggle('lantern-battle-finished', Boolean(state.battle && phase === 'finished'));
    battleDisplay.render(state.battle, state.serverNow, host, busy || !socket.connected);
    if (state.battle) {
      sceneKey = '';
      controlsKey = '';
      stopEffects();
      return;
    }
    if (phase === 'lobby') {
      element(app, '#lantern-count').textContent = `${roster.length} / 8 connected`;
      element(app, '#lantern-lobby-roster').innerHTML = roster.map(p => `<li>${escape(p.nickname)}</li>`).join('');
      settings.hidden = !host;
      const teamMode = state.settings.mode === 'battle';
      element(app, '.lantern-intro h2').textContent = teamMode ? 'Dvi komandos / Two teams' : 'Vienas slaptas žodis / One secret word';
      const teamBoard = element(app, '#lantern-lobby-teams');
      teamBoard.hidden = !teamMode;
      if (teamMode) teamBoard.innerHTML = renderTeams(roster);
      element(app, '#lantern-lobby-roster').hidden = teamMode;
      element(app, '#lantern-shuffle-wrap').hidden = !teamMode;
      shuffle.disabled = !socket.connected || busy || roster.length < 4;
      const key = JSON.stringify(state.settings);
      if (optionsKey !== key) {
        optionsKey = key;
        const s = state.settings;
        form.innerHTML = select('Režimas / Mode', 'mode', ['cooperative', 'battle'], s.mode, value => value === 'battle' ? 'Komandų kova / Team Battle' : 'Bendras / Co-op')
          + (teamMode ? select('Trukmė / Duration', 'minutes', LANTERN_MINUTES, s.minutes, n => `${n} min`)
            : select('Ėjimai žaidėjui / Turns', 'turns', [1, 2, 3], s.turns))
          + select('Rašymo laikas / Writing', 'writing', [30, 45, 60], s.writing, n => `${n} s`)
          + select('Spėjimo laikas / Guessing', 'guessing', [30, 45, 60], s.guessing, n => `${n} s`)
          + select('Lygis / Difficulty', 'difficulty', ['easy', 'mixed', 'hard'], s.difficulty, v => ({ easy: "Lengvas / Easy", mixed: "Mišrus / Mixed", hard: "Sunkus / Hard" })[v]);
      }
      const valid = teamMode ? roster.every(player => player.team) &&
        LANTERN_TEAMS.every(team => roster.filter(player => player.team === team).length >= 2) : roster.length >= 3;
      start.disabled = !socket.connected || busy || !valid;
      for (const input of form.querySelectorAll('select')) input.disabled = busy || !socket.connected;
      const hint = element(app, '#lantern-host-hint');
      hint.hidden = host && valid;
      hint.textContent = valid ? 'Waiting for the host to start.' : teamMode
        ? 'Assign everyone to a team, with at least two on each.' : 'At least three players are needed.';
    }
    element(app, '#lantern-round').textContent = round ? `Raundas ${round.number} / ${match!.rounds}`
      : phase === 'finished' ? 'Žaidimas baigtas / Finished' : '';
    element(app, '#lantern-score').textContent = match ? `Taškai / Score · ${score(state)}` : '';
    const stageRoster = element(app, '#lantern-stage-roster');
    stageRoster.hidden = phase === 'finished' || phase === 'lobby';
    stageRoster.innerHTML = roster.map(p => `<li><span class="connection-dot" data-online="${p.online}" role="img" aria-label="${p.online ? 'Prisijungęs / Online' : 'Atsijungęs / Offline'}"></span> ${escape(p.nickname)}${p.online ? '' : ' · Atsijungęs'}</li>`).join('');
    const votes = element(app, '#lantern-vote-status');
    votes.hidden = !round?.next;
    votes.textContent = round?.next ? nextVoteLabel(round.next, round.number === match?.rounds) : '';
    const action = host && round?.pausedMs !== undefined ? 'Nutraukti / Cancel game' : host && phase === 'review' ? 'Baigti peržiūrą / Finish review' : host && phase === 'finished' ? 'Dar kartą / Replay|Į laukiamąjį / Lobby' : '';
    if (controlsKey !== action) {
      controlsKey = action;
      controls.innerHTML = action ? action.split('|').map((label, index) =>
        `<button data-action="${index}" class="lantern-${index || phase === 'review' ? 'secondary' : 'primary'}" type="button">${label}</button>`).join('') : '';
    }
    for (const button of controls.querySelectorAll('button')) button.disabled = !socket.connected || busy;

    const guess = guesser(state);
    const key = JSON.stringify([phase, round?.key, match?.key,
      phase === 'writing' || phase === 'review' ? roster : phase === 'guessing' ? [guess?.online, round?.pausedMs !== undefined] : null]);
    if (sceneKey === key) return;
    sceneKey = key;
    stopEffects();
    if (phase === 'writing' && round) {
      const writers = writersFor(state);
      const ready = writers.filter(p => p.submitted).length;
      scene.innerHTML = `<div class="lantern-stage-play lantern-writing" style="--lantern-progress:${ready / writers.length}">
        <div class="lantern-pedestal">${flame}</div><div class="lantern-scene-copy">
          <p class="lantern-kicker">Rašomos užuominos / Writing</p><h2>${escape(guess?.nickname ?? '')} – spėjikas / guesser</h2>
          <ul class="lantern-envelopes" aria-label="Writer progress">${writers.map(p => `<li ${p.submitted ? 'data-sealed' : ''}>
            <div class="lantern-envelope" aria-hidden="true"><span>✦</span></div>
            <strong>${escape(p.nickname)}</strong><small>${p.submitted ? 'Pateikta' : p.online ? 'Rašo' : 'Atsijungęs'}</small>
          </li>`).join('')}</ul>
          <p class="lantern-progress-text">${ready} of ${writers.length} writers submitted${guess?.online ? '' : ' · Guesser offline'}</p>
        </div></div>`;
    } else if (phase === 'review') {
      scene.innerHTML = `<div class="lantern-stage-play lantern-review-scene">
        <div class="lantern-pedestal">${flame}</div><div class="lantern-scene-copy">
          <p class="lantern-kicker">Peržiūra / Review</p><h2>Tikrinamos užuominos / Reviewing</h2>
          <p class="lantern-footnote">Rašytojai tikrina užuominas / Writers review.</p>
          <ul class="lantern-envelopes" aria-label="Writer readiness">${writersFor(state).map(player => `
            <li ${player.approved ? 'data-sealed' : ''}>
              <div class="lantern-envelope" aria-hidden="true"><span>${player.approved ? '✓' : '✦'}</span></div>
              <strong>${escape(player.nickname)}</strong><small>${!player.online ? 'Atsijungęs' : player.approved ? 'Patvirtino' : 'Tikrina'}</small>
            </li>`).join('')}</ul>
          <p class="lantern-progress-text" role="status">${reviewProgress(state)}</p>
        </div></div>`;
    } else if (phase === 'guessing' && round) {
      scene.innerHTML = `<div class="lantern-stage-play lantern-guess-scene"><div class="lantern-pedestal">${flame}</div>
        <div class="lantern-scene-copy"><p class="lantern-kicker">Užuominos / Clues</p>
        <h2>${escape(guess?.nickname ?? '')}, koks žodis? / What’s the word?</h2>
        <div class="lantern-rail">${renderCards(round.cards)}</div>
        <p class="lantern-progress-text">${round.cards.length} unique ${round.cards.length === 1 ? 'clue' : 'clues'}${guess?.online ? '' : ' · Guesser offline'}</p>
        <p class="lantern-footnote">${round.pausedMs !== undefined ? '⏸ Laukiama / Waiting: ' + escape(guess?.nickname ?? '') : 'Spėk telefone / Guess on your phone.'}</p></div></div>`;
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
    if (!state) return;
    const options = { ...state.settings, mode: data.get('mode'),
      ...(data.has('turns') ? { turns: Number(data.get('turns')) } : {}),
      ...(data.has('minutes') ? { minutes: Number(data.get('minutes')) } : {}),
      writing: Number(data.get('writing')), guessing: Number(data.get('guessing')), difficulty: data.get('difficulty') } as LanternSettings;
    void send(() => socket.timeout(4000).emitWithAck('lantern:settings', options));
  });
  start.addEventListener('click', () => void send(() => socket.timeout(4000).emitWithAck('lantern:start')));
  shuffle.addEventListener('click', () => void send(() => socket.timeout(4000).emitWithAck('lantern:shuffle')));
  element(app, '#lantern-battle').addEventListener('click', event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button[data-battle-action]');
    if (!button || !state?.battle) return;
    const action = button.dataset.battleAction;
    if (action === 'replay') void send(() => socket.timeout(4000).emitWithAck('lantern:start'));
    else if (action === 'lobby') void send(() => socket.timeout(4000).emitWithAck('lantern:lobby'));
    else {
      const team = action === 'red' ? 'red' : 'blue';
      const key = state.battle.teams[team]?.round?.key;
      if (key !== undefined && window.confirm(`Finish ${localizedTeam(team)}’s review with the current groups?`)) {
        void send(() => socket.timeout(4000).emitWithAck('lantern:review-finish', { key }));
      }
    }
  });
  controls.addEventListener('click', event => {
    const target = (event.target as Element).closest<HTMLButtonElement>('button[data-action]');
    if (!target || !state) return;
    const key = state.round?.key;
    if (state.round?.pausedMs !== undefined) {
      if (confirm('Nutraukti žaidimą? / Cancel game?')) void send(() => socket.timeout(4000).emitWithAck('lantern:lobby'));
    } else if (key !== undefined && state.phase === 'review') {
      if (window.confirm('Start guessing now with the current groups, even if some writers have not approved?')) {
        void send(() => socket.timeout(4000).emitWithAck('lantern:review-finish', { key }));
      }
    } else if (state.phase === 'finished') {
      if (target.dataset.action === '1') void send(() => socket.timeout(4000).emitWithAck('lantern:lobby'));
      else void send(() => socket.timeout(4000).emitWithAck('lantern:start'));
    }
  });
  socket.on('connect', () => { message.textContent = ''; socket.emit('lobby:watch'); });
  socket.on('room:role', value => { host = value; render(); });
  socket.on('lantern:state', value => { state = value; setTime(value.battle?.deadline ?? value.round?.deadline, value.serverNow, value.battle
    ? `match:${value.battle.key}` : `${value.round?.key}:${value.phase}`, value.battle ? undefined : value.round?.pausedMs); render(); });
  socket.on('disconnect', () => { message.textContent = 'Connection interrupted. Reconnecting…'; setTime(); render(); battleDisplay.offline(); stopEffects(); });
  socket.on('connect_error', () => { message.textContent = 'Not connected. Waiting for the room…'; });
  window.addEventListener('pagehide', () => stopEffects());
}

function mountPhone(app: HTMLElement, id: string) {
  document.title = 'Clue Lantern · PartyHub';
  app.innerHTML = `<nav class="room-nav"><a class="back" href="${path}/join">← Kambariai / Rooms</a></nav>
    <p class="eyebrow">Kambarys ${id.toUpperCase()}</p><h1>Clue Lantern</h1><div class="lantern-phone-emblem" aria-hidden="true">${flame}</div>
    ${joinForm('Aistė')}
    <p class="status" id="player-status" role="status"></p>
    <div id="waiting" hidden>
      <header class="lantern-phone-meta"><strong id="lantern-nickname"></strong><p id="lantern-phone-round"></p>
        <strong id="lantern-phone-clock" class="lantern-clock" aria-label="Phase time remaining" hidden></strong></header>
      <div id="lantern-phone-battle" class="lantern-phone-battle" hidden>
        <strong data-phone-team></strong><span data-phone-score></span>
        <span class="lantern-phone-match-time">Match <strong id="lantern-phone-match-clock" class="lantern-clock" aria-label="Match time remaining"></strong></span>
      </div>
      <section id="lantern-console" class="lantern-panel edge-glow">
        <span class="edge-glow-sweep" aria-hidden="true"></span>
        <div id="lantern-phone-view"></div><p class="lantern-notice" id="lantern-error" role="status"></p>
      </section>
      <details class="lantern-phone-rules"><summary>Kaip žaisti / How to play</summary>${quickStart(game)}<details><summary>Visos taisyklės / Full rules</summary>${rules}</details></details>
    </div>`;
  theme(app, true);
  const socket = connectRoom(game, id, true);
  const haptics = createTurnHaptics();
  const view = element(app, '#lantern-phone-view');
  const panel = element(app, '#lantern-console');
  const error = element(app, '#lantern-error');
  const setTime = clock(element(app, '#lantern-phone-clock'));
  const setMatchTime = clock(element(app, '#lantern-phone-match-clock'));
  const battleStatus = element(app, '#lantern-phone-battle');
  let joined = false, busy = false, viewKey = '';
  let state: LanternState | undefined;
  let priv: LanternPrivate | null = null;
  let reviewRevision = -1;
  const selectedGroups = new Set<number>();

  function render() {
    if (!joined || !state || !socket.connected) return;
    const { phase, round, battle, team } = state;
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
    element(app, '#lantern-phone-round').textContent = round
      ? `Raundas ${round.number}${state.match ? ` / ${state.match.rounds}` : ''}`
      : phase === 'finished' ? 'Žaidimas baigtas / Finished' : phase === 'waiting' ? 'Tarp raundų' : 'Laukiama / Lobby';
    battleStatus.hidden = !battle || !team;
    if (battle && team) {
      battleStatus.dataset.team = team;
      element(battleStatus, '[data-phone-team]').textContent = `${localizedTeam(team)}`;
      element(battleStatus, '[data-phone-score]').textContent = `Taškai ${battle.scores[team]}`;
      element(battleStatus, '.lantern-phone-match-time').hidden = battle.deadline === null;
    }

    const key = `${round?.key ?? state.match?.key ?? battle?.key ?? 0}:${phase}:${mine?.role ?? ''}:${hasClues}:${Boolean(review)}:${state.settings.mode}:${team ?? ''}:${round?.pausedMs !== undefined}`;
    if (key !== viewKey) {
      viewKey = key;
      reviewRevision = -1;
      selectedGroups.clear();
      error.textContent = '';
      if (isWriting && mine?.target) {
        const { en, lt } = mine.target;
        view.innerHTML = `<p class="lantern-kicker">✎ Rašytojas / Writer</p>
          <h2 class="lantern-target"><span lang="lt">${escape(lt)}</span><span lang="en">${escape(en)}</span></h2>
          ${hasClues ? `<p><b>Pateikta / Sent:</b> ${mine.submitted!.map(escape).join(' · ')}</p>`
          : `<form data-clues>
            <p class="lantern-footnote" id="lantern-clue-hint">${mine.slots === 2 ? 'Du skirtingi žodžiai / Two different words' : 'Vienas žodis / One word'}</p>
            ${Array.from({ length: mine.slots! }, (_, i) => `<label>Užuomina ${mine.slots === 1 ? '' : i + 1}<input name="clue" aria-describedby="lantern-clue-hint" maxlength="${CLUE_LIMIT}" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>`).join('')}
            <button type="submit" class="lantern-primary">Siųsti / Send</button>
          </form>`}`;
      } else if (review && mine?.target) {
        view.innerHTML = `<p class="lantern-kicker">Peržiūra / Review</p>
          <h2 class="lantern-target"><span lang="lt">${escape(mine.target.lt)}</span><span lang="en">${escape(mine.target.en)}</span></h2>
          <p>Pasirink pasikartojančias kortas → sujunk → patvirtink. / Select duplicates → group → approve.</p>
          <details class="lantern-review-help"><summary>Kas kartojasi? / Duplicates?</summary>
            <p>Sujunk to paties žodžio formas, šaknies žodžius, rašybos variantus ir vertimus. Tik susijusių žodžių nejunk. Pakeitimai atšaukia visus patvirtinimus. / Group forms, word families, spellings and translations; not merely related words. Edits reset approvals.</p>
          </details>
          <ul class="lantern-review-groups" aria-label="Clues to review" data-review-groups></ul>
          <div class="lantern-review-actions">
            <button type="button" class="lantern-secondary" data-review-merge>Sujungti / Group</button>
            <button type="button" class="lantern-secondary" data-review-split hidden>Atskirti / Separate</button>
          </div>
          <button type="button" class="lantern-primary lantern-vote-button" data-review-approve></button>`;
      } else if (phase === 'review') {
        view.innerHTML = `${flame}<h2>${mine?.role === 'guesser' ? 'Ruoškis spėti! / Get ready!' : 'Užuominų peržiūra / Review'}</h2>
          <p>${mine?.role === 'guesser' ? 'Lauk, kol bus patvirtintos užuominos. / Wait for approval.' : 'Tik rašytojai peržiūri. / Writers only.'}</p>`;
      } else if (isGuessing) {
        view.innerHTML = `<h2>Spėk / Guess · 1 bandymas</h2>${renderCards(round!.cards, true)}
          <form data-guess><label>Atsakymas / Answer<input name="guess" aria-describedby="lantern-guess-hint" maxlength="${GUESS_LIMIT}" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>
            <p class="lantern-footnote" id="lantern-guess-hint">LT / EN</p>
            <button class="lantern-primary" type="submit">Spėti / Guess</button>
          </form><div class="lantern-guess-actions">
            <button class="lantern-secondary" data-pass type="button">Pasiduoti / Pass</button></div>`;
      } else if (phase === 'writing') {
        view.innerHTML = `${flame}<h2>${mine?.role === 'guesser' ? 'Tu spėjikas / Guesser' : 'Lauk / Wait'}</h2><p>Lauk užuominų / Wait for clues.</p>`;
      } else if (phase === 'guessing' && round) {
        view.innerHTML = `<h2>${round.pausedMs !== undefined ? "⏸ Laukiama / Waiting: " + escape(guesser(state)?.nickname ?? "") : "Lauk spėjimo / Wait for guess"}</h2>`;
      } else if (phase === 'result' && round) {
        view.innerHTML = roundResult(round, undefined, `<div class="lantern-result-voting">
          <button type="button" class="lantern-primary lantern-vote-button" data-next-vote></button>
          <p class="lantern-footnote" data-next-wait hidden>Waiting for at least two connected teammates.</p></div>`);
      } else if (phase === 'finished' && battle) {
        const { red, blue } = battle.scores;
        view.innerHTML = `${flame}<h2>${red === blue ? 'Lygiosios / Tie' : red > blue ? 'Raudoni laimėjo! / Red wins!' : 'Mėlyni laimėjo! / Blue wins!'}</h2>
          <p>Raudoni <b>${red}</b> · Mėlyni <b>${blue}</b></p><p>Galima žaisti dar kartą / Replay available.</p>`;
      } else if (phase === 'finished') view.innerHTML = matchResult(state);
      else if (phase === 'waiting') view.innerHTML = `${flame}<h2>Laukiama komandos / Waiting</h2><p>Reikia 2 komandos narių. Laikas nesustoja. / Need 2 teammates.</p>`;
      else if (phase === 'lobby' && state.settings.mode === 'battle') {
        view.innerHTML = `<p class="lantern-kicker">Team Battle · <span data-lantern-phone-duration></span></p><h2>Pasirink komandą / Team</h2>
          <div class="lantern-team-buttons">${LANTERN_TEAMS.map(color => `<button data-join-team="${color}" data-team="${color}" aria-pressed="${color === team}" type="button">${color === team ? '✓ ' : ''}${localizedTeam(color)}</button>`).join('')}</div>
          <p data-lantern-phone-roster></p>`;
      }
      else view.innerHTML = `${flame}<h2>Pasiruošta / Ready</h2><p>Lauk žaidimo pradžios / Wait for start.</p>`;
    }

    for (const button of view.querySelectorAll('button')) button.disabled = busy;
    if (phase === 'lobby' && state.settings.mode === 'battle') {
      element(view, '[data-lantern-phone-duration]').textContent = `${state.settings.minutes} min`;
      element(view, '[data-lantern-phone-roster]').textContent = LANTERN_TEAMS.map(color =>
        `${localizedTeam(color)} ${state!.roster.filter(player => player.team === color).length}`).join(' · ');
    }
    if (phase === 'result' && round?.next) {
      const button = element(view, '[data-next-vote]');
      const voted = Boolean(state.nextVoted);
      button.setAttribute('aria-pressed', String(voted));
      button.toggleAttribute('data-vote-confirmed', voted);
      button.textContent = voted ? `✓ Laukiama ${round.next.ready}/${round.next.total} · Atšaukti / Undo`
        : nextVoteLabel(round.next, round.number === state.match?.rounds);
      element(view, '[data-next-wait]').hidden = !battle || round.next.total >= 2;
    }
    if (review) {
      if (reviewRevision !== review.revision) {
        reviewRevision = review.revision;
        selectedGroups.clear();
        element(view, '[data-review-groups]').innerHTML = review.groups.map(group => `<li>
          <button type="button" class="lantern-review-clue" aria-pressed="false" data-group-id="${group.id}" ${group.repeated ? 'data-eliminated' : ''} ${busy ? 'disabled' : ''}>
            <strong>${group.words.map(escape).join(' / ')}</strong>
            <small>${group.manual ? 'Pašalinta / Eliminated' : group.repeated ? 'Pašalinta / Duplicate' : 'Unikali / Unique'}</small>
          </button></li>`).join('');
      }
      for (const tile of view.querySelectorAll<HTMLButtonElement>('[data-group-id]')) {
        tile.setAttribute('aria-pressed', String(selectedGroups.has(Number(tile.dataset.groupId))));
      }
      const split = selectedGroups.size === 1 && review.groups.some(group => group.manual && selectedGroups.has(group.id));
      element<HTMLButtonElement>(view, '[data-review-merge]').disabled = busy || selectedGroups.size < 2;
      element<HTMLButtonElement>(view, '[data-review-split]').hidden = !split;
      const { approved, total } = reviewVotes(state);
      const button = element(view, '[data-review-approve]');
      button.setAttribute('aria-pressed', String(review.approved));
      button.toggleAttribute('data-vote-confirmed', review.approved);
      button.textContent = review.approved ? `✓ Laukiama ${approved}/${total} · Atšaukti / Undo` : `Patvirtinti / Approve (${approved}/${total})`;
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
    setMatchTime();
    battleStatus.hidden = true;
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
  socket.on('lantern:state', value => {
    state = value;
    setTime(value.round?.deadline, value.serverNow, `${value.round?.key}:${value.phase}`, value.round?.pausedMs);
    setMatchTime(value.battle?.deadline, value.serverNow, String(value.battle?.key ?? ''));
    render();
  });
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
    if (!button) return;
    const team = button.dataset.joinTeam;
    if (team === 'red' || team === 'blue') {
      void send(() => socket.timeout(4000).emitWithAck('lantern:team', team));
      return;
    }
    if (!round) return;
    if (button.hasAttribute('data-next-vote')) {
      const ready = !state?.nextVoted;
      void send(() => socket.timeout(4000).emitWithAck('lantern:next-vote', { key: round.key, ready }));
      return;
    }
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
      } else if (button.hasAttribute('data-review-approve')) {
        void send(() => socket.timeout(4000).emitWithAck('lantern:review-approve', { ...request, approved: !review.approved }));
      }
    } else if (button.hasAttribute('data-pass') && window.confirm('Give up? This round will earn 0 points.')) {
      void send(() => socket.timeout(4000).emitWithAck('lantern:guess', { key: round.key, guess: null }));
    }
  });
}

export const lanternViews = {
  display: mountDisplay,
  player: mountPhone,
  directory: { title: 'Clue Lantern', lead: 'Užuominomis atspėk žodį. / Guess the word from clues.' },
};
