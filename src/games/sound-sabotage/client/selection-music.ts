// The same unlocked TV AudioContext is used for music and clue playback.
// The quiet loop is independent of the selected soundboard and gameplay.
export const SELECTION_MUSIC_URL = '/sound-sabotage/music/thinking-and-tinkering.mp3';
const volume = .18;
const fadeSeconds = .12;

export function createSelectionMusic(context: AudioContext) {
  const controller = new AbortController();
  let active = false, disposed = false, generation = 0;
  let loaded: Promise<AudioBuffer> | undefined;
  let playing: { source: AudioBufferSourceNode; gain: GainNode } | undefined;

  function disconnect(track: NonNullable<typeof playing>) {
    track.source.disconnect();
    track.gain.disconnect();
    if (playing === track) playing = undefined;
  }

  function silence(immediate: boolean) {
    const track = playing;
    if (!track) return;
    if (immediate) {
      // Disconnect first so no fade can overlap the listener's sound cues.
      disconnect(track);
      try { track.source.stop(); } catch { /* Already stopped. */ }
    } else {
      const now = context.currentTime;
      track.gain.gain.cancelScheduledValues(now);
      track.gain.gain.setValueAtTime(track.gain.gain.value, now);
      track.gain.gain.linearRampToValueAtTime(0, now + fadeSeconds);
      track.source.stop(now + fadeSeconds);
    }
  }

  function setActive(wanted: boolean) {
    if (disposed || wanted === active) return;
    active = wanted;
    const token = ++generation;
    if (!wanted) { silence(false); return; }
    silence(true);

    loaded ??= fetch(SELECTION_MUSIC_URL, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]) })
      .then(async response => {
        if (!response.ok) throw new Error('Background music unavailable.');
        return context.decodeAudioData(await response.arrayBuffer());
      })
      .catch(error => { loaded = undefined; throw error; });

    void loaded.then(buffer => {
      // The round, mute state, or display ownership may have changed during decode.
      if (disposed || !active || generation !== token || context.state !== 'running') return;
      const source = context.createBufferSource();
      const gain = context.createGain();
      const track = { source, gain };
      source.buffer = buffer;
      source.loop = true;
      gain.gain.setValueAtTime(0, context.currentTime);
      gain.gain.linearRampToValueAtTime(volume, context.currentTime + fadeSeconds);
      source.connect(gain); gain.connect(context.destination);
      source.onended = () => disconnect(track);
      playing = track;
      source.start();
    }).catch(() => {
      // Optional music must never interfere with a round or the clue playback.
      if (generation === token) silence(true);
    });
  }

  function stop() { active = false; generation++; silence(true); }
  function dispose() { disposed = true; stop(); controller.abort(); loaded = undefined; }
  return { setActive, stop, dispose };
}
