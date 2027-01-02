import { PICTURE_CARD_COUNT, type PictureAssignment, type PictureChoice, type PictureKey, type PicturePlay, type PictureReply } from '../shared/codenames-pictures.js';
import { cellLabels, mountPictureKey } from './pictures-key.js';
import { createTurnHaptics } from '../../../client/turn-haptics.js';
import { teamName } from './pictures-setup.js';
import type { connectRoom } from '../../../client/rooms.js';

const numberLabel = (index: number) => String(index + 1).padStart(2, '0');

export function pictureBoard(phone = false) {
  return `<ol class="pictures-board" aria-label="Picture board">
    ${Array.from({ length: PICTURE_CARD_COUNT }, (_, i) => `<li>
      <img class="picture-card-art" alt="" width="512" height="512" draggable="false" hidden>
      <span class="picture-card-face">${numberLabel(i)}</span>
      <span class="picture-card-number" aria-hidden="true">${numberLabel(i)}</span>
      <span class="picture-card-timer" aria-hidden="true" hidden></span>
      <span class="picture-card-votes" hidden></span>
      ${phone ? '<button class="picture-card-action" type="button" hidden></button>' : ''}
    </li>`).join('')}
  </ol>`;
}

export function playPanel(phone = false) {
  return `<section class="${phone ? '' : 'panel picture-wood-panel '}picture-play" aria-label="Turn" hidden>
    ${phone ? '' : '<p class="eyebrow" data-picture-turn role="status"></p>'}
    <div class="picture-result" role="status" hidden><h2></h2><p></p></div>
    ${phone ? '' : `<p class="picture-agents">
      <strong data-agents-red></strong><strong data-agents-blue></strong>
    </p>`}
    <p class="picture-offline-wait" role="status" hidden></p><p class="picture-clue" hidden></p>
    <p class="picture-guesses muted" hidden></p>
    <p class="muted picture-consensus" hidden></p>
    <p class="picture-countdown" role="status" hidden></p>
    ${phone ? `<form class="picture-clue-form" hidden>
      <label>Užuomina / Clue <input name="word" placeholder="Vienas žodis" maxlength="40" autocomplete="off" required></label>
      <label>Kiekis <input name="count" type="number" inputmode="numeric" min="1" max="8" value="1" required></label>
      <button type="submit">Pateikti / Give clue</button>
    </form>
    <button class="room-button picture-end-turn" type="button" aria-pressed="false" hidden>Baigti ėjimą / End turn</button>`
      : '<button class="room-button picture-return" type="button" hidden>Į laukiamąjį / Lobby</button>'}
    <p class="status picture-play-feedback" role="status" hidden></p>
  </section>`;
}

