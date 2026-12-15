import { io, type Socket } from 'socket.io-client';
import { RACING_PATH, ROOM_ID, ROOMS_API, roomPath, type ClientEvents, type CreatedRoom, type RoomInfo, type ServerEvents } from '../shared/lobby.js';

const hostKey = (id: string) => `partyhub:room-host:${id}`;
const playerKey = 'partyhub:micro-racing:room-tokens';
const maxSavedTokens = 16;

function playerTokens(): Array<[string, string]> {
  try {
    const entries: unknown = JSON.parse(localStorage.getItem(playerKey) ?? '[]');
    return Array.isArray(entries) ? entries.filter((row): row is [string, string] => Array.isArray(row)
      && row.length === 2 && typeof row[0] === 'string' && typeof row[1] === 'string') : [];
  } catch { return []; }
}

export function readPlayerToken(id: string) {
  return playerTokens().find(([room]) => room === id)?.[1] ?? null;
}

export function savePlayerToken(id: string, token: string | null) {
  try {
    const entries = playerTokens().filter(([room]) => room !== id);
    if (token) entries.unshift([id, token]);
    localStorage.setItem(playerKey, JSON.stringify(entries.slice(0, maxSavedTokens)));
  } catch { /* Private browsing may disable storage. */ }
}

export function mountRoomDirectory(app: HTMLElement) {
  app.innerHTML = `
    <a class="back" href="/">← All games</a>
    <p class="eyebrow">Micro Racing</p>
    <h1>Race rooms</h1>
    <p class="lead">Host a new race on this screen, or join an existing room.</p>
    <button class="room-button" type="button" id="create-room">Host room</button>
    <p id="directory-message" class="status" role="status"></p>
    <section class="panel room-directory" aria-label="Hosted rooms">
      <h2>Hosted rooms</h2>
      <ul class="roster" id="room-list"></ul>
    </section>`;
  const create = document.querySelector<HTMLButtonElement>('#create-room')!;
  const message = document.querySelector('#directory-message')!;
  const list = document.querySelector('#room-list')!;
  if (new URLSearchParams(location.search).has('closed')) message.textContent = 'That room has ended.';
  let current = '';
  let loading = false;
  async function refresh() {
    if (loading || document.hidden) return;
    loading = true;
    try {
      const response = await fetch(ROOMS_API, { signal: AbortSignal.timeout(4000) });
      if (!response.ok) throw new Error();
      const rooms: RoomInfo[] = await response.json();
      try {
        const currentRooms = new Set(rooms.map(room => hostKey(room.id)));
        for (const key of Object.keys(sessionStorage)) {
          if (key.startsWith('partyhub:room-host:') && !currentRooms.has(key) && !create.disabled) sessionStorage.removeItem(key);
        }
      } catch { /* Storage is optional for viewers. */ }
      const next = JSON.stringify(rooms);
      if (current === next) return;
      current = next;
      list.replaceChildren(...rooms.map(room => {
        const row = document.createElement('li');
        row.className = 'room-row';
        const label = document.createElement('strong');
        label.textContent = `Room ${room.id.toUpperCase()} · ${room.players} connected`;
        const display = document.createElement('a');
        display.href = roomPath(room.id);
        display.textContent = 'Open display';
        const phone = document.createElement('a');
        phone.href = roomPath(room.id, true);
        phone.textContent = 'Join as player';
        row.append(label, display, phone);
        return row;
      }));
      if (!rooms.length) {
        const empty = document.createElement('li');
        empty.textContent = 'No rooms yet.';
        list.append(empty);
      }
    } catch {
      current = '';
      list.replaceChildren();
      const unavailable = document.createElement('li');
      unavailable.textContent = 'Could not load rooms. Retrying…';
      list.append(unavailable);
    } finally {
      loading = false;
    }
  }

  create.addEventListener('click', async () => {
    if (create.disabled) return;
    message.textContent = '';
    create.disabled = true;
    try {
      // Hosting requires tab storage so the private credential never goes in the URL.
      sessionStorage.setItem('partyhub:room-storage-check', '1');
      sessionStorage.removeItem('partyhub:room-storage-check');
      const response = await fetch(ROOMS_API, { method: 'POST', signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw new Error(await response.text());
      const room: CreatedRoom = await response.json();
      if (!ROOM_ID.test(room.id)) throw new Error('Invalid room response.');
      sessionStorage.setItem(hostKey(room.id), room.hostToken);
      location.assign(roomPath(room.id));
    } catch (error) {
      message.textContent = error instanceof Error ? error.message : 'Could not host a room.';
      create.disabled = false;
    }
  });

  let timer: number | undefined;
  function refreshDirectory() {
    void refresh();
    timer ??= window.setInterval(() => void refresh(), 2500);
  }
  refreshDirectory();
  window.addEventListener('pagehide', () => {
    window.clearInterval(timer);
    timer = undefined;
  });
  window.addEventListener('pageshow', refreshDirectory);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
}

export function connectRoom(id: string, phone = false): Socket<ServerEvents, ClientEvents> {
  let hostToken: string | null = null;
  try { if (!phone) hostToken = sessionStorage.getItem(hostKey(id)); } catch { /* View-only. */ }
  const socket: Socket<ServerEvents, ClientEvents> = io({ auth: { roomId: id, hostToken } });
  let leaving = false;
  function onClosed() {
    if (leaving) return;
    leaving = true;
    try { sessionStorage.removeItem(hostKey(id)); } catch { /* Storage is optional for viewers. */ }
    savePlayerToken(id, null);
    location.replace(`${RACING_PATH}?closed`);
  }
  socket.on('room:closed', onClosed);
  socket.on('connect_error', error => { if (error.message === 'ROOM_CLOSED') onClosed(); });
  socket.on('disconnect', reason => { if (reason === 'io server disconnect') onClosed(); });
  window.addEventListener('pagehide', () => socket.disconnect());
  window.addEventListener('pageshow', event => { if (event.persisted && !leaving) socket.connect(); });
  return socket;
}
