import { ROOM_GAMES } from '../../../shared/lobby.js';
import { joinForm, mountPlayerJoin } from '../../../client/player-join.js';
import { connectRoom, mountEndRoom, showJoinLink } from '../../../client/rooms.js';
import { MIN_SKETCH_PLAYERS, MAX_SKETCH_PLAYERS, type SketchReply, type SketchRole, type SketchState } from '../shared/sketch.js';
import { mountSketchCanvas, paintComposite } from './sketch-canvas.js';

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
    <p class="lead">One player guesses. Everyone else draws a piece on their phone. Once all drawings are in, guess out loud.</p>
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
        <h2>Combined picture</h2>
        <canvas class="sketch-art" aria-label="Combined picture" role="img"></canvas>
      </section>
      <aside class="panel" aria-label="Live roster">
        <p class="eyebrow">Live roster</p>
        <h2 id="sketch-count" aria-live="polite">Connecting to lobby…</h2>
        <p id="sketch-guesser" class="eyebrow" hidden></p>
        <p id="sketch-progress" class="status" role="status"></p>
        <div class="sketch-actions">
          <button class="room-button" type="button" id="sketch-start" hidden>Start round</button>
          <button class="room-button" type="button" id="sketch-next" hidden>Next round</button>
          <button class="room-button" type="button" id="sketch-reset" hidden>Return to lobby</button>
        </div>
        <p id="sketch-error" class="status" role="status" hidden></p>
        <ul class="roster" id="sketch-roster"></ul>
      </aside>
    </div>`;
  const count = app.querySelector('#sketch-count')!;
  const roster = app.querySelector('#sketch-roster')!;
  const guesser = app.querySelector<HTMLElement>('#sketch-guesser')!;
  const progress = app.querySelector('#sketch-progress')!;
  const join = app.querySelector<HTMLElement>('#sketch-join')!;
  const result = app.querySelector<HTMLElement>('#sketch-result')!;
  const composite = result.querySelector('canvas')!;
  const start = app.querySelector<HTMLButtonElement>('#sketch-start')!;
  const next = app.querySelector<HTMLButtonElement>('#sketch-next')!;
  const reset = app.querySelector<HTMLButtonElement>('#sketch-reset')!;
  const error = app.querySelector<HTMLElement>('#sketch-error')!;
  const socket = connectRoom(game, id);
  mountEndRoom(app, socket);
  let host = false;
  let pending = false;
  let players = 0;
  let state: SketchState | undefined;

  function render() {
    const canStart = socket.connected && !pending && players >= MIN_SKETCH_PLAYERS && players <= MAX_SKETCH_PLAYERS;
    start.hidden = !host || state?.phase !== 'lobby';
    next.hidden = !host || state?.phase !== 'revealed';
    start.disabled = next.disabled = !canStart;
    reset.hidden = !host || !state || state.phase === 'lobby';
    reset.disabled = !socket.connected || pending;
    reset.textContent = state?.phase === 'drawing' ? 'Cancel round' : 'Return to lobby';
    join.hidden = state?.phase === 'revealed';
    result.hidden = !join.hidden;
    guesser.hidden = !state || state.phase === 'lobby';
    guesser.textContent = state && state.phase !== 'lobby' ? `Guesser: ${state.guesser}` : '';
    if (state?.phase === 'drawing') {
      progress.textContent = `${state.submitted} of ${state.total} drawings submitted.`
        + (state.offline ? ' Waiting for a drawer to reconnect; the host can cancel.' : '');
    } else if (state?.phase === 'revealed') {
      progress.textContent = 'Guesser: say your answer out loud.'
        + (host && !canStart && !pending ? ' Connect 2–8 players for the next round.' : '');
    } else {
      progress.textContent = state?.phase === 'lobby' ? 'Connect 2–8 players to start a round.' : '';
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
    if (state?.phase !== 'revealed') return;
    const { roundId } = state;
    void act(() => socket.timeout(4000).emitWithAck('sketch:next', roundId));
  });
  reset.addEventListener('click', () => {
    if (!state || state.phase === 'lobby') return;
    const { roundId } = state;
    void act(() => socket.timeout(4000).emitWithAck('sketch:reset', roundId));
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
    if (next.phase === 'revealed' && (state?.phase !== 'revealed' || state.roundId !== next.roundId)) {
      paintComposite(composite, next.layers);
    } else if (next.phase !== 'revealed' && state?.phase === 'revealed') {
      composite.width = 0;
    }
    state = next;
    render();
  });
  const offline = () => {
    count.textContent = 'Lobby offline. Reconnecting…';
    roster.replaceChildren();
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
        <div id="sketch-guessing" hidden>
          <p class="eyebrow">You’re the guesser</p>
          <h2 id="sketch-guess-prompt" aria-live="polite"></h2>
          <p id="sketch-guess-detail" class="muted"></p>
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
            <p class="muted sketch-tip">Dots mark joins. They won’t appear in the picture.</p>
          </div>
          <p class="status" id="sketch-feedback" role="status"></p>
        </div>
      </div>
    </section>`;
  const player = app.querySelector<HTMLElement>('#sketch-player')!;
  const guessing = app.querySelector<HTMLElement>('#sketch-guessing')!;
  const guessPrompt = app.querySelector('#sketch-guess-prompt')!;
  const guessDetail = app.querySelector('#sketch-guess-detail')!;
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
  const canvas = mountSketchCanvas(tools.querySelector('canvas')!, updateControls);

  function canDraw() { return Boolean(online && role?.role === 'drawer' && !role.submitted && !sending); }

  function updateControls() {
    undo.disabled = clear.disabled = submit.disabled = !canDraw() || !canvas.ready();
    feedback.textContent = assignment()?.submitted ? 'Drawing submitted. Look at the shared screen.'
      : !online ? 'Reconnect to submit your drawing.'
      : sending ? 'Submitting…'
      : error || (canvas.full() ? 'Drawing limit reached. Undo a stroke or submit.' : '');
  }

  function render() {
    const task = assignment();
    const guess = role?.role === 'guesser' ? role : null;
    drawing.hidden = !task;
    guessing.hidden = !guess;
    player.hidden = waiting.hidden = Boolean(role);
    tools.hidden = Boolean(task?.submitted);
    guessPrompt.textContent = guess ? (guess.revealed ? 'Guess the picture on the shared screen' : 'Wait for the drawings') : '';
    guessDetail.textContent = guess ? (guess.revealed ? 'Say your guess out loud.' : 'The picture appears when everyone has submitted.') : '';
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
    render();
  }, () => {
    role = null;
    render();
  });
  socket.on('sketch:role', next => {
    if (next?.roundId !== role?.roundId) sending = null;
    if (next?.roundId !== role?.roundId || !online) error = '';
    role = next;
    online = true;
    render();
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
}