export function mountPicturesPlay(app: HTMLElement, socket: ReturnType<typeof connectRoom>, phone = false) {
  const panel = app.querySelector<HTMLElement>('.picture-play')!;
  const turn = panel.querySelector<HTMLElement>('[data-picture-turn]');
  const actionStatus = app.querySelector<HTMLElement>('.picture-action-status');
  const playerPanel = actionStatus?.closest('.edge-glow');
  const teamPanels = app.querySelectorAll<HTMLElement>('[data-picture-team-card]');
  const haptics = phone ? createTurnHaptics() : undefined;
  const red = panel.querySelector<HTMLElement>('[data-agents-red]');
  const blue = panel.querySelector<HTMLElement>('[data-agents-blue]');
  const guesses = panel.querySelector<HTMLElement>('.picture-guesses')!;
  const endTurn = panel.querySelector<HTMLButtonElement>('.picture-end-turn');
  const clue = panel.querySelector<HTMLElement>('.picture-clue')!;
  const consensus = panel.querySelector<HTMLElement>('.picture-consensus')!;
  const countdown = panel.querySelector<HTMLElement>('.picture-countdown')!;
  const offlineWait = panel.querySelector<HTMLElement>('.picture-offline-wait')!;
  const feedback = panel.querySelector<HTMLElement>('.picture-play-feedback')!;
  const result = panel.querySelector<HTMLElement>('.picture-result')!;
  const winner = result.querySelector('h2')!;
  const reason = result.querySelector('p')!;
  const returnToLobby = panel.querySelector<HTMLButtonElement>('.picture-return');
  const form = panel.querySelector<HTMLFormElement>('.picture-clue-form');
  const drawKey = phone ? mountPictureKey(app) : undefined;
  const board = app.querySelector<HTMLOListElement>('.pictures-board')!;
  const tiles = [...board.querySelectorAll('li')].map(tile => ({
    tile,
    art: tile.querySelector<HTMLImageElement>('.picture-card-art')!,
    face: tile.querySelector<HTMLElement>('.picture-card-face')!,
    timer: tile.querySelector<HTMLElement>('.picture-card-timer')!,
    votes: tile.querySelector<HTMLElement>('.picture-card-votes')!,
    action: tile.querySelector<HTMLButtonElement>('.picture-card-action'),
  }));

  let state: PicturePlay | undefined;
  let player: PictureAssignment | undefined;
  let key: PictureKey | undefined;
  let pending = false;
  let isHost = false;
  const ownVote = () => state?.votes.find(vote => vote.id === player?.id);
  const editableClue = () => state?.stage === 'clue' && player?.role === 'spymaster' && player.team === state.activeTeam;
  const editableVote = () => state?.stage === 'guess' && player?.role === 'operative' && player.team === state.activeTeam && ownVote();

  function render() {
    panel.hidden = !state;
    const active = Boolean(state && state.stage !== 'finished' && (!phone || player));
    if (active) {
      app.dataset.picturesPlay = phone ? player!.role : 'display';
    } else {
      delete app.dataset.picturesPlay;
    }
    if (actionStatus) {
      // Use the same eligibility as the clue form and card controls, not just team colour.
      const action = editableClue() ? 'Tavo eilė: duok užuominą / Give a clue' : editableVote() ? 'Tavo eilė: spėk / Guess' : '';
      playerPanel?.toggleAttribute('data-edge-glow', Boolean(action));
      if (state && player) haptics?.update(`${state.roundId}:${state.turn}:${state.stage}`, Boolean(action));
      if (actionStatus.textContent !== action) actionStatus.textContent = action;
    }
    for (const teamPanel of teamPanels) {
      teamPanel.toggleAttribute('data-edge-glow', active && teamPanel.dataset.pictureTeamCard === state?.activeTeam);
    }
    // Phone clients only request artwork for a confirmed operative assignment.
    const pictures = !phone || player?.role === 'operative' ? state?.pictures : null;
    board.toggleAttribute('data-picture-images', Boolean(pictures));
    if (state && state.stage !== 'finished') document.body.dataset.pictureTurnTeam = state.activeTeam;
    else delete document.body.dataset.pictureTurnTeam;
    const map = player?.role === 'spymaster' && state ? key : undefined;
    drawKey?.(map);
    const marks = new Map<number, string[]>();
    const revealed = new Map(state?.revealed.map(({ card, role }) => [card, role]));
    const ending: string[] = [];
    for (const { choice, nickname } of state?.votes ?? []) {
      if (choice === 'end-turn') ending.push(nickname);
      else if (choice !== null) {
        const names = marks.get(choice) ?? [];
        names.push(nickname);
        marks.set(choice, names);
      }
    }
    const selected = ownVote()?.choice;
    const choice = state?.countdown?.choice;
    tiles.forEach(({ tile, art, face, votes, timer, action }, index) => {
      const covered = revealed.get(index + 1);
      const role = covered ?? map?.cells[index];
      const picture = pictures?.[index];
      const artPath = picture ? `/codenames-pictures/art/${picture}` : null;
      if (art.getAttribute('src') !== artPath) {
        if (artPath) art.src = artPath;
        else art.removeAttribute('src');
      }
      const showArt = Boolean(artPath && !covered && (!art.complete || art.naturalWidth));
      art.hidden = !showArt;
      tile.toggleAttribute('data-picture-art', showArt);
      face.hidden = showArt;
      tile.toggleAttribute('data-picture-revealed', Boolean(covered));
      tile.toggleAttribute('data-picture-selected', selected === index + 1);
      const label = numberLabel(index);
      if (role) tile.dataset.pictureCell = role;
      else delete tile.dataset.pictureCell;
      const roleLabel = role ? cellLabels[role] : undefined;
      face.textContent = !roleLabel ? label : map
        ? `${label} ${roleLabel.symbol}${covered ? ' ✓' : ''}` : roleLabel.symbol;
      const accessible = roleLabel ? `Card ${label}: ${roleLabel.name}${covered ? ', revealed' : ''}` : `Card ${label}`;
      if (roleLabel) tile.setAttribute('aria-label', accessible);
      else tile.removeAttribute('aria-label');
      const names = marks.get(index + 1) ?? [];
      votes.hidden = names.length === 0;
      tile.toggleAttribute('data-picture-voted', names.length > 0);
      timer.hidden = !active || choice !== index + 1;
      timer.textContent = timer.hidden ? '' : String(state?.countdown?.seconds ?? '');
      votes.title = names.join(', ');
      // Two visible characters per player, with a suffix to distinguish identical initials.
      const badges = names.map(name => Array.from(name.replace(/\s/gu, '')).slice(0, 2).join(''));
      votes.textContent = badges.slice(0, 4).map((badge, i) =>
        badges.indexOf(badge) === badges.lastIndexOf(badge) ? badge : `${badge}${i + 1}`).join(' · ')
        + (badges.length > 4 ? ` +${badges.length - 4}` : '');
      if (action) {
        action.hidden = !editableVote() || Boolean(covered);
        action.disabled = action.hidden || pending;
        action.setAttribute('aria-label', accessible);
        action.setAttribute('aria-pressed', String(selected === index + 1));
      }
    });
    if (endTurn) {
      endTurn.hidden = !state?.canEndTurn || !editableVote();
      endTurn.disabled = pending;
      endTurn.setAttribute('aria-pressed', String(selected === 'end-turn'));
      endTurn.toggleAttribute('data-vote-confirmed', selected === 'end-turn');
      endTurn.textContent = selected === 'end-turn'
        ? `✓ Laukiama ${ending.length}/${state!.votes.length} · Atšaukti / Undo`
        : `Baigti ėjimą / End turn${ending.length ? ` (${ending.length}/${state!.votes.length})` : ''}`;
    }
    if (returnToLobby) {
      returnToLobby.hidden = !isHost || !(state?.result || state?.waitingFor?.length);
      returnToLobby.textContent = state?.result ? 'Į laukiamąjį / Lobby' : 'Nutraukti / Cancel game';
      returnToLobby.disabled = pending || !socket.connected;
    }
    offlineWait.hidden = !phone || !state?.waitingFor?.length;
    offlineWait.textContent = state?.waitingFor?.length ? '⏸ Laukiama / Waiting: ' + state.waitingFor.join(', ') : '';
    if (!state) {
      for (const element of [turn, winner, reason, red, blue, guesses, clue, consensus, countdown]) if (element) element.textContent = '';
      return;
    }
    if (red) red.textContent = `Raudoni / Red: ${state.remainingAgents.red}`;
    if (blue) blue.textContent = `Mėlyni / Blue: ${state.remainingAgents.blue}`;
    guesses.hidden = state.stage !== 'guess' || (phone && !editableVote());
    guesses.textContent = `Liko spėjimų: ${state.guessesLeft}`;
    const team = teamName[state.activeTeam];
    if (turn) {
      turn.hidden = Boolean(state.result);
      turn.textContent = state.waitingFor?.length ? '⏸ Laukiama / Waiting: ' + state.waitingFor.join(', ') : state.stage === 'clue' ? `${team}: užuomina` : `${team}: spėja`;
    }
    result.hidden = !state.result;
    winner.textContent = state.result ? `${teamName[state.result.winner]} laimėjo! / Wins!` : '';
    reason.textContent = state.result?.reason === 'agents' ? 'All their agents were found.'
      : state.result?.reason === 'assassin' ? `${team} revealed the assassin.` : '';
    clue.hidden = !state.clue || Boolean(state.result);
    clue.textContent = state.clue ? `${state.clue.word} · ${state.clue.count}` : '';
    consensus.hidden = state.stage !== 'guess' || (phone && !editableVote());
    const agreeing = Math.max(ending.length, ...[...marks.values()].map(names => names.length));
    consensus.textContent = state.votes.length
      ? `${agreeing}/${state.votes.length} sutinka / agree${!phone && ending.length ? ` · Baigti: ${ending.join(', ')}` : ''}`
      : 'Laukiama žaidėjų / Waiting';
    // Keep an empty status line on the TV so consensus never moves the board.
    countdown.hidden = phone ? !editableVote() : !state.countdown && !active;
    countdown.textContent = state.countdown
      ? `${choice === 'end-turn' ? 'Ėjimas baigiamas' : `Kortelė ${String(choice).padStart(2, '0')}`} · ${state.countdown.seconds}…` : '';
    if (form) {
      form.hidden = !editableClue();
      form.querySelector('button')!.disabled = pending;
    }
  }

  function showFeedback(message = '') {
    feedback.textContent = message;
    feedback.hidden = !message;
  }

  async function act(request: () => Promise<PictureReply>) {
    if (pending || !socket.connected || !state) return;
    const connection = socket.id;
    const roundId = state.roundId;
    const stillCurrent = () => socket.id === connection && state?.roundId === roundId;
    pending = true;
    showFeedback();
    render();
    try {
      const result = await request();
      if (stillCurrent() && !result.ok) showFeedback(result.message);
    } catch {
      if (stillCurrent()) showFeedback('The room did not respond. Try again.');
    } finally {
      if (stillCurrent()) {
        pending = false;
        render();
      }
    }
  }

  form?.addEventListener('submit', event => {
    event.preventDefault();
    if (!state || !editableClue()) return;
    const values = new FormData(form);
    const intent = { roundId: state.roundId, word: String(values.get('word') ?? ''), count: Number(values.get('count')), turn: state.turn };
    void act(() => socket.timeout(4000).emitWithAck('pictures:clue', intent));
  });
  function select(choice: PictureChoice) {
    const vote = editableVote();
    if (!state || !vote || (choice === 'end-turn' && !state.canEndTurn)) return;
    const intent = { roundId: state.roundId, choice, step: state.step, revision: vote.revision };
    void act(() => socket.timeout(4000).emitWithAck('pictures:select', intent));
  }
  tiles.forEach(({ art, action }, index) => {
    art.addEventListener('error', render);
    action?.addEventListener('click', () => select(index + 1));
  });
  endTurn?.addEventListener('click', () => select('end-turn'));
  returnToLobby?.addEventListener('click', () => {
    if (!state || !isHost || (!state.result && !state.waitingFor?.length)) return;
    if (!state.result && !confirm('Nutraukti žaidimą? / Cancel game?')) return;
    const roundId = state.roundId;
    void act(() => socket.timeout(4000).emitWithAck('pictures:lobby', roundId));
  });
  socket.on('room:role', host => { isHost = host; render(); });
  socket.on('pictures:setup', next => {
    if (next.phase !== 'setup') return;
    haptics?.update('lobby', false);
    state = key = undefined;
    pending = false;
    showFeedback();
    form?.reset();
    render();
  });
  socket.on('pictures:play', next => {
    if (state?.roundId !== next.roundId || state.turn !== next.turn || state.stage !== next.stage) {
      showFeedback();
      form?.reset();
    }
    state = next;
    render();
  });
  function offline() {
    haptics?.reset();
    state = player = key = undefined;
    pending = false;
    showFeedback();
    render();
  }
  socket.on('disconnect', offline);
  socket.on('connect_error', offline);
  socket.on('room:closed', offline);
  window.addEventListener('pagehide', offline);

  return (assignment?: PictureAssignment, privateKey?: PictureKey) => {
    player = assignment;
    key = privateKey;
    render();
  };
}
