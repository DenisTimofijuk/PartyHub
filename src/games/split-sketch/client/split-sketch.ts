import { quickStart } from '../../../client/quick-start.js';
import { shuffleIcon } from '../../../client/shuffle-icon.js';
import { libraryDisplayFont, librarySignFont, loadLibraryFonts } from '../../../client/library-fonts.js';
import { createTurnHaptics } from '../../../client/turn-haptics.js';
import { ROOM_GAMES } from '../../../shared/lobby.js';
import { joinForm, mountPlayerJoin } from '../../../client/player-join.js';
import { connectRoom, mountEndRoom, showJoinLink } from '../../../client/rooms.js';
import { MIN_SKETCH_PLAYERS, MAX_SKETCH_PLAYERS, MIN_SKETCH_BATTLE_PLAYERS, MIN_SKETCH_TEAM_PLAYERS, MAX_SKETCH_ANSWER, sketchOutcomeText, SKETCH_MINUTES, SKETCH_TEAMS,
  type BattleState, type SketchMinutes, type SketchMode, type SketchReply, type SketchRole, type SketchState, type SketchTeamStatus } from '../shared/sketch.js';
import { mountSketchCanvas, paintComposite } from './sketch-canvas.js';
import { mountSketchCountdown } from './sketch-countdown.js';

import { mountBattleDisplay, scoreText, teamName, winnerText } from './sketch-battle.js';

const game = 'split-sketch';
const { name, path } = ROOM_GAMES[game];

export const sketchViews = {
  display: showSketchLobby,
  player: showSketchPlayer,
  mark: '<span class="sketch-mark" aria-hidden="true">✎</span>',
  summary: 'Draw separate pieces on your phones. One player guesses the picture.',
  directory: {
    title: 'Split Sketch',
    lead: 'Piešk dalį, atspėk visumą. / Draw a part, guess the whole.',
  },
};

function mountStudioTheme(app: HTMLElement) {
  const { classList } = document.body;
  const loading = document.createElement('p');
  loading.className = 'studio-loading';
  loading.setAttribute('role', 'status');
  loading.textContent = 'Loading Split Sketch…';
  app.before(loading);
  classList.add('sketch-room', 'studio-loading-fonts');
  void loadLibraryFonts(libraryDisplayFont, librarySignFont).then(([display, chalk]) => {
    classList.toggle('studio-system-font', !display);
    classList.toggle('studio-chalk-font', chalk);
    classList.remove('studio-loading-fonts');
    loading.remove();
  });
}

