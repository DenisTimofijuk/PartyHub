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
      return { duration, length: duration * 100, numberOfChannels: 1, sampleRate: 100, getChannelData: () => new Float32Array(duration * 100).fill(.5) };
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
  const playback = createSoundPlayback(12);
  t.after(() => playback.stop());
  await playback.play(['/one.mp3', '/two.mp3'], index => progress.push(index));
  assert.deepEqual(urls, ['/one.mp3', '/two.mp3']);
  assert.deepEqual(progress, [1, 2]);
  assert.deepEqual(starts.map(s => s.duration), [12, 2]);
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
    const playback = createSoundPlayback(12, shared);
    await playback.play(['/one.mp3'], () => {});
    playback.stop();
    assert.equal(closed, false);
  }
  assert.equal(started, 3);
});

test('long quiet intros are skipped even on the right channel; short and silent recordings stay safe', async t => {
  const starts = [];
  const sampleRate = 1000;
  function buffer(duration, signalStart, amplitude) {
    const length = duration * sampleRate;
    const left = new Float32Array(length), right = new Float32Array(length);
    right.fill(amplitude, signalStart * sampleRate);
    return {duration,length,numberOfChannels:2,sampleRate,getChannelData:i => i ? right : left};
  }
  const buffers = [
    buffer(30,14,.005), // quiet useful sound after a long, silent intro
    buffer(9,4,.5),    // short recording must play in full
    buffer(16,16,0),   // complete silence cannot produce an invalid offset
    buffer(20,18,.5),  // useful sound near the end: do not exceed the buffer
  ];
  const context = {
    destination:{},
    async resume(){},
    async decodeAudioData(){return buffers.shift();},
    createBufferSource(){
      return {connect(){},disconnect(){},start(at,offset,duration){starts.push({offset,duration});queueMicrotask(()=>this.onended());},stop(){}};
    },
  };
  t.mock.method(globalThis,'fetch',async()=>new Response(new Uint8Array([0])));
  const playback=createSoundPlayback(12, context);
  t.after(()=>playback.stop());
  await playback.play(['a.mp3','b.mp3','c.mp3','d.mp3'],()=>{});
  assert.ok(Math.abs(starts[0].offset-13.8)<.001);
  assert.equal(starts[0].duration,12);
  assert.deepEqual(starts[1],{offset:0,duration:9});
  assert.deepEqual(starts[2],{offset:0,duration:12});
  assert.ok(Math.abs(starts[3].offset-17.8)<.001);
  assert.ok(Math.abs(starts[3].duration-2.2)<.001);
});
