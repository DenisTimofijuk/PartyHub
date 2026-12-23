// The TV unlocks Web Audio on its initial local gesture; the listener controls each sequence remotely.
// Reuse the supplied recordings without editing the files; a short excerpt keeps rounds moving.
export function createSoundPlayback(sharedContext?: AudioContext) {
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
      // Skip only leading silence, up to 3 seconds, without changing original files.
      const channel = buffer.getChannelData(0);
      let offset = 0;
      const limit = Math.min(channel.length, 3 * buffer.sampleRate);
      for (let i = 0; i < limit; i += 32) {
        if (Math.abs(channel[i]) >= 0.015) { offset = Math.max(0, i / buffer.sampleRate - .12); break; }
      }
      const duration = Math.min(6, buffer.duration - offset);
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
