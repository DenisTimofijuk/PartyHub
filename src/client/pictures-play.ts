import { PICTURE_CARD_COUNT, type PictureAssignment, type PictureChoice, type PictureKey, type PicturePlay, type PictureReply } from '../shared/codenames-pictures.js';
import { cellLabels, mountPictureKey } from './pictures-key.js';
import { teamName } from './pictures-setup.js';
import type { connectRoom } from './rooms.js';

const numberLabel = (index: number) => String(index + 1).padStart(2, '0');

export function pictureBoard(phone = false) {
  return `<ol class="pictures-board" aria-label="Picture board">
    ${Array.from({ length: PICTURE_CARD_COUNT }, (_, i) => `<li>
      <span class="picture-card-face">${numberLabel(i)}</span>
      <span class="picture-card-votes" hidden></span>
      ${phone ? '<button class="picture-card-action" type="button" hidden></button>' : ''}
    </li>`).join('')}
  </ol>`;
}

export function playPanel(phone = false) {
  return `<section class="${phone ? '' : 'panel '}picture-play" aria-label="Turn" hidden>
    <p class="eyebrow" data-picture-turn role="status"></p>
    <p class="picture-agents">
      <strong data-agents-red></strong><strong data-agents-blue></strong>
    </p>
    <p class="picture-clue" hidden></p>
    <p class="picture-guesses muted" hidden></p>
    <p class="muted picture-consensus" hidden></p>
    <p class="picture-countdown" role="status" hidden></p>
    ${phone ? `<form class="picture-clue-form" hidden>
      <label>Clue word <input name="word" placeholder="One word" maxlength="40" autocomplete="off" required></label>
      <label>Count <input name="count" type="number" min="1" max="8" value="1" required></label>
      <button type="submit">Give clue</button>
    </form>
    <button class="room-button picture-end-turn" type="button" aria-pressed="false" hidden>End turn</button>
    <p class="status picture-play-feedback" role="status" hidden></p>` : ''}
  </section>`;
}

