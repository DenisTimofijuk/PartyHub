// One host-only audio element, one optional Web Audio graph, and a live mirrored waveform.
const FADE_MS = 850;
export function createTimelineAudio(unlock: HTMLButtonElement, message: HTMLElement) {
  const audio = new Audio();
  audio.preload = 'none';
  const visualizer = document.createElement('div');
  visualizer.className = 'timeline-audio-visual';
  visualizer.hidden = true;
  visualizer.innerHTML = '<span class="timeline-audio-label"></span><canvas width="420" height="76" aria-hidden="true"></canvas>';
  const label = visualizer.querySelector('span')!;
  const canvas = visualizer.querySelector('canvas')!;
  const drawing = canvas.getContext('2d');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let key = '', context: AudioContext | undefined, analyser: AnalyserNode | undefined, gain: GainNode | undefined;
  let samples: Uint8Array<ArrayBuffer> | undefined;
  let frame = 0, fadeTimer = 0, fadeInterval = 0, fading = false, disposed = false;
  let attemptedGraph = false, held = false;

  function paint(live: boolean) {
    if (!drawing) return;
    const {width, height} = canvas;
    drawing.clearRect(0, 0, width, height);
    if (live && analyser && samples) analyser.getByteTimeDomainData(samples);
    const count = 84, step = width / count, mid = height * .57;
    for (let i = 0; i < count; i++) {
      let peak = 0;
      if (live && samples) {
        const start = Math.floor(i * samples.length / count), end = Math.floor((i + 1) * samples.length / count);
        for (let j = start; j < end; j++) peak = Math.max(peak, Math.abs(samples[j] - 128) / 128);
      }
      const bar = 2 + Math.min(1, Math.sqrt(peak) * 1.35) * (mid - 4);
      drawing.fillStyle = '#ffdb80'; drawing.fillRect(i * step, mid - bar, step - 1.6, bar);
      drawing.fillStyle = '#bc8dd65e'; drawing.fillRect(i * step, mid + 1, step - 1.6, bar * .66);
    }
  }
  function animate() {
    paint(true);
    frame = requestAnimationFrame(animate);
  }
  function refresh() {
    cancelAnimationFrame(frame); frame = 0;
    visualizer.hidden = !key;
    const playing = Boolean(key && !audio.paused && !audio.ended && audio.readyState >= 3 && (!context || context.state === 'running'));
    label.textContent = held ? 'Pristabdyta / Paused' : fading ? 'Nutylama / Fading' : playing ? '♫ Skamba / Playing' : audio.ended ? 'Daina baigėsi / Song ended' : '♫ Laukiama garso / Waiting for audio';
    visualizer.toggleAttribute('data-audible', playing);
    const live = playing && Boolean(analyser) && !reduced.matches && !document.hidden;
    paint(live);
    if (live) frame = requestAnimationFrame(animate);
  }
  function graph() {
    if (attemptedGraph) return;
    attemptedGraph = true;
    let ctx: AudioContext | undefined;
    try {
      if (!window.AudioContext) return;
      ctx = new AudioContext();
      const meter = ctx.createAnalyser(), volume = ctx.createGain();
      meter.fftSize = 1024;
      const source = ctx.createMediaElementSource(audio);
      source.connect(volume); volume.connect(meter); meter.connect(ctx.destination);
      context = ctx; analyser = meter; gain = volume; samples = new Uint8Array(meter.fftSize);
      ctx.addEventListener('statechange', refresh);
    } catch { if (ctx) void ctx.close(); /* Keep native playback if Web Audio is unsupported. */ }
  }
  function cancelFade() {
    clearTimeout(fadeTimer); clearInterval(fadeInterval);
    fadeTimer = fadeInterval = 0; fading = false;
    if (gain && context) {
      gain.gain.cancelScheduledValues(context.currentTime);
      gain.gain.setValueAtTime(1, context.currentTime);
    }
    audio.volume = 1;
  }
  function stop() {
    const hadAudio = Boolean(key); key = '';
    if (hadAudio) { audio.pause(); audio.removeAttribute('src'); audio.load(); }
    cancelFade(); unlock.hidden = true; refresh();
  }
  function blocked(token: string) {
    if (key !== token || fading || disposed) return;
    unlock.hidden = false; message.textContent = 'Paspauskite garso mygtuką / Enable audio on this TV';
  }
  async function play() {
    const token = key;
    if (!token || fading || disposed || held || audio.ended) return;
    graph();
    if (context?.state === 'suspended') {
      // Resume within the same user gesture as play; autoplay can leave this promise pending.
      void context.resume().then(() => { if (key === token && !audio.paused && !fading) { unlock.hidden = true; message.textContent = ''; } refresh(); }, () => blocked(token));
    }
    try {
      await audio.play();
      if (key !== token || fading || disposed) return;
      if (held) { audio.pause(); return; }
      if (context && context.state !== 'running') blocked(token);
      else { unlock.hidden = true; message.textContent = ''; }
    } catch { blocked(token); }
    refresh();
  }
  function load(token: string, url: string) {
    if (disposed || token === key) return;
    stop(); key = token; audio.src = url; void play();
  }
  function setPaused(paused: boolean) {
    if (paused === held) return;
    held = paused;
    if (held) { audio.pause(); unlock.hidden = true; refresh(); }
    else if (key && !audio.ended && !fading) void play();
  }
  function fade() {
    if (fading) return;
    if (!key || audio.paused || audio.ended || (context && context.state !== 'running')) { stop(); return; }
    fading = true; unlock.hidden = true;
    if (gain && context) {
      const now = context.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0, now + FADE_MS / 1000);
    } else {
      const start = performance.now(), volume = audio.volume;
      fadeInterval = window.setInterval(() => { audio.volume = volume * Math.max(0, 1 - (performance.now() - start) / FADE_MS); }, 40);
    }
    fadeTimer = window.setTimeout(stop, FADE_MS);
    refresh();
  }
  audio.addEventListener('error', () => {
    if (key && !fading) { unlock.hidden = false; message.textContent = 'Nepavyko paleisti dainos / Could not play this file'; }
    refresh();
  });
  for (const event of ['playing','pause','waiting','ended','canplay']) audio.addEventListener(event, refresh);
  reduced.addEventListener('change', refresh);
  document.addEventListener('visibilitychange', refresh);
  function dispose() {
    disposed = true; stop();
    reduced.removeEventListener('change', refresh);
    document.removeEventListener('visibilitychange', refresh);
    if (context) { context.removeEventListener('statechange', refresh); void context.close(); }
  }
  return { visualizer, load, play, fade, stop, dispose, setPaused };
}