function showSketchLobby(app: HTMLElement, id: string) {
  document.title = `${name} · PartyHub`;
  mountStudioTheme(app);
  app.classList.add('sketch-page', 'sketch-display');
  app.innerHTML = `
    <nav class="room-nav"><a class="back" href="${path}">← Kambariai / Rooms</a>
      <div class="victory-controls"><button class="room-button end-room" type="button" data-end-room hidden>Baigti / End room</button></div>
    </nav>
    <p class="eyebrow">Kambarys ${id.toUpperCase()}</p>
    <h1 class="studio-title library-chalk">${name}</h1>
    <div class="lead">${quickStart(game)}</div>
    <div class="sketch-lobby">
      <section id="sketch-join" class="panel studio-room-panel">
        <h2>Prisijunk telefonu / Join</h2>
        <div class="qr-area">
          <p id="qr-status" role="status">Ruošiama nuoroda…</p>
          <img id="qr" alt="Scan to open the Split Sketch join page" hidden>
        </div>
        <a id="join-link" class="join-link" hidden></a>
      </section>
      <section id="sketch-result" class="panel studio-composite edge-glow" hidden>
        <span class="edge-glow-sweep" aria-hidden="true"></span>
        <h2 id="sketch-result-title">Bendras piešinys / Picture</h2>
        <div class="studio-paper">
          <p id="sketch-paper-progress" class="studio-paper-progress" role="status" hidden></p>
          <canvas class="sketch-art" aria-label="Combined picture" role="img"></canvas>
        </div>
      </section>
      <aside class="panel studio-room-panel" aria-label="Live roster">
        <p class="eyebrow">Žaidėjai / Players</p>
        <h2 id="sketch-count" aria-live="polite">Connecting to lobby…</h2>
        <p id="sketch-score" class="sketch-score" aria-live="polite" hidden></p>
        <p id="sketch-guesser" class="eyebrow" hidden></p>
        <p id="sketch-clock" class="sketch-clock" hidden></p>
        <p id="sketch-progress" class="status" role="status"></p>
        <fieldset id="battle-settings" class="battle-settings" hidden>
          <legend>Nustatymai / Setup</legend>
          <div class="studio-setting">
            <label for="sketch-mode">Režimas / Mode</label>
            <select id="sketch-mode"><option value="cooperative">Bendras / Co-op</option><option value="battle">Komandų kova / Team Battle</option></select>
          </div>
          <div id="battle-options" hidden>
            <div class="studio-setting">
              <label for="battle-minutes">Trukmė / Duration</label>
              <select id="battle-minutes">${SKETCH_MINUTES.map(minutes => `<option value="${minutes}">${minutes} minutes</option>`).join('')}</select>
            </div>
          </div>
        </fieldset>
        <div class="sketch-actions">
          <button class="room-button" type="button" id="sketch-start" hidden>Pradėti / Start</button>
          <div class="studio-shuffle room-shuffle" hidden>
            <span id="battle-shuffle-label">Maišyti / Shuffle</span>
            <button class="room-button" type="button" id="battle-shuffle" aria-labelledby="battle-shuffle-label" disabled>${shuffleIcon}</button>
          </div>
          <button class="room-button" type="button" id="sketch-next" hidden>Kitas raundas / Next round</button>
          <button class="room-button" type="button" id="sketch-reset" hidden>Atšaukti / Cancel</button>
          <button class="room-button end-room" type="button" id="sketch-lobby" hidden>End game</button>
        </div>
        <ul class="roster" id="sketch-roster"></ul>
      </aside>
    </div>
    <section id="battle-display" hidden></section>
    <p id="sketch-error" class="status" role="status" hidden></p>`;
  const count = app.querySelector('#sketch-count')!;
  const roster = app.querySelector('#sketch-roster')!;
  const guesser = app.querySelector<HTMLElement>('#sketch-guesser')!;
  const progress = app.querySelector('#sketch-progress')!;
  const score = app.querySelector<HTMLElement>('#sketch-score')!;
  const clock = mountSketchCountdown(app.querySelector<HTMLElement>('#sketch-clock')!);
  const join = app.querySelector<HTMLElement>('#sketch-join')!;
  const result = app.querySelector<HTMLElement>('#sketch-result')!;
  const composite = result.querySelector('canvas')!;
  const paperProgress = app.querySelector<HTMLElement>('#sketch-paper-progress')!;
  const resultTitle = app.querySelector('#sketch-result-title')!;
  const start = app.querySelector<HTMLButtonElement>('#sketch-start')!;
  const next = app.querySelector<HTMLButtonElement>('#sketch-next')!;
  const reset = app.querySelector<HTMLButtonElement>('#sketch-reset')!;
  const lobby = app.querySelector<HTMLButtonElement>('#sketch-lobby')!;
  const error = app.querySelector<HTMLElement>('#sketch-error')!;
  const socket = connectRoom(game, id);
  mountEndRoom(app, socket);
  let host = false;
  let pending = false;
  let players = 0;
  let state: SketchState | undefined;
  let battleState: BattleState | undefined;
  let names: string[] = [];
  const battle = mountBattleDisplay(app.querySelector('#battle-display')!, id.toUpperCase());
  const roomNav = app.querySelector<HTMLElement>('.room-nav')!;
  const battleActions = battle.button.parentElement!;
  const victoryControls = app.querySelector('.victory-controls')!;
  const setup = app.querySelector<HTMLFieldSetElement>('#battle-settings')!;
  const mode = setup.querySelector<HTMLSelectElement>('#sketch-mode')!;
  const minutes = setup.querySelector<HTMLSelectElement>('#battle-minutes')!;
  const options = setup.querySelector<HTMLElement>('#battle-options')!;
  const shuffle = app.querySelector<HTMLButtonElement>('#battle-shuffle')!;
  const shuffleControl = app.querySelector<HTMLElement>('.studio-shuffle')!;
  const lobbyContent = app.querySelector<HTMLElement>('.sketch-lobby')!;
  const lead = app.querySelector<HTMLElement>('.lead')!;

  const finalResult = () => state?.phase === 'result' && state.number === state.totalRounds;
  const gameProgress = () => state?.phase === 'lobby' ? state.resume : state;
  function render() {
    const activeBattle = battleState && battleState.phase !== 'lobby' ? battleState : undefined;
    const finishedBattle = activeBattle?.phase === 'finished';
    app.classList.toggle('sketch-battle-active', Boolean(activeBattle));
    app.classList.toggle('sketch-battle-finished', finishedBattle);
    const liveBattle = activeBattle?.phase === 'playing';
    if (liveBattle && roomNav.parentElement !== battle.header) battle.header.append(roomNav);
    else if (!liveBattle && roomNav.parentElement !== app) app.prepend(roomNav);
    const controls = activeBattle ? victoryControls : battleActions;
    if (battle.button.parentElement !== controls) controls.prepend(battle.button);
    lobbyContent.hidden = Boolean(activeBattle);
    app.dataset.sketchPhase = state?.phase ?? 'lobby';
    lead.hidden = Boolean(activeBattle || state && state.phase !== 'lobby');
    battle.button.hidden = !host;
    battle.button.disabled = !socket.connected || pending;
    battle.button.textContent = activeBattle?.phase === 'finished' ? 'Į laukiamąjį / Lobby' : 'End match';
    const setupState = battleState?.phase === 'lobby' ? battleState : undefined;
    const battleLobby = setupState?.mode === 'battle';
    const red = setupState?.roster.filter(player => player.team === 'red').length ?? 0;
    const blue = setupState?.roster.filter(player => player.team === 'blue').length ?? 0;
    const canShuffle = players >= MIN_SKETCH_BATTLE_PLAYERS && players <= MAX_SKETCH_PLAYERS;
    const ready = canShuffle && red >= MIN_SKETCH_TEAM_PLAYERS && blue >= MIN_SKETCH_TEAM_PLAYERS && red + blue === players;
    setup.hidden = !host || !setupState || state?.phase !== 'lobby' || Boolean(state.resume);
    if (setupState) {
      mode.value = setupState.mode;
      minutes.value = String(setupState.minutes);
    }
    options.hidden = !battleLobby;
    setup.disabled = !socket.connected || pending;
    shuffleControl.hidden = setup.hidden || !battleLobby;
    shuffle.disabled = setup.disabled || !canShuffle;
    const activeRoster = state && state.phase !== 'lobby' ? state.roster : undefined;
    roster.replaceChildren(...(activeRoster ? activeRoster.map(member => {
      const row = document.createElement('li');
      const dot = document.createElement('span'); dot.className = 'connection-dot';
      dot.dataset.online = String(member.connected);
      dot.setAttribute('aria-label', member.connected ? 'Prisijungęs / Online' : 'Atsijungęs / Offline');
      dot.setAttribute('role','img');
      row.append(dot, ' ', member.nickname, member.connected ? '' : ' · Atsijungęs');
      return row;
    }) : players && battleLobby && setupState ? setupState.roster.map(player => {
      const row = document.createElement('li');
      row.textContent = player.nickname;
      const team = document.createElement('span');
      team.className = 'battle-badge';
      if (player.team) team.dataset.team = player.team;
      team.textContent = player.team ? teamName(player.team) : 'No team';
      row.append(' ', team);
      return row;
    }) : (players ? names : ['No players yet.']).map(nickname => {
      const row = document.createElement('li');
      row.textContent = nickname;
      return row;
    })));
    const canStart = socket.connected && !pending && players >= MIN_SKETCH_PLAYERS && players <= MAX_SKETCH_PLAYERS;
    const final = finalResult();
    const current = gameProgress();
    start.hidden = !host || state?.phase !== 'lobby';
    start.textContent = current ? 'Kartoti / Restart' : 'Pradėti / Start';
    next.hidden = !host || state?.phase !== 'result' || final;
    start.disabled = !canStart || (battleLobby && !ready);
    next.disabled = !canStart;
    reset.hidden = !host || (state?.phase !== 'drawing' && state?.phase !== 'guessing');
    reset.disabled = lobby.disabled = !socket.connected || pending;
    lobby.hidden = !host || !current;
    lobby.textContent = final ? 'Į laukiamąjį / Lobby' : 'Baigti / End game';
    const hasArt = Boolean(state && 'layers' in state && state.layers);
    join.hidden = hasArt || state?.phase === 'result';
    const drawing = state?.phase === 'drawing' ? state : undefined;
    result.hidden = !drawing && !join.hidden;
    result.toggleAttribute('data-edge-glow', socket.connected && state?.phase === 'guessing' && !state.paused);
    composite.hidden = !hasArt;
    paperProgress.hidden = !drawing;
    paperProgress.textContent = drawing ? `${drawing.submitted}/${drawing.total} piešinių pateikta / submitted` : '';
    resultTitle.textContent = final ? 'Žaidimas baigtas / Finished' : state?.phase === 'result' ? 'Raundo rezultatas / Result'
      : drawing ? 'Piešiama / Drawing' : 'Bendras piešinys / Picture';
    guesser.hidden = !state || state.phase === 'lobby';
    guesser.textContent = state && state.phase !== 'lobby' ? `Spėjikas / Guesser: ${state.guesser}` : '';
    score.hidden = !current;
    score.textContent = current ? (final ? `Rezultatas / Score: ${current.score} / ${current.totalRounds}`
      : `Raundas ${current.number}/${current.totalRounds} · Taškai / Score: ${current.score}`) : '';
    if (state?.phase === 'drawing') {
      progress.textContent = state.offline ? 'If anyone stays offline, their latest draft will be used.' : '';
    } else if (state?.phase === 'guessing') {
      progress.textContent = state.paused ? '⏸ Laukiama / Waiting: ' + state.guesser : state.usedDrafts
        ? 'Time’s up. Drafts are in, and the guesser is answering.' : 'The guesser is answering on their phone.';
    } else if (state?.phase === 'result') {
      progress.textContent = `${sketchOutcomeText[state.outcome]}. Atsakymas / Answer: ${state.answerLt} / ${state.answer}.`
        + (host && !final && !canStart && !pending ? ' Connect 2–8 players for the next round.' : '');
    } else {
      progress.textContent = current ? 'Round canceled. Restart when everyone is ready.'
        : battleLobby ? (ready ? 'Teams are ready.' : 'Assign every connected player, with at least two on each team.')
          : state?.phase === 'lobby' ? 'Connect 2–8 players to play.' : '';
    }
  }

  async function act(request: () => Promise<SketchReply>) {
    if (pending || !socket.connected) return;
    pending = true;
    error.hidden = true;
    render();
    try {
      const reply = await request();
      if (!reply.ok) error.textContent = reply.message;
      error.hidden = reply.ok;
    } catch {
      error.textContent = 'The room didn’t respond. Try again.';
      error.hidden = false;
    } finally {
      pending = false;
      render();
    }
  }
  start.addEventListener('click', () => void act(() => socket.timeout(4000).emitWithAck('sketch:start')));
  next.addEventListener('click', () => {
    if (state?.phase !== 'result') return;
    const { roundId } = state;
    void act(() => socket.timeout(4000).emitWithAck('sketch:next', roundId));
  });
  reset.addEventListener('click', () => {
    if (!state || state.phase === 'lobby') return;
    const { roundId } = state;
    void act(() => socket.timeout(4000).emitWithAck('sketch:reset', roundId));
  });

  lobby.addEventListener('click', () => {
    const current = gameProgress();
    if (!current || (!finalResult() && !window.confirm('End this game and return everyone to the lobby?'))) return;
    void act(() => socket.timeout(4000).emitWithAck('sketch:lobby', current.gameId));
  });

  for (const input of [mode, minutes]) {
    input.addEventListener('change', () => {
      const settings = { mode: mode.value as SketchMode, minutes: Number(minutes.value) as SketchMinutes };
      void act(() => socket.timeout(4000).emitWithAck('sketch:settings', settings));
    });
  }
  shuffle.addEventListener('click', () => void act(() => socket.timeout(4000).emitWithAck('sketch:shuffle')));
  battle.button.addEventListener('click', () => {
    if (!battleState || battleState.phase === 'lobby') return;
    if (battleState.phase === 'playing' && !window.confirm('End this match and return everyone to the lobby?')) return;
    const gameId = battleState.gameId;
    void act(() => socket.timeout(4000).emitWithAck('sketch:lobby', gameId));
  });
  socket.on('sketch:battle', view => { battleState = view; render(); battle.render(view); });
  socket.on('connect', () => socket.emit('lobby:watch'));
  socket.on('room:role', value => { host = value; render(); });
  socket.on('lobby:state', lobby => {
    players = lobby.count;
    count.textContent = `${players} prisijungė`;
    names = lobby.players;
    render();
  });
  socket.on('sketch:state', next => {
    const layers = 'layers' in next ? next.layers : undefined;
    if ('layers' in next && layers && (!state || !('layers' in state) || state.roundId !== next.roundId)) {
      paintComposite(composite, layers);
    } else if (!layers) {
      composite.width = 0;
    }
    clock.set(next.phase === 'drawing' ? 'Piešimas / Draw' : 'Spėjimas / Guess', 'remainingMs' in next ? next.remainingMs : undefined, next.phase === 'guessing' && next.paused);
    state = next;
    render();
  });
  const offline = () => {
    count.textContent = 'Lobby offline. Reconnecting…';
    players = 0;
    clock.set('');
    battle.offline();
    render();
  };
  socket.on('disconnect', offline);
  socket.on('connect_error', offline);
  void showJoinLink(game, id);
}

