import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import type { SocketData } from './lobby.js';
import { createRooms } from './rooms.js';
import { createMusicDiscovery } from './music-timeline.js';
import { musicDeck } from './music-decks.js';
import { MUSIC_API, MUSIC_DECKS_API, MUSIC_PATH } from '../shared/music-timeline.js';
import { JOIN_PATH, RACING_PATH, ROOMS_API, readRoomPath, type ClientEvents, type ServerEvents } from '../shared/lobby.js';
import { isPhoneOrigin } from '../shared/join-origin.js';

const clientDir = new URL('../../client/', import.meta.url);

export function createApp(joinOrigin = process.env.PARTYHUB_JOIN_ORIGIN, hostAbsentMs?: number,
  discoverMusic = createMusicDiscovery()) {
  if (joinOrigin && !isPhoneOrigin(joinOrigin)) {
    throw new Error('PARTYHUB_JOIN_ORIGIN must be an HTTP(S) origin reachable by phones (no path or localhost).');
  }
  const override = joinOrigin ? new URL(joinOrigin).origin : null;
  const allowedOrigin = (origin: string | undefined, host: string | undefined) => origin === undefined
    || origin === override || origin === `http://${host}` || origin === `https://${host}`;
  const server = createServer(async (req, res) => {
    const path = req.url?.split('?')[0];
    const send = (status: number, type: string, body: string | Buffer) => {
      res.writeHead(status, {
        'Content-Type': type,
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    if (path === MUSIC_API || path === MUSIC_DECKS_API) {
      res.setHeader('Cache-Control', 'no-store');
      const json = (status: number, body: object) => send(status, 'application/json', JSON.stringify(body));
      if (req.method !== 'GET') return json(405, { error: 'Method not allowed.' });
      if (req.headers['sec-fetch-site'] === 'cross-site' || !allowedOrigin(req.headers.origin, req.headers.host)) {
        return json(403, { error: 'Music discovery is only available from PartyHub.' });
      }
      const params = new URLSearchParams(req.url?.split('?', 2)[1]);
      if (path === MUSIC_DECKS_API || params.has('deck')) {
        let deck;
        try {
          deck = musicDeck(params.get('deck'), params.get('tier'));
        } catch {
          return json(503, { error: 'Music deck data could not be loaded. Check the PartyHub installation.' });
        }
        if (!deck) return json(400, { error: 'Choose a supported music deck and tier.' });
        if (path === MUSIC_DECKS_API) return json(200, { count: deck.length });
        const rawIndex = params.get('entry');
        const track = rawIndex && /^\d{1,3}$/.test(rawIndex) ? deck[Number(rawIndex)] : undefined;
        if (!track) return json(400, { error: 'Invalid track selection.' });
        const result = await discoverMusic(null, null, track);
        return json(result.status, { ...result.body, track });
      }
      const result = await discoverMusic(params.get('theme'), params.get('pageToken'));
      return json(result.status, result.body);
    }
    if (path === ROOMS_API) {
      res.setHeader('Cache-Control', 'no-store');
      if (req.method === 'GET') return send(200, 'application/json', JSON.stringify(rooms.list()));
      if (req.method === 'POST') {
        if (!allowedOrigin(req.headers.origin, req.headers.host)) return send(403, 'text/plain', 'Forbidden');
        const room = rooms.create();
        return room ? send(201, 'application/json', JSON.stringify(room))
          : send(503, 'text/plain', 'Too many active rooms. End one before creating another.');
      }
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'text/plain', 'Method not allowed');
    if (path === '/config.json') {
      res.setHeader('Cache-Control', 'no-store');
      return send(200, 'application/json', JSON.stringify({ joinOrigin: override }));
    }
    const page = path === '/' || path === MUSIC_PATH || path === RACING_PATH || path === JOIN_PATH || Boolean(path && readRoomPath(path));
    const asset = path?.match(/^\/assets\/[\w-]+\.(js|css)$/);
    if (!page && !asset) return send(404, 'text/plain', 'Not found');
    try {
      const body = await readFile(new URL(page ? 'index.html' : path!.slice(1), clientDir));
      send(200, page ? 'text/html; charset=utf-8' : asset![1] === 'js' ? 'text/javascript' : 'text/css', body);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return send(404, 'text/plain', 'Not found');
      send(500, 'text/plain', 'Could not serve the application');
    }
  });
  const io = new Server<ClientEvents, ServerEvents, never, SocketData>(server, {
    serveClient: false,
    maxHttpBufferSize: 1024,
    // Honor the browser's same-origin boundary, including WebSocket upgrades.
    allowRequest: (req, done) => done(null, allowedOrigin(req.headers.origin, req.headers.host)),
  });
  const rooms = createRooms(io, hostAbsentMs);
  return { server, io };
}