export function mountPicturesPlay(app: HTMLElement, socket: ReturnType<typeof connectRoom>, phone = false) {
  const panel = app.querySelector<HTMLElement>('.picture-play')!;
  const turn = panel.querySelector<HTMLElement>('[data-picture-turn]')!;
  const red = panel.querySelector<HTMLElement>('[data-agents-red]')!;
  const blue = panel.querySelector<HTMLElement>('[data-agents-blue]')!;
  const guesses = panel.querySelector<HTMLElement>('.picture-guesses')!;
  const endTurn = panel.querySelector<HTMLButtonElement>('.picture-end-turn');
  const clue = panel.querySelector<HTMLElement>('.picture-clue')!;
  const consensus = panel.querySelector<HTMLElement>('.picture-consensus')!;
  const countdown = panel.querySelector<HTMLElement>('.picture-countdown')!;
  const feedback = panel.querySelector<HTMLElement>('.picture-play-feedback');
  const form = panel.querySelector<HTMLFormElement>('.picture-clue-form');
  const drawKey = phone ? mountPictureKey(app) : undefined;
  const tiles = [...app.querySelectorAll<HTMLElement>('.pictures-board li')].map(tile => ({
    tile,
    face: tile.querySelector<HTMLElement>('.picture-card-face')!,
    votes: tile.querySelector<HTMLElement>('.picture-card-votes')!,
    action: tile.querySelector<HTMLButtonElement>('.picture-card-action'),
  }));

  let state: PicturePlay | undefined;
  let player: PictureAssignment | undefined;
  let key: PictureKey | undefined;
  let pending = false;
  const ownVote = () => state?.votes.find(vote => vote.id === player?.id);
  const editableClue = () => state?.stage === 'clue' && player?.role === 'spymaster' && player.team === state.activeTeam;
  const editableVote = () => state?.stage === 'guess' && player?.role === 'operative' && player.team === state.activeTeam && ownVote();

  function render() {
    panel.hidden = !state;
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
    tiles.forEach(({ tile, face, votes, action }, index) => {
      const covered = revealed.get(index + 1);
      const role = covered ?? map?.cells[index];
      tile.toggleAttribute('data-picture-revealed', Boolean(covered));
      tile.toggleAttribute('data-picture-selected', selected === index + 1);
      const label = numberLabel(index);
      if (role) tile.dataset.pictureCell = role;
      else delete tile.dataset.pictureCell;
      const roleLabel = role ? cellLabels[role] : undefined;
      // Preserve the key's position labels, but cover the public placeholder on reveal.
      face.textContent = !roleLabel ? label : map ? `${label} ${roleLabel.symbol}${covered ? ' ✓' : ''}`
        : `${roleLabel.symbol}`;
      const accessible = roleLabel ? `Card ${label}: ${roleLabel.name}${covered ? ', revealed' : ''}` : `Card ${label}`;
      if (roleLabel) tile.setAttribute('aria-label', accessible);
      else tile.removeAttribute('aria-label');
      const names = marks.get(index + 1) ?? [];
      votes.hidden = names.length === 0;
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
    }
    if (!state) return;
    red.textContent = `Red agents: ${state.remainingAgents.red}`;
    blue.textContent = `Blue agents: ${state.remainingAgents.blue}`;
    guesses.hidden = state.stage !== 'guess';
    guesses.textContent = `Guesses left: ${state.guessesLeft}`;
    const team = teamName[state.activeTeam];
    turn.textContent = state.winner ? `${teamName[state.winner]} wins.`
      : state.stage === 'clue' ? `${team} to give a clue` : `${team} to guess`;
    clue.hidden = !state.clue;
    clue.textContent = state.clue ? `${state.clue.word} · ${state.clue.count}` : '';
    consensus.hidden = state.stage !== 'guess';
    const agreeing = Math.max(ending.length, ...[...marks.values()].map(names => names.length));
    consensus.textContent = state.votes.length
      ? `${agreeing}/${state.votes.length} agree · ${state.votes.filter(vote => vote.choice !== null).length} selected${ending.length ? ` · End turn: ${ending.join(', ')}` : ''}`
      : `Waiting for a connected ${team} operative.`;
    countdown.hidden = !state.countdown;
    const choice = state.countdown?.choice;
    countdown.textContent = state.countdown
      ? `${choice === 'end-turn' ? 'Ending turn' : `Card ${String(choice).padStart(2, '0')}`} in ${state.countdown.seconds}…` : '';
    if (form) {
      form.hidden = !editableClue();
      form.querySelector('button')!.disabled = pending;
    }
  }

  function showFeedback(message = '') {
    if (!feedback) return;
    feedback.textContent = message;
    feedback.hidden = !message;
  }

  async function act(request: () => Promise<PictureReply>) {
    if (pending || !socket.connected) return;
    const connection = socket.id;
    pending = true;
    showFeedback();
    render();
    try {
      const result = await request();
      if (socket.id === connection && !result.ok) showFeedback(result.message);
    } catch {
      if (socket.id === connection) showFeedback('The room did not respond. Try again.');
    } finally {
      if (socket.id === connection) {
        pending = false;
        render();
      }
    }
  }

  form?.addEventListener('submit', event => {
    event.preventDefault();
    if (!state || !editableClue()) return;
    const values = new FormData(form);
    const intent = { word: String(values.get('word') ?? ''), count: Number(values.get('count')), turn: state.turn };
    void act(() => socket.timeout(4000).emitWithAck('pictures:clue', intent));
  });
  function select(choice: PictureChoice) {
    const vote = editableVote();
    if (!state || !vote || (choice === 'end-turn' && !state.canEndTurn)) return;
    const intent = { choice, step: state.step, revision: vote.revision };
    void act(() => socket.timeout(4000).emitWithAck('pictures:select', intent));
  }
  tiles.forEach(({ action }, index) => action?.addEventListener('click', () => select(index + 1)));
  endTurn?.addEventListener('click', () => select('end-turn'));
  socket.on('pictures:play', next => {
    if (state?.turn !== next.turn || state?.stage !== next.stage) {
      showFeedback();
      form?.reset();
    }
    state = next;
    render();
  });
  function offline() {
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
