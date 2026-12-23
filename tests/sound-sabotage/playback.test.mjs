import assert from 'node:assert/strict';
import test from 'node:test';
import { createSoundPlayback } from '../../src/games/sound-sabotage/client/playback.ts';

test('TV playback sequences selected files, caps excerpts and releases its audio context', async t => {
  const starts = [], progress = [], urls = [];
  let closed = false, decoded = 0;
  const previous = globalThis.AudioContext;
  globalThis.AudioContext = class {
    destination = {};
    async resume() {}
    async close() { closed = true; }
    async decodeAudioData() {
      const duration = ++decoded === 1 ? 20 : 2;
      return { duration, sampleRate: 100, getChannelData: () => new Float32Array(duration * 100).fill(.5) };
    }
    createBufferSource() {
      return {
        connect() {}, disconnect() {},
        start(at, offset, duration) { starts.push({ at, offset, duration }); queueMicrotask(() => this.onended()); },
        stop() {},
      };
    }
  };
  t.after(() => { if (previous) globalThis.AudioContext = previous; else delete globalThis.AudioContext; });
  t.mock.method(globalThis, 'fetch', async url => {
    urls.push(url);
    return new Response(new Uint8Array([0, 1]));
  });
  const playback = createSoundPlayback();
  t.after(() => playback.stop());
  await playback.play(['/one.mp3', '/two.mp3'], index => progress.push(index));
  assert.deepEqual(urls, ['/one.mp3', '/two.mp3']);
  assert.deepEqual(progress, [1, 2]);
  assert.deepEqual(starts.map(s => s.duration), [6, 2]);
  playback.stop();
  assert.equal(closed, true);
});

test('sequential remote playback sessions reuse the unlocked TV audio context', async t => {
  let closed = false, started = 0;
  const shared = {
    destination: {},
    async resume() {},
    async close() { closed = true; },
    async decodeAudioData() { return { duration: 1, sampleRate: 100, getChannelData: () => new Float32Array(100).fill(.5) }; },
    createBufferSource() { return { connect() {}, disconnect() {}, start() { started++; queueMicrotask(() => this.onended()); }, stop() {} }; },
  };
  t.mock.method(globalThis, 'fetch', async () => new Response(new Uint8Array([0])));
  for (let i = 0; i < 3; i++) {
    const playback = createSoundPlayback(shared);
    await playback.play(['/one.mp3'], () => {});
    playback.stop();
    assert.equal(closed, false);
  }
  assert.equal(started, 3);
});
