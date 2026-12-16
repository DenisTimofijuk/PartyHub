import { ROOM_GAMES } from '../../../shared/lobby.js';
import { joinForm, mountPlayerJoin } from '../../../client/player-join.js';
import { connectRoom, mountEndRoom, showJoinLink } from '../../../client/rooms.js';
import { MIN_SKETCH_PLAYERS, MAX_SKETCH_PLAYERS, MAX_SKETCH_ANSWER, sketchOutcomeText, type SketchReply, type SketchRole, type SketchState } from '../shared/sketch.js';
import { mountSketchCanvas, paintComposite } from './sketch-canvas.js';
import { mountSketchCountdown } from './sketch-countdown.js';

const game = 'split-sketch';
const { name, path } = ROOM_GAMES[game];

export const sketchViews = {
  display: showSketchLobby,
  player: showSketchPlayer,
  mark: '<span class="sketch-mark" aria-hidden="true">✎</span>',
  summary: 'Draw separate pieces on your phones. One player guesses the picture.',
  directory: {
    title: 'Split Sketch rooms',
    lead: 'Host a room on the big screen, or join an existing room.',
  },
};

function showSketchLobby(app: HTMLElement, id: string) {
  document.title = `${name} · PartyHub`;
  app.classList.add('sketch-page');
  app.innerHTML = `
    <nav class="room-nav"><a class="back" href="${path}">← Split Sketch rooms</a>
      <button class="room-button end-room" type="button" data-end-room hidden>End room</button>
    </nav>
    <p class="eyebrow">Room ${id.toUpperCase()}</p>
    <h1>${name}</h1>
    <p class="lead">One player guesses. Everyone else draws a piece on their phone. When everyone submits or time is up, the guesser answers on their phone.</p>
    <div class="sketch-lobby">
      <section id="sketch-join" class="panel">
        <h2>Join with your phone</h2>
        <div class="qr-area">
          <p id="qr-status" role="status">Preparing join link…</p>
          <img id="qr" alt="Scan to open the Split Sketch join page" hidden>
        </div>
        <a id="join-link" class="join-link" hidden></a>
      </section>
      <section id="sketch-result" class="panel" hidden>
        <h2 id="sketch-result-title">Combined picture</h2>
        <canvas class="sketch-art" aria-label="Combined picture" role="img"></canvas>
      </section>
      <aside class="panel" aria-label="Live roster">
        <p class="eyebrow">Live roster</p>
        <h2 id="sketch-count" aria-live="polite">Connecting to lobby…</h2>
        <p id="sketch-score" class="sketch-score" aria-live="polite" hidden></p>
        <p id="sketch-guesser" class="eyebrow" hidden></p>
        <p id="sketch-clock" class="sketch-clock" hidden></p>
        <p id="sketch-progress" class="status" role="status"></p>
        <div class="sketch-actions">
          <button class="room-button" type="button" id="sketch-start" hidden>Start game</button>
          <button class="room-button" type="button" id="sketch-next" hidden>Next round</button>
          <button class="room-button" type="button" id="sketch-reset" hidden>Cancel round</button>
          <button class="room-button end-room" type="button" id="sketch-lobby" hidden>End game</button>
        </div>
        <p id="sketch-error" class="status" role="status" hidden></p>
        <ul class="roster" id="sketch-roster"></ul>
      </aside>
    </div>`;
  const count = app.querySelector('#sketch-count')!;
  const roster = app.querySelector('#sketch-roster')!;
  const guesser = app.querySelector<HTMLElement>('#sketch-guesser')!;
  const progress = app.querySelector('#sketch-progress')!;
  const score = app.querySelector<HTMLElement>('#sketch-score')!;
  const clock = mountSketchCountdown(app.querySelector<HTMLElement>('#sketch-clock')!);
  const join = app.querySelector<HTMLElement>('#sketch-join')!;
  const result = app.querySelector<HTMLElement>('#sketch-result')!;
  const composite = result.querySelector('canvas')!;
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

  const finalResult = () => state?.phase === 'result' && state.number === state.totalRounds;
  const gameProgress = () => state?.phase === 'lobby' ? state.resume : state;
  function render() {
    const canStart = socket.connected && !pending && players >= MIN_SKETCH_PLAYERS && players <= MAX_SKETCH_PLAYERS;
    const final = finalResult();
    const current = gameProgress();
    start.hidden = !host || state?.phase !== 'lobby';
    start.textContent = current ? 'Restart round' : 'Start game';
    next.hidden = !host || state?.phase !== 'result' || final;
    start.disabled = next.disabled = !canStart;
    reset.hidden = !host || (state?.phase !== 'drawing' && state?.phase !== 'guessing');
    reset.disabled = lobby.disabled = !socket.connected || pending;
    lobby.hidden = !host || !current;
    lobby.textContent = final ? 'Return to lobby' : 'End game';
    const hasArt = Boolean(state && 'layers' in state && state.layers);
    join.hidden = hasArt || state?.phase === 'result';
    result.hidden = !join.hidden;
    composite.hidden = !hasArt;
    resultTitle.textContent = final ? 'Game complete' : state?.phase === 'result' ? 'Round result' : 'Combined picture';
    guesser.hidden = !state || state.phase === 'lobby';
    guesser.textContent = state && state.phase !== 'lobby' ? `Guesser: ${state.guesser}` : '';
    score.hidden = !current;
    score.textContent = current ? (final ? `Final score: ${current.score} / ${current.totalRounds}`
      : `Round ${current.number} of ${current.totalRounds} · Team score: ${current.score}`) : '';
    if (state?.phase === 'drawing') {
      progress.textContent = `${state.submitted} of ${state.total} drawings submitted.`
        + (state.offline ? ' If anyone stays offline, their latest draft will be used.' : '');
    } else if (state?.phase === 'guessing') {
      progress.textContent = state.usedDrafts
        ? 'Time’s up. Drafts are in, and the guesser is answering.' : 'The guesser is answering on their phone.';
    } else if (state?.phase === 'result') {
      progress.textContent = `${sketchOutcomeText[state.outcome]}. The answer was ${state.answer}.`
        + (host && !final && !canStart && !pending ? ' Connect 2–8 players for the next round.' : '');
    } else {
      progress.textContent = current ? 'Round canceled. Restart when everyone is ready.'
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

  socket.on('connect', () => socket.emit('lobby:watch'));
  socket.on('room:role', value => { host = value; render(); });
  socket.on('lobby:state', lobby => {
    players = lobby.count;
    count.textContent = `${players} connected`;
    roster.replaceChildren(...(players ? lobby.players : ['No players yet.']).map(nickname => {
      const row = document.createElement('li');
      row.textContent = nickname;
      return row;
    }));
    render();
  });
  socket.on('sketch:state', next => {
    const layers = 'layers' in next ? next.layers : undefined;
    if ('layers' in next && layers && (!state || !('layers' in state) || state.roundId !== next.roundId)) {
      paintComposite(composite, layers);
    } else if (!layers) {
      composite.width = 0;
    }
    clock.set(next.phase === 'drawing' ? 'Drawing' : 'Guessing', 'remainingMs' in next ? next.remainingMs : undefined);
    state = next;
    render();
  });
  const offline = () => {
    count.textContent = 'Lobby offline. Reconnecting…';
    roster.replaceChildren();
    clock.set('');
    render();
  };
  socket.on('disconnect', offline);
  socket.on('connect_error', offline);
  void showJoinLink(game, id);
}

function showSketchPlayer(app: HTMLElement, id: string) {
  document.title = `Join ${name} · PartyHub`;
  app.classList.add('player-page', 'sketch-page', 'sketch-phone');
  app.innerHTML = `
    <nav><a class="back" href="${path}">← Switch room</a></nav>
    <p class="eyebrow">Room ${id.toUpperCase()}</p>
    <h1>${name}</h1>
    <section class="panel">
      ${joinForm('Pencil')}
      <p class="status" id="player-status" role="status">Connecting…</p>
      <div id="waiting" hidden>
        <h2 id="sketch-player"></h2>
        <p class="muted" id="sketch-wait">Waiting for the next round.</p>
        <p id="sketch-phone-clock" class="sketch-clock" hidden></p>
        <div id="sketch-guessing" hidden>
          <p class="eyebrow">You’re the guesser</p>
          <h2 id="sketch-guess-prompt" aria-live="polite"></h2>
          <p id="sketch-guess-detail" class="muted"></p>
          <form id="sketch-answer" hidden>
            <label for="sketch-answer-text">Your guess</label>
            <input id="sketch-answer-text" type="text" maxlength="${MAX_SKETCH_ANSWER}" autocomplete="off" required>
            <button type="submit">Submit guess</button>
          </form>
          <p id="sketch-answer-feedback" class="status" role="status"></p>
        </div>
        <p class="muted" id="sketch-drawer-waiting" hidden>The picture is up. The guesser is answering now.</p>
        <div id="sketch-phone-result" hidden>
          <h2 id="sketch-phone-outcome"></h2>
          <p id="sketch-phone-score" aria-live="polite"></p>
        </div>
        <div id="sketch-drawing" hidden>
          <p class="eyebrow" id="sketch-target"></p>
          <h2 id="sketch-component"></h2>
          <p id="sketch-instruction"></p>
          <div class="sketch-tools" id="sketch-tools">
            <canvas class="sketch-art" aria-label="Finger drawing canvas"></canvas>
            <div class="sketch-actions">
              <button type="button" id="sketch-undo">Undo</button>
              <button type="button" id="sketch-clear">Clear</button>
              <button type="button" id="sketch-submit">Submit</button>
            </div>
            <p class="muted sketch-tip">Dots mark joins. Your draft goes in automatically when time runs out.</p>
          </div>
          <p class="status" id="sketch-feedback" role="status"></p>
        </div>
      </div>
    </section>`;
  const player = app.querySelector<HTMLElement>('#sketch-player')!;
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
  const instruction = app.querySelector('#sketch-instruction')!;
  const undo = app.querySelector<HTMLButtonElement>('#sketch-undo')!;
  const clear = app.querySelector<HTMLButtonElement>('#sketch-clear')!;
  const submit = app.querySelector<HTMLButtonElement>('#sketch-submit')!;
  const socket = connectRoom(game, id, true);
  let role: SketchRole | null = null;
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
    feedback.textContent = assignment()?.submitted ? 'Drawing submitted. Look at the shared screen.'
      : !online ? 'Reconnect to submit your drawing.'
      : sending ? 'Submitting…'
      : !clock.active() ? 'Drawing time is up.'
      : error || (canvas.full() ? 'Drawing limit reached. Undo a stroke or submit.' : '');
  }

  function render() {
    const task = assignment();
    const guess = role?.role === 'guesser' ? role : null;
    drawing.hidden = !task;
    guessing.hidden = !guess;
    player.hidden = waiting.hidden = Boolean(role);
    tools.hidden = Boolean(task?.submitted);
    const revealed = guess?.phase === 'guessing';
    guessPrompt.textContent = guess ? (revealed ? 'Guess the picture on the shared screen' : 'Wait for the drawings') : '';
    guessDetail.textContent = guess ? (revealed ? 'Type your answer below. Your guess stays private.'
      : 'The picture appears when everyone submits or time runs out.') : '';
    answerForm.hidden = !revealed;
    answerInput.disabled = !revealed || !online || !clock.active();
    answerButton.disabled = !canAnswer();
    answerFeedback.textContent = !revealed ? '' : !online ? 'Reconnect to submit a guess.'
      : answering ? 'Checking…' : !clock.active() ? 'Guessing time is up.' : answerError;
    drawerWaiting.hidden = role?.role !== 'drawer-waiting';
    result.hidden = role?.role !== 'result';
    outcome.textContent = role?.role === 'result' ? `${sketchOutcomeText[role.outcome]}. The answer was ${role.answer}.` : '';
    score.textContent = role?.role === 'result' ? (role.number === role.totalRounds
      ? `Final score: ${role.score} / ${role.totalRounds}` : `Team score: ${role.score}`) : '';
    if (task) {
      target.textContent = task.target;
      component.textContent = `Draw the ${task.component.replace(/^head-/, 'head and ').replaceAll('-', ' ')}`;
      instruction.textContent = task.instruction;
    } else {
      target.textContent = component.textContent = instruction.textContent = '';
    }
    canvas.show(task, canDraw());
  }

  mountPlayerJoin(game, id, socket, nickname => { player.textContent = nickname; }, () => {
    online = false;
    stopDraftSync();
    clock.set('');
    render();
  }, () => {
    role = null;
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
    clock.set(next?.role === 'guesser' && next.phase === 'guessing' ? 'Guessing' : 'Drawing',
      next && 'remainingMs' in next ? next.remainingMs : undefined);
    render();
    if (continuingDraft) queueDraft();
  });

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
