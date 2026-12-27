import assert from 'node:assert/strict';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { io as connect } from 'socket.io-client';
import { createApp } from '../../dist/server/server/app.js';

// Test rooms default to an empty deck regardless of an operator's local installation.
const emptyDeck = fileURLToPath(new URL('../fixtures/empty-deck', import.meta.url));
export async function fixture(t, origin, idleMs, rulebook, picturesDirectory = emptyDeck, sketchDurations, lanternOptions, soundOptions, timelineOptions) {
  const { server, io } = createApp(origin, idleMs, rulebook, picturesDirectory, sketchDurations, lanternOptions, soundOptions, timelineOptions);
  const clients = [];
  t.after(async () => {
    clients.forEach(socket => socket.disconnect());
    await io.close();
  });
  const ready = once(server, 'listening');
  server.listen(0, '127.0.0.1');
  await ready;
  const url = `http://127.0.0.1:${server.address().port}`;
  async function createRoom(api = '/api/racing-rooms') {
    const response = await fetch(url + api, { method: 'POST' });
    assert.equal(response.status, 201);
    return response.json();
  }
  const room = await createRoom();
  function open({ roomId = room.id, hostToken, host = false, ...options } = {}) {
    const socket = connect(url, { forceNew: true, reconnection: false, timeout: 1500,
      auth: { roomId, hostToken: host ? room.hostToken : hostToken }, ...options });
    clients.push(socket);
    return socket;
  }
  async function client(options) {
    const socket = open(options);
    await signal(socket, 'connect');
    return socket;
  }
  return { url, io, client, open, room, createRoom };
}

export function signal(socket, event) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, receive);
      reject(new Error(`Timed out waiting for ${event}`));
    }, 2000);
    function receive(value) {
      clearTimeout(timer);
      resolve(value);
    }
    socket.once(event, receive);
  });
}

export async function watch(socket) {
  const next = signal(socket, 'lobby:state');
  socket.emit('lobby:watch');
  return next;
}

export function until(socket, event, predicate, timeout = 2500) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, receive);
      reject(new Error(`Timed out waiting for ${event}`));
    }, timeout);
    function receive(value) {
      if (!predicate(value)) return;
      clearTimeout(timer);
      socket.off(event, receive);
      resolve(value);
    }
    socket.on(event, receive);
  });
}
