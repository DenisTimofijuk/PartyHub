import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { loadPicturesDeck } from '../games/codenames-pictures/server/pictures-deck.js';
import { Server } from 'socket.io';
import type { SocketData } from './lobby.js';
import { createRooms } from './rooms.js';
import { ROOM_GAMES, roomGames, readDirectoryPath, readRoomPath, type ClientEvents, type ServerEvents } from '../shared/lobby.js';
import { isPhoneOrigin } from '../shared/join-origin.js';

const clientDir = new URL('../../client/', import.meta.url);
const localPictures = fileURLToPath(new URL('../../../local-assets/codenames-pictures/cards/', import.meta.url));
const localRulebook = new URL('../../../local-rules/codenames-pictures-rules-en.pdf', import.meta.url);
// The legacy publisher URL redirects to the word game; use the original Red/Blue edition mirror in #36.
const originalRulebook = 'https://boardgamechamps.com/wp-content/uploads/2025/02/codenames-pictures-rules-en.pdf';

export function createApp(
  joinOrigin = process.env.PARTYHUB_JOIN_ORIGIN,
  hostAbsentMs?: number,
  rulebookFile = localRulebook,
  picturesDirectory = process.env.PARTYHUB_PICTURES_DIR || localPictures,
) {
  const pictures = loadPicturesDeck(picturesDirectory);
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
    const game = roomGames.find(candidate => path === ROOM_GAMES[candidate].api);
    if (game) {
      res.setHeader('Cache-Control', 'no-store');
      if (req.method === 'GET') return send(200, 'application/json', JSON.stringify(rooms.list(game)));
      if (req.method === 'POST') {
        if (!allowedOrigin(req.headers.origin, req.headers.host)) return send(403, 'text/plain', 'Forbidden');
        const room = rooms.create(game);
        return room ? send(201, 'application/json', JSON.stringify(room))
          : send(503, 'text/plain', 'Too many active rooms. End one before creating another.');
      }
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'text/plain', 'Method not allowed');
    const picture = path?.match(/^\/codenames-pictures\/art\/(p-[a-f0-9]{64})$/);
    if (picture) {
      const asset = pictures.get(picture[1]);
      if (!asset) return send(404, 'text/plain', 'Picture not found');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('Content-Length', asset.bytes.length);
      return send(200, asset.type, asset.bytes);
    }
    if (path === '/codenames-pictures/rulebook.pdf') {
      res.setHeader('Cache-Control', 'no-store');
      // Serve only the fixed operator-supplied file, never a path from the request.
      const pdf = await readFile(rulebookFile).catch(() => undefined);
      if (pdf?.subarray(0, 5).toString() === '%PDF-') {
        res.setHeader('Content-Length', pdf.length);
        res.setHeader('Content-Disposition', 'inline; filename="codenames-pictures-rules-en.pdf"');
        return send(200, 'application/pdf', pdf);
      }
      res.setHeader('Location', originalRulebook);
      return send(302, 'text/plain', 'Opening the original rulebook.');
    }
    if (path === '/config.json') {
      res.setHeader('Cache-Control', 'no-store');
      return send(200, 'application/json', JSON.stringify({ joinOrigin: override }));
    }
    const page = path === '/' || Boolean(readDirectoryPath(path) || (path && readRoomPath(path)));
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
  const rooms = createRooms(io, pictures, hostAbsentMs);
  return { server, io };
}