function bilingualText(node: Element, lt: string, en: string) {
  const primary = document.createElement('span');
  primary.lang = 'lt'; primary.textContent = lt;
  const secondary = document.createElement('small');
  secondary.lang = 'en'; secondary.textContent = en;
  node.replaceChildren(primary, secondary);
}

function showSketchPlayer(app: HTMLElement, id: string) {
  document.title = `Join ${name} · PartyHub`;
  mountStudioTheme(app);
  app.classList.add('player-page', 'sketch-page', 'sketch-phone');
  app.innerHTML = `
    <nav><a class="back" href="${path}">← Kambariai / Rooms</a></nav>
    <p class="eyebrow">Kambarys ${id.toUpperCase()}</p>
    <h1 class="studio-title library-chalk">${name}</h1>
    <section class="panel studio-phone-panel edge-glow">
      <span class="edge-glow-sweep" aria-hidden="true"></span>
      ${joinForm('Pencil')}
      <p class="status" id="player-status" role="status">Jungiamasi… / Connecting…</p>
      <div id="waiting" hidden>
        <h2 id="sketch-player"></h2>
        <p class="battle-badge" id="phone-team" hidden></p>
        <div id="phone-team-select" hidden>
          <div class="sketch-actions">
            ${SKETCH_TEAMS.map(team => `<button type="button" data-team="${team}">${teamName(team)}</button>`).join('')}
          </div>
          <p role="status" class="status" id="phone-team-error"></p>
        </div>
        <p class="sketch-score" id="phone-battle-final" hidden></p>
        <p class="muted" id="sketch-wait">Lauk kito raundo / Wait</p>
        <p id="sketch-phone-clock" class="sketch-clock" hidden></p>
        <div id="sketch-guessing" hidden>
          <p class="eyebrow">Spėjikas / Guesser</p>
          <h2 id="sketch-guess-prompt" aria-live="polite"></h2>
          <p id="sketch-guess-detail" class="muted"></p>
          <form id="sketch-answer" hidden>
            <label for="sketch-answer-text">Spėjimas / Guess</label>
            <input id="sketch-answer-text" type="text" maxlength="${MAX_SKETCH_ANSWER}" autocomplete="off" required>
            <button type="submit">Spėti / Guess</button>
          </form>
          <p id="sketch-answer-feedback" class="status" role="status"></p>
        </div>
        <p class="muted" id="sketch-drawer-waiting" hidden>Spėjikas atsakinėja / Guessing now</p>
        <div id="sketch-phone-result" hidden>
          <h2 id="sketch-phone-outcome"></h2>
          <p id="sketch-phone-score" aria-live="polite"></p>
        </div>
        <div id="sketch-drawing" hidden>
          <p class="eyebrow">Piešėjas / Drawer</p><p class="eyebrow" id="sketch-target"></p>
          <h2 id="sketch-component"></h2>
          <div class="sketch-tools" id="sketch-tools">
            <canvas class="sketch-art" aria-label="Finger drawing canvas"></canvas>
            <div class="sketch-actions">
              <button type="button" id="sketch-undo">Atšaukti / Undo</button>
              <button type="button" id="sketch-clear">Išvalyti / Clear</button>
              <button type="button" id="sketch-submit">Pateikti / Submit</button>
            </div>
            <p class="muted sketch-tip">Taškai – sujungimai. Pasibaigus laikui, piešinys pateikiamas automatiškai. / Match the dots. Auto-submit at timeout.</p>
          </div>
          <p class="status" id="sketch-feedback" role="status"></p>
        </div>
      </div>
    </section>`;
  const player = app.querySelector<HTMLElement>('#sketch-player')!;
  const phonePanel = app.querySelector<HTMLElement>('.studio-phone-panel')!;
  const haptics = createTurnHaptics();
  const guessing = app.querySelector<HTMLElement>('#sketch-guessing')!;
  const guessPrompt = app.querySelector('#sketch-guess-prompt')!;
  const guessDetail = app.querySelector('#sketch-guess-detail')!;
  const answerForm = app.querySelector<HTMLFormElement>('#sketch-answer')!;
  const answerInput = app.querySelector<HTMLInputElement>('#sketch-answer-text')!;
  const answerButton = answerForm.querySelector('button')!;
  const answerFeedback = app.querySelector('#sketch-answer-feedback')!;
  const drawerWaiting = app.querySelector<HTMLElement>('#sketch-drawer-waiting')!;
  const result = app.querySelector<HTMLElement>('#sketch-phone-result')!;
  const outcome = app.querySelector('#sketch-phone-outcome')!;
  const score = app.querySelector('#sketch-phone-score')!;
  const clock = mountSketchCountdown(app.querySelector<HTMLElement>('#sketch-phone-clock')!, () => render());
  const drawing = app.querySelector<HTMLElement>('#sketch-drawing')!;
  const waiting = app.querySelector<HTMLElement>('#sketch-wait')!;
  const tools = app.querySelector<HTMLElement>('#sketch-tools')!;
  const feedback = app.querySelector('#sketch-feedback')!;
  const target = app.querySelector('#sketch-target')!;
  const component = app.querySelector('#sketch-component')!;
  const undo = app.querySelector<HTMLButtonElement>('#sketch-undo')!;
  const clear = app.querySelector<HTMLButtonElement>('#sketch-clear')!;
  const submit = app.querySelector<HTMLButtonElement>('#sketch-submit')!;
  const socket = connectRoom(game, id, true);
  let role: SketchRole | null = null;
  let teamStatus: SketchTeamStatus | undefined;
  const teamBadge = app.querySelector<HTMLElement>('#phone-team')!;
  const teamSelect = app.querySelector<HTMLElement>('#phone-team-select')!;
  const teamError = app.querySelector<HTMLElement>('#phone-team-error')!;
  const battleFinal = app.querySelector<HTMLElement>('#phone-battle-final')!;
  let changingTeam = false;
  const teamButtons = [...teamSelect.querySelectorAll('button')];
  const assignment = () => role?.role === 'drawer' ? role : null;
  let online = false;
  let sending: string | null = null;
  let error = '';
  let answering: string | null = null;
  let answerError = '';
  let draftTimer: number | undefined;
  let lastDraftSent = -Infinity;
  const canvas = mountSketchCanvas(tools.querySelector('canvas')!, updateControls, queueDraft);

  function stopDraftSync() {
    window.clearTimeout(draftTimer);
    draftTimer = undefined;
    lastDraftSent = -Infinity;
  }

  function queueDraft() {
    const task = assignment();
    if (!online || !socket.connected || !task || task.submitted || draftTimer !== undefined) return;
    draftTimer = window.setTimeout(() => {
      draftTimer = undefined;
      const current = assignment();
      if (!online || !socket.connected || current?.roundId !== task.roundId || current.submitted) return;
      lastDraftSent = performance.now();
      socket.emit('sketch:draft', { roundId: task.roundId, strokes: canvas.strokes() });
    }, Math.max(0, 100 - (performance.now() - lastDraftSent)));
  }

  function canDraw() { return Boolean(online && role?.role === 'drawer' && !role.submitted && !sending && clock.active()); }

  function canAnswer() {
    return online && role?.role === 'guesser' && role.phase === 'guessing' && !answering && clock.active();
  }

  function updateControls() {
    undo.disabled = clear.disabled = submit.disabled = !canDraw() || !canvas.ready();
    feedback.textContent = assignment()?.submitted ? 'Pateikta! Žiūrėk į TV. / Submitted!'
      : !online ? 'Atkuriamas ryšys / Reconnect'
      : sending ? 'Pateikiama… / Sending…'
      : !clock.active() ? 'Laikas baigėsi / Time’s up'
      : error || (canvas.full() ? 'Atšauk brūkšnį arba pateik. / Undo or submit.' : '');
  }

  function render() {
    const task = assignment();
    const guess = role?.role === 'guesser' ? role : null;
    drawing.hidden = !task;
    guessing.hidden = !guess;
    const currentTeam = teamStatus?.team;
    const teamLobby = teamStatus?.phase === 'lobby' && teamStatus.mode === 'battle';
    const playing = teamStatus?.phase === 'playing';
    const final = teamStatus?.phase === 'finished' ? teamStatus : undefined;
    teamBadge.hidden = !teamLobby && !playing && !final;
    teamBadge.textContent = currentTeam ? `${teamName(currentTeam)} team` : 'No team';
    teamBadge.dataset.team = currentTeam ?? '';
    teamSelect.hidden = !teamLobby;
    battleFinal.hidden = !final;
    battleFinal.textContent = final ? `${winnerText(final.scores)} · ${scoreText(final.scores)}` : '';
    for (const button of teamButtons) {
      const selected = button.dataset.team === currentTeam;
      button.setAttribute('aria-pressed', String(selected));
      button.disabled = changingTeam || !online || selected;
    }
    player.hidden = Boolean(role);
    waiting.hidden = Boolean(role || final);
    waiting.textContent = playing && !currentTeam ? 'Komandą pasirinksi po žaidimo / Join next match'
      : playing ? 'Lauk komandos / Wait for teammates' : teamLobby ? 'Pasirink komandą / Choose team' : 'Lauk kito raundo / Wait';
    tools.hidden = Boolean(task?.submitted);
    const revealed = guess?.phase === 'guessing';
    const canAct = Boolean(online && clock.active() && ((task && !task.submitted) || revealed));
    phonePanel.toggleAttribute('data-edge-glow', canAct);
    app.toggleAttribute('data-sketch-task', Boolean(online && (task || guess)));
    if (online) haptics.update(role ? `${role.roundId}:${role.role}:${revealed ? 'guess' : ''}` : 'waiting', canAct);
    guessPrompt.textContent = guess ? (revealed ? (playing && currentTeam ? `Atspėk savo komandos piešinį / Guess your picture` : 'Atspėk piešinį TV / Guess the picture') : 'Lauk piešinių / Wait for drawings') : '';
    guessDetail.textContent = guess ? (revealed ? 'Atsakyk LT arba EN / Answer in LT or EN'
      : '') : '';
    answerForm.hidden = !revealed;
    answerInput.disabled = !revealed || !online || !clock.active();
    answerButton.disabled = !canAnswer();
    answerFeedback.textContent = !revealed ? '' : !online ? 'Atkuriamas ryšys / Reconnect'
      : answering ? 'Tikrinama… / Checking…' : !clock.active() ? 'Laikas baigėsi / Time’s up' : answerError;
    drawerWaiting.hidden = role?.role !== 'drawer-waiting';
    drawerWaiting.textContent = role?.role === 'drawer-waiting' && role.paused ? '⏸ Laukiama spėjiko / Waiting for guesser' : 'Spėjikas atsakinėja / Guessing now';
    result.hidden = role?.role !== 'result';
    outcome.textContent = role?.role === 'result' ? `${sketchOutcomeText[role.outcome]}. Atsakymas / Answer: ${role.answerLt} / ${role.answer}.` : '';
    score.textContent = role?.role === 'result' ? (role.number === role.totalRounds
      ? `Rezultatas / Score: ${role.score} / ${role.totalRounds}` : `Taškai / Score: ${role.score}`) : '';
    if (task) {
      bilingualText(target, task.targetLt, task.target);
      bilingualText(component, task.componentLt, task.component);
    } else {
      target.textContent = component.textContent = '';
    }
    canvas.show(task, canDraw());
  }

  mountPlayerJoin(game, id, socket, nickname => { player.textContent = nickname; }, () => {
    online = false;
    haptics.reset();
    stopDraftSync();
    clock.set('');
    render();
  }, () => {
    online = false;
    haptics.reset();
    role = null;
    teamStatus = undefined;
    stopDraftSync();
    clock.set('');
    render();
  });
  socket.on('sketch:role', next => {
    const continuingDraft = !online && role?.role === 'drawer' && next?.role === 'drawer'
      && role.roundId === next.roundId && !next.submitted;
    if (next?.roundId !== role?.roundId || next?.role !== role?.role) {
      stopDraftSync();
      sending = answering = null;
      error = answerError = answerInput.value = '';
    }
    role = next;
    online = true;
    clock.set(next?.role === 'guesser' && next.phase === 'guessing' ? 'Spėjimas / Guess' : 'Piešimas / Draw',
      next && 'remainingMs' in next ? next.remainingMs : undefined, next?.role === 'guesser' && next.paused);
    render();
    if (continuingDraft) queueDraft();
  });

  socket.on('sketch:team-status', value => {
    teamStatus = value;
    teamError.textContent = '';
    render();
  });
  for (const button of teamButtons) {
    button.addEventListener('click', async () => {
      const team = SKETCH_TEAMS.find(value => value === button.dataset.team);
      if (!team || !socket.connected || changingTeam) return;
      changingTeam = true;
      teamError.textContent = '';
      render();
      try {
        const reply = await socket.timeout(4000).emitWithAck('sketch:team', team);
        if (!reply.ok) teamError.textContent = reply.message;
      } catch {
        teamError.textContent = 'The room didn’t respond. Try again.';
      } finally {
        changingTeam = false;
        render();
      }
    });
  }

  undo.addEventListener('click', () => { error = ''; canvas.undo(); });
  clear.addEventListener('click', () => { error = ''; canvas.clear(); });
  submit.addEventListener('click', async () => {
    const task = assignment();
    if (!task || !canDraw() || !canvas.ready()) return;
    const { roundId } = task;
    sending = roundId;
    error = '';
    render();
    try {
      const reply = await socket.timeout(5000).emitWithAck('sketch:submit', { roundId, strokes: canvas.strokes() });
      if (assignment()?.roundId === roundId && !reply.ok) error = reply.message;
    } catch {
      if (assignment()?.roundId === roundId) error = 'Could not confirm submission. Try again.';
    } finally {
      if (sending === roundId) sending = null;
      render();
    }
  });

  answerForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (!canAnswer() || !role) return;
    if (!answerInput.value.trim()) {
      answerError = 'Enter your guess.';
      render();
      return;
    }
    const { roundId } = role;
    const text = answerInput.value;
    answering = roundId;
    answerError = '';
    render();
    try {
      const reply = await socket.timeout(4000).emitWithAck('sketch:answer', { roundId, text });
      if (role?.role === 'guesser' && role.roundId === roundId) {
        answerError = reply.ok ? (reply.correct ? '' : 'Not quite. Try again.') : reply.message;
      }
    } catch {
      if (role?.role === 'guesser' && role.roundId === roundId) answerError = 'Could not confirm your guess. Try again.';
    } finally {
      if (answering === roundId) answering = null;
      render();
    }
  });
}
