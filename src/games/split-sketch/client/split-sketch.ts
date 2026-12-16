import { ROOM_GAMES } from '../../../shared/lobby.js';
import { joinForm, mountPlayerJoin } from '../../../client/player-join.js';
import { connectRoom, mountEndRoom, showJoinLink } from '../../../client/rooms.js';
import type { SketchAssignment, SketchReply, SketchState } from '../shared/sketch.js';
import { mountSketchCanvas, paintComposite } from './sketch-canvas.js';

const game = 'split-sketch';
const { name, path } = ROOM_GAMES[game];

export const sketchViews = {
  display: showSketchLobby,
  player: showSketchPlayer,
  mark: '<span class="sketch-mark" aria-hidden="true">✎</span>',
  summary: 'Try drawing pieces of one picture on your phones.',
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
    <p class="eyebrow">Room ${id.toUpperCase()} · Drawing pilot</p>
    <h1>${name}</h1>
    <p class="lead">One or two players draw on their phones. When everyone submits, this screen reveals the combined picture.</p>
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
        <ul class="roster" id="sketch-roster"></ul>
        <p id="sketch-progress" class="status" role="status"></p>
        <div class="sketch-actions">
          <button class="room-button" type="button" id="sketch-start" hidden>Start drawing test</button>
          <button class="room-button" type="button" id="sketch-reset" hidden>Return to lobby</button>
        </div>
        <p id="sketch-error" class="status" role="status" hidden></p>
      </aside>
    </div>`;
  const count = app.querySelector('#sketch-count')!;
  const roster = app.querySelector('#sketch-roster')!;
  const progress = app.querySelector('#sketch-progress')!;
  const join = app.querySelector<HTMLElement>('#sketch-join')!;
  const result = app.querySelector<HTMLElement>('#sketch-result')!;
  const composite = result.querySelector('canvas')!;
  const start = app.querySelector<HTMLButtonElement>('#sketch-start')!;
  const reset = app.querySelector<HTMLButtonElement>('#sketch-reset')!;
  const error = app.querySelector<HTMLElement>('#sketch-error')!;
  const socket = connectRoom(game, id);
  mountEndRoom(app, socket);
  let host = false;
  let pending = false;
  let players = 0;
  let state: SketchState | undefined;

  function render() {
    start.hidden = !host || state?.phase !== 'lobby';
    start.disabled = !socket.connected || pending || players < 1 || players > 2;
    reset.hidden = !host || !state || state.phase === 'lobby';
    reset.disabled = !socket.connected || pending;
    reset.textContent = state?.phase === 'drawing' ? 'Cancel test' : 'Return to lobby';
    join.hidden = state?.phase === 'revealed';
    result.hidden = !join.hidden;
    if (state?.phase === 'drawing') {
      progress.textContent = `${state.submitted} of ${state.total} drawings submitted.`
        + (state.offline ? ' Waiting for a drawer to reconnect; the host can cancel.' : '');
    } else {
      progress.textContent = state?.phase === 'lobby'
        ? 'Connect one or two phones to try the drawing pilot.' : '';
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
    <p class="eyebrow">Room ${id.toUpperCase()} · Drawing pilot</p>
    <h1>${name}</h1>
    <section class="panel">
      ${joinForm('Pencil')}
      <p class="status" id="player-status" role="status">Connecting…</p>
      <div id="waiting" hidden>
        <h2 id="sketch-player"></h2>
        <p class="muted" id="sketch-wait">Waiting for the host to start a drawing test.</p>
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
  let assignment: SketchAssignment | null = null;
  let online = false;
  let sending: string | null = null;
  let error = '';
  const canvas = mountSketchCanvas(tools.querySelector('canvas')!, updateControls);

  function canDraw() { return Boolean(online && assignment && !assignment.submitted && !sending); }

  function updateControls() {
    undo.disabled = clear.disabled = submit.disabled = !canDraw() || !canvas.ready();
    feedback.textContent = assignment?.submitted ? 'Drawing submitted. Look at the shared screen.'
      : !online ? 'Reconnect to submit your drawing.'
      : sending ? 'Submitting…'
      : error || (canvas.full() ? 'Drawing limit reached. Undo a stroke or submit.' : '');
  }

  function render() {
    drawing.hidden = !assignment;
    player.hidden = Boolean(assignment);
    waiting.hidden = Boolean(assignment);
    tools.hidden = Boolean(assignment?.submitted);
    if (assignment) {
      target.textContent = assignment.target;
      component.textContent = `Draw the ${assignment.component.replace(/^head-/, 'head and ').replaceAll('-', ' ')}`;
      instruction.textContent = assignment.instruction;
    } else {
      target.textContent = component.textContent = instruction.textContent = '';
    }
    canvas.show(assignment, canDraw());
  }

  mountPlayerJoin(game, id, socket, nickname => { player.textContent = nickname; }, () => {
    online = false;
    render();
  }, () => {
    assignment = null;
    render();
  });
  socket.on('sketch:assignment', next => {
    if (next?.roundId !== assignment?.roundId) sending = null;
    if (next?.roundId !== assignment?.roundId || !online) error = '';
    assignment = next;
    online = true;
    render();
  });

  undo.addEventListener('click', () => { error = ''; canvas.undo(); });
  clear.addEventListener('click', () => { error = ''; canvas.clear(); });
  submit.addEventListener('click', async () => {
    if (!assignment || !canDraw() || !canvas.ready()) return;
    const { roundId } = assignment;
    sending = roundId;
    error = '';
    render();
    try {
      const reply = await socket.timeout(5000).emitWithAck('sketch:submit', { roundId, strokes: canvas.strokes() });
      if (assignment?.roundId === roundId && !reply.ok) error = reply.message;
    } catch {
      if (assignment?.roundId === roundId) error = 'Could not confirm submission. Try again.';
    } finally {
      if (sending === roundId) sending = null;
      render();
    }
  });
}
