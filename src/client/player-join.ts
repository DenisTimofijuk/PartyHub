import { MAX_NICKNAME, type JoinRequest, type RoomGame } from '../shared/lobby.js';
import { mountRoomEntry } from './room-entry.js';
import { type connectRoom, readPlayerToken, savePlayerToken } from './rooms.js';

export function joinForm(example: string, extraFields = '') {
  return `
      <form id="join-form">
        <label for="nickname">Slapyvardis / Nickname</label>
        <input aria-describedby="player-status" id="nickname" name="nickname" autocomplete="nickname" placeholder="Pvz. ${example}"
          maxlength="${MAX_NICKNAME}" required>${extraFields}
        <button type="submit" class="entry-primary" disabled>Prisijungti / Join</button>
      </form>`;
}

export function mountPlayerJoin(game: RoomGame, id: string, socket: ReturnType<typeof connectRoom>,
  onJoined: (nickname: string) => void, onOffline?: () => void, onReset?: () => void, joinRequest: (nickname: string) => JoinRequest = nickname => ({ nickname })) {
  const form = document.querySelector<HTMLFormElement>('#join-form')!;
  const input = document.querySelector<HTMLInputElement>('#nickname')!;
  const button = form.querySelector('button')!;
  const waiting = document.querySelector<HTMLElement>('#waiting')!;
  const status = document.querySelector('#player-status')!;
  const setEntryTheme = mountRoomEntry(document.querySelector<HTMLElement>('#app')!, game, 'Loading join form…');
  let token = readPlayerToken(game, id);
  let joined = false;

  function report(message: string, error = false) {
    status.textContent = message;
    status.classList.toggle('entry-error', error);
  }

  function connected(nickname: string, credential: string) {
    token = credential;
    savePlayerToken(game, id, credential);
    joined = true;
    form.hidden = true;
    waiting.hidden = false;
    setEntryTheme(false);
    report('Prisijungta / Connected');
    onJoined(nickname);
  }

  socket.on('connect', async () => {
    button.disabled = true;
    if (!token) {
      report('Įvesk slapyvardį / Enter a nickname');
      button.disabled = false;
      return;
    }
    const connection = socket.id;
    report('Atkuriamas ryšys… / Reconnecting…');
    try {
      const result = await socket.timeout(4000).emitWithAck('player:resume', { token });
      if (socket.id !== connection) return;
      if (result.ok) return connected(result.nickname, result.token);
      joined = false;
      // A full room can be temporary; keep the saved identity for a later retry.
      if (!result.retryable) {
        token = null;
        savePlayerToken(game, id, null);
      }
      form.hidden = Boolean(result.retryable);
      onReset?.();
      waiting.hidden = true;
      setEntryTheme(true);
      report(result.message, true);
      button.disabled = Boolean(result.retryable);
    } catch {
      if (socket.id === connection) report('The lobby did not respond. Refresh to retry.', true);
    }
  });

  const offline = () => {
    onOffline?.();
    button.disabled = true;
    report(joined ? 'Ryšys nutrūko. Jungiamasi iš naujo… / Reconnecting…'
      : 'Laukiama ryšio… / Waiting for connection…');
  };
  socket.on('disconnect', offline);
  socket.on('connect_error', offline);

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!socket.connected || button.disabled) return;
    const connection = socket.id;
    button.disabled = true;
    report('Jungiamasi… / Joining…');
    try {
      const result = await socket.timeout(4000).emitWithAck('player:join', joinRequest(input.value));
      if (socket.id !== connection) return;
      if (result.ok) return connected(result.nickname, result.token);
      report(result.message, true);
    } catch {
      if (socket.id === connection) report('The lobby did not respond. Try again.', true);
    }
    if (socket.id === connection) button.disabled = false;
  });
}
