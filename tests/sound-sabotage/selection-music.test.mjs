import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate as flush } from 'node:timers/promises';
import { createSelectionMusic, SELECTION_MUSIC_URL } from '../../src/games/sound-sabotage/client/selection-music.ts';

function audio() {
  const sources = [], ramps = [];
  const buffer = { duration: 64 };
  const shared = {
    state: 'running', currentTime: 10, destination: {},
    async decodeAudioData() { return buffer; },
    createBufferSource() {
      const source = {
        stops: [], starts: 0, disconnected: false,
        connect() {}, disconnect() { this.disconnected = true; },
        start() { this.starts++; }, stop(when = 0) { this.stops.push(when); },
      };
      sources.push(source);
      return source;
    },
    createGain() {
      return {
        connect() {}, disconnect() {},
        gain: {
          value: 0, cancelScheduledValues() {},
          setValueAtTime(value) { this.value = value; },
          linearRampToValueAtTime(value, when) { ramps.push({ value, when }); this.value = value; },
        },
      };
    },
  };
  return { shared, buffer, sources, ramps };
}

test('music loops quietly once per selection, fades out, and hard-stops before clue playback', async t => {
  const { shared, sources, ramps, buffer } = audio();
  const urls = [];
  t.mock.method(globalThis, 'fetch', async url => { urls.push(url); return new Response(new Uint8Array([0])); });
  const music = createSelectionMusic(shared);
  t.after(() => music.dispose());
  music.setActive(false);
  assert.deepEqual(urls, []);
  music.setActive(true); music.setActive(true);
  await flush();
  assert.deepEqual(urls, [SELECTION_MUSIC_URL]);
  assert.equal(sources.length, 1);
  assert.equal(sources[0].buffer, buffer);
  assert.equal(sources[0].loop, true);
  assert.equal(sources[0].starts, 1);
  assert.deepEqual(ramps, [{ value: .18, when: 10.12 }]);
  music.setActive(false);
  assert.deepEqual(ramps.at(-1), { value: 0, when: 10.12 });
  assert.deepEqual(sources[0].stops, [10.12]);
  // Playback may be requested immediately after the phase change.
  music.stop();
  assert.equal(sources[0].disconnected, true);
  assert.equal(sources[0].stops.at(-1), 0);
  music.setActive(true); await flush();
  assert.equal(sources.length, 2);
  assert.equal(urls.length, 1, 'cached track is reused next round');
  music.dispose();
  assert.equal(sources[1].disconnected, true);
  music.setActive(true); await flush();
  assert.equal(sources.length, 2);
});

test('delayed decode cannot start music after mute, phase change or disposal', async t => {
  const { shared, sources, buffer } = audio();
  let resolve;
  shared.decodeAudioData = () => new Promise(r => { resolve = r; });
  t.mock.method(globalThis, 'fetch', async () => new Response(new Uint8Array([0])));
  const music = createSelectionMusic(shared);
  t.after(() => music.dispose());
  music.setActive(true); await flush();
  music.setActive(false);
  resolve(buffer); await flush();
  assert.equal(sources.length, 0);
  music.setActive(true); await flush();
  assert.equal(sources.length, 1);
  music.stop();
  assert.equal(sources[0].disconnected, true);
  const second = createSelectionMusic(shared);
  second.setActive(true); await flush(); second.dispose();
  resolve(buffer); await flush();
  assert.equal(sources.length, 1);
});

test('missing background music is nonfatal and can retry next selection', async t => {
  const { shared, sources } = audio();
  let tries = 0;
  t.mock.method(globalThis, 'fetch', async () => ++tries === 1 ? new Response(null, {status:404}) : new Response(new Uint8Array([0])));
  const music = createSelectionMusic(shared);
  t.after(() => music.dispose());
  music.setActive(true); await flush();
  assert.equal(sources.length, 0);
  music.setActive(true); await flush();
  assert.equal(tries, 1);
  music.setActive(false); music.setActive(true); await flush();
  assert.equal(sources.length, 1);
});
