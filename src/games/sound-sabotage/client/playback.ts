// For longer recordings, find the first audible 50 ms window across all
// channels. Scale the silence threshold to the recording's own level so
// even quiet clips and intros longer than three seconds are supported.
function audibleStart(buffer: AudioBuffer, excerptSeconds: number) {
  if (buffer.duration <= excerptSeconds) return 0;
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  const size = Math.max(1, Math.floor(buffer.sampleRate * .05));
  const step = Math.max(1, Math.floor(buffer.sampleRate / 6000));
  const levels: number[] = [];
  for (let start = 0; start < buffer.length; start += size) {
    let level = 0;
    const end = Math.min(buffer.length, start + size);
    for (const channel of channels) {
      let sum = 0, count = 0;
      for (let i = start; i < end; i += step) { sum += channel[i] ** 2; count++; }
      level = Math.max(level, Math.sqrt(sum / Math.max(1, count)));
    }
    levels.push(level);
  }
  const peak = levels.reduce((max, value) => Math.max(max, value), 0);
  const threshold = Math.max(.00025, Math.min(.012, peak * .04));
  const first = levels.findIndex(level => level >= threshold);
  return first < 0 ? 0 : Math.max(0, first * size / buffer.sampleRate - .2);
}

// The TV unlocks Web Audio on its initial local gesture; the listener controls each sequence remotely.
// Reuse the supplied recordings without editing the files; a short excerpt keeps rounds moving.
export function createSoundPlayback(excerptSeconds: number, sharedContext?: AudioContext) {
  const context = sharedContext ?? new AudioContext();
  const controller = new AbortController();
  const signal = controller.signal;
  let unlockTimer: ReturnType<typeof setTimeout> | undefined;
  const ready = Promise.race([
    context.resume(),
    new Promise<never>((_, reject) => {
      unlockTimer = setTimeout(() => reject(new Error('Audio could not be unlocked.')), 5000);
    }),
  ]).finally(() => clearTimeout(unlockTimer));
  let stopped = false;
  function stop() {
    if (stopped) return;
    stopped = true;
    controller.abort();
    if (!sharedContext) void context.close().catch(() => {});
  }
  async function play(clips: string[], progress: (index: number) => void) {
    await ready;
    const buffers = await Promise.all(clips.map(async url => {
      const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]) });
      if (!response.ok) throw new Error('Audio file missing.');
      return context.decodeAudioData(await response.arrayBuffer());
    }));
    if (stopped) throw new Error('Playback cancelled.');
    for (const [index, buffer] of buffers.entries()) {
      if (stopped) throw new Error('Playback cancelled.');
      progress(index + 1);
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      // Short clips play in full; longer ones get an audible 12-second excerpt.
      const offset = audibleStart(buffer, excerptSeconds);
      const duration = Math.min(excerptSeconds, buffer.duration - offset);
      await new Promise<void>((resolve, reject) => {
        const cancel = () => { try { source.stop(); } catch { /* Already ended. */ } reject(new Error('Playback cancelled.')); };
        signal.addEventListener('abort', cancel, { once: true });
        source.onended = () => { signal.removeEventListener('abort', cancel); source.disconnect(); resolve(); };
        source.start(0, offset, duration);
      });
      if (index < buffers.length - 1) await new Promise(resolve => setTimeout(resolve, 220));
    }
  }
  return { ready, play, stop };
}
