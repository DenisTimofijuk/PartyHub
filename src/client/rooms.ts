import QRCode from 'qrcode';
import { mountRoomEntry } from './room-entry.js';
import { isPhoneOrigin } from '../shared/join-origin.js';
import { io, type Socket } from 'socket.io-client';
import { ROOM_GAMES, ROOM_ID, roomPath, type RoomGame, type ClientEvents, type CreatedRoom, type RoomInfo, type ServerEvents } from '../shared/lobby.js';

const hostKey = (game: RoomGame, id: string) => `${ROOM_GAMES[game].hostPrefix}${id}`;
const playerKey = (game: RoomGame) => `partyhub:${game}:room-tokens`;
const maxSavedTokens = 16;

function playerTokens(game: RoomGame): Array<[string, string]> {
  try {
    const entries: unknown = JSON.parse(localStorage.getItem(playerKey(game)) ?? '[]');
    return Array.isArray(entries) ? entries.filter((row): row is [string, string] => Array.isArray(row)
      && row.length === 2 && typeof row[0] === 'string' && typeof row[1] === 'string') : [];
  } catch { return []; }
}

export function readPlayerToken(game: RoomGame, id: string) {
  return playerTokens(game).find(([room]) => room === id)?.[1] ?? null;
}

export function savePlayerToken(game: RoomGame, id: string, token: string | null) {
  try {
    const entries = playerTokens(game).filter(([room]) => room !== id);
    if (token) entries.unshift([id, token]);
    localStorage.setItem(playerKey(game), JSON.stringify(entries.slice(0, maxSavedTokens)));
  } catch { /* Private browsing may disable storage. */ }
}

export interface DirectoryView {
  title: string;
  lead: string;
  actions?: { markup: string; mount: (app: HTMLElement) => void };
}

