import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { attachLobby, type SocketData } from './lobby.js';
import { JOIN_PATH, RACING_PATH, type ClientEvents, type ServerEvents } from '../shared/lobby.js';
import { isPhoneOrigin } from '../shared/join-origin.js';

const clientDir = new URL('../../client/', import.meta.url);

export function createApp(joinOrigin = process.env.PARTYHUB_JOIN_ORIGIN, hostKey = process.env.PARTYHUB_HOST_KEY) {
  if (joinOrigin && !isPhoneOrigin(joinOrigin)) {
    throw new Error('PARTYHUB_JOIN_ORIGIN must be an HTTP(S) origin reachable by phones (no path or localhost).');
  }
  const override = joinOrigin ? new URL(joinOrigin).origin : null;
  const server = createServer(async (req, res) => {
    const path = req.url?.split('?')[0];
    const send = (status: number, type: string, body: string | Buffer) => {
      res.writeHead(status, {
        'Content-Type': type,
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'text/plain', 'Method not allowed');
    if (path === '/config.json') {
      res.setHeader('Cache-Control', 'no-store');
      return send(200, 'application/json', JSON.stringify({ joinOrigin: override }));
    }
    const page = path === '/' || path === RACING_PATH || path === JOIN_PATH;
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
    allowRequest: (req, done) => {
      const origin = req.headers.origin;
      const host = req.headers.host;
      done(null, origin === undefined || origin === override ||
        origin === `http://${host}` || origin === `https://${host}`);
    },
  });
  attachLobby(io, hostKey);
  return { server, io };
}