export function mountRoomDirectory(app: HTMLElement, game: RoomGame, { title, lead, actions }: DirectoryView) {
  const { name, api, hostPrefix } = ROOM_GAMES[game];
  const back = '<a class="back" href="/">← Visi žaidimai / All games</a>';
  document.title = `${title} · PartyHub`;
  app.innerHTML = `
    <nav class="room-nav">${back}${actions?.markup ?? ''}</nav>
    <p class="eyebrow">${name}</p>
    <h1>${title}</h1>
    <p class="lead">${lead}</p>
    <button class="room-button entry-primary" type="button" id="create-room">Kurti kambarį / Host room</button>
    <p id="directory-message" class="status" role="status"></p>
    <section class="panel room-directory" aria-label="Hosted rooms">
      <h2>Kambariai / Rooms</h2>
      <ul class="roster" id="room-list"><li>Kraunama… / Loading…</li></ul>
    </section>`;
  actions?.mount(app);
  mountRoomEntry(app, game, 'Loading rooms…');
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
      const response = await fetch(api, { signal: AbortSignal.timeout(4000) });
      if (!response.ok) throw new Error();
      const rooms: RoomInfo[] = await response.json();
      try {
        const currentRooms = new Set(rooms.map(room => hostKey(game, room.id)));
        for (const key of Object.keys(sessionStorage)) {
          if (key.startsWith(hostPrefix) && !currentRooms.has(key) && !create.disabled) sessionStorage.removeItem(key);
        }
      } catch { /* Storage is optional for viewers. */ }
      const next = JSON.stringify(rooms);
      if (current === next) return;
      current = next;
      list.replaceChildren(...rooms.map(room => {
        const row = document.createElement('li');
        row.className = 'room-row';
        const label = document.createElement('strong');
        label.textContent = `Kambarys ${room.id.toUpperCase()} · ${room.players} žaid.`;
        const display = document.createElement('a');
        display.href = roomPath(game, room.id);
        display.textContent = 'Ekranas / Display';
        display.className = 'entry-secondary';
        const phone = document.createElement('a');
        phone.href = roomPath(game, room.id, true);
        phone.textContent = 'Prisijungti / Join';
        phone.className = 'entry-secondary';
        const links = document.createElement('div');
        links.className = 'entry-room-actions';
        links.append(display, phone);
        row.append(label, links);
        return row;
      }));
      if (!rooms.length) {
        const empty = document.createElement('li');
        empty.textContent = 'Kambarių nėra / No rooms yet';
        list.append(empty);
      }
    } catch {
      current = '';
      list.replaceChildren();
      const unavailable = document.createElement('li');
      unavailable.textContent = 'Could not load rooms. Retrying…';
      unavailable.className = 'entry-error';
      list.append(unavailable);
    } finally {
      loading = false;
    }
  }

  create.addEventListener('click', async () => {
    if (create.disabled) return;
    message.textContent = '';
    message.classList.remove('entry-error');
    create.disabled = true;
    try {
      // Hosting requires tab storage so the private credential never goes in the URL.
      sessionStorage.setItem('partyhub:room-storage-check', '1');
      sessionStorage.removeItem('partyhub:room-storage-check');
      const response = await fetch(api, { method: 'POST', signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw new Error(await response.text());
      const room: CreatedRoom = await response.json();
      if (!ROOM_ID.test(room.id)) throw new Error('Invalid room response.');
      sessionStorage.setItem(hostKey(game, room.id), room.hostToken);
      location.assign(roomPath(game, room.id));
    } catch (error) {
      message.classList.add('entry-error');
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

export function connectRoom(game: RoomGame, id: string, phone = false): Socket<ServerEvents, ClientEvents> {
  let hostToken: string | null = null;
  try { if (!phone) hostToken = sessionStorage.getItem(hostKey(game, id)); } catch { /* View-only. */ }
  const socket: Socket<ServerEvents, ClientEvents> = io({ auth: { game, roomId: id, hostToken } });
  let leaving = false;
  function onClosed() {
    if (leaving) return;
    leaving = true;
    try { sessionStorage.removeItem(hostKey(game, id)); } catch { /* Storage is optional for viewers. */ }
    savePlayerToken(game, id, null);
    location.replace(`${ROOM_GAMES[game].path}?closed`);
  }
  socket.on('room:closed', onClosed);
  socket.on('connect_error', error => { if (error.message === 'ROOM_CLOSED') onClosed(); });
  socket.on('disconnect', reason => { if (reason === 'io server disconnect') onClosed(); });
  window.addEventListener('pagehide', () => socket.disconnect());
  window.addEventListener('pageshow', event => { if (event.persisted && !leaving) socket.connect(); });
  return socket;
}

export function mountEndRoom(app: HTMLElement, socket: ReturnType<typeof connectRoom>) {
  const endButtons = [...app.querySelectorAll<HTMLButtonElement>('[data-end-room]')];
  let isHost = false;
  let ending = false;
  function updateEndButtons() {
    endButtons.forEach(button => { button.hidden = !isHost; button.disabled = !socket.connected || ending; });
  }
  socket.on('room:role', host => { isHost = host; updateEndButtons(); });
  socket.on('disconnect', updateEndButtons);
  endButtons.forEach(button => button.addEventListener('click', async () => {
    if (ending || !socket.connected || !isHost || !window.confirm('Uždaryti kambarį ir atjungti visus? / End room and disconnect everyone?')) return;
    ending = true;
    updateEndButtons();
    try {
      const result = await socket.timeout(4000).emitWithAck('room:end');
      if (!result.ok) window.alert(result.message);
    } catch {
      if (socket.connected) window.alert('Could not end the room. Try again.');
    } finally {
      ending = false;
      updateEndButtons();
    }
  }));
}

export async function showJoinLink(game: RoomGame, id: string) {
  const hint = document.querySelector<HTMLElement>('#qr-status')!;
  const qr = document.querySelector<HTMLImageElement>('#qr')!;
  const link = document.querySelector<HTMLAnchorElement>('#join-link')!;
  try {
    const response = await fetch('/config.json');
    if (!response.ok) throw new Error('Configuration not available');
    const config: { joinOrigin: string | null } = await response.json();
    const origin = config.joinOrigin ?? window.location.origin;
    if (!isPhoneOrigin(origin)) {
      hint.textContent = 'Open this lobby using the server’s LAN address, or configure PARTYHUB_JOIN_ORIGIN.';
      return;
    }
    const join = new URL(roomPath(game, id, true), origin).href;
    link.href = join;
    link.textContent = join;
    link.hidden = false;
    qr.src = await QRCode.toDataURL(join, { width: 320, margin: 4 });
    qr.hidden = false;
    hint.hidden = true;
  } catch {
    hint.textContent = link.hidden ? 'Could not load the join link. Refresh to try again.'
      : 'Could not generate the QR code. Open the link below.';
  }
}
