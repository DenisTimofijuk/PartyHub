import { quickStart } from '../../../client/quick-start.js';
import { connectRoom, mountEndRoom, showJoinLink } from '../../../client/rooms.js';
import { joinForm, mountPlayerJoin } from '../../../client/player-join.js';
import { libraryDisplayFont, loadLibraryFonts } from '../../../client/library-fonts.js';
import { createTurnHaptics } from '../../../client/turn-haptics.js';
import { SOUND_EXCERPT_SECONDS, SOUND_DURATIONS, SOUND_TURNS, type SoundTurns, type SoundDuration, soundRoundCounts, type Bilingual, type SoundPrivate, type SoundReply, type SoundState, type SoundPlayback } from '../shared/sabotage.js';
import { createDeadlineWarning } from './deadline-warning.js';
import { createSoundPlayback } from './playback.js';
import { createSelectionMusic } from './selection-music.js';
import { countUp, startFireworks } from '../../../client/celebration/effects.js';
import trophy from '../../../client/celebration/trophy.svg?url';
import '../../../client/celebration/accents.css';

const game = 'sound-sabotage';
const path = '/sound-sabotage';
const escape = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const bilingual = (value: Bilingual) => `<span lang="lt">${escape(value.lt)}</span><small lang="en">${escape(value.en)}</small>`;
const icon = '<svg viewBox="0 0 96 96" fill="none" aria-hidden="true"><path d="M13 38h15l25-20v60L28 58H13z" fill="#ffce27" stroke="#f8d287" stroke-width="2"/><path d="M62 36a20 20 0 0 1 0 24m9-37a36 36 0 0 1 0 50m9-61a50 50 0 0 1 0 72" stroke="#72e1d7" stroke-width="4" stroke-linecap="round"/></svg>';
const rules = '<ol class="sound-rules"><li><b lang="lt">Vieta.</b> Kūrėjai parenka vietai tinkamus garsus, sabotuotojai klaidina. 2–5 žaidėjams – vienas, 6–8 – du sabotuotojai. Botai užpildo iki keturių dalyvių, papildomas botas visada sabotuoja. <br><b>Know the place.</b> Only the guesser is kept in the dark. Designers help identify the place; secret saboteurs try to mislead. One random saboteur with 2–5 humans, two with 6–8. Bots fill to four participants; the optional extra bot is always a saboteur. Only humans guess.</li><li><b lang="lt">Garsas.</b> Pasirink ir patvirtink vieną neužimtą garsą. Jei kas nors nespėja, raundas praleidžiamas. <br><b>Pick one sound.</b> Choose one available sound on your phone. Taken sounds cannot be picked again. Everyone must confirm before time runs out, or the round is skipped.</li><li><b lang="lt">Klausykitės.</b> Spėjikas valdo TV garso atkūrimą telefonu ir gali kartoti. <br><b>Listen together.</b> The guesser controls the TV playback from their phone. Replay if needed, then choose one answer within the configured guessing time.</li><li><b lang="lt">Rezultatas.</b> Teisingas spėjimas – taškas komandai, klaida ar laiko pabaiga – sabotuotojams. Visi balsuoja dėl kito raundo. <br><b>Reveal the sabotage.</b> Correct means one point for the group. A wrong or timed-out guess gives sabotage a point. Guessers rotate; saboteurs are random. Vote on your phone to continue.</li></ol>';
function element<T extends HTMLElement = HTMLElement>(parent: ParentNode, selector: string) { return parent.querySelector<T>(selector)!; }
function theme(app: HTMLElement) {
  document.body.classList.add('sound-room', 'sound-loading');
  const loading = document.createElement('p');
  loading.className = 'sound-loader'; loading.role = 'status'; loading.textContent = 'Tuning the speaker…';
  app.before(loading);
  void loadLibraryFonts(libraryDisplayFont).then(([ready]) => {
    document.body.classList.toggle('sound-system', !ready);
    document.body.classList.remove('sound-loading'); loading.remove();
  });
}
function clock(node: HTMLElement, onTick?: (seconds: number) => void) {
  let deadline: number | null = null, anchor = 0, serverNow = 0, untimed = false;
  let timer: number | undefined;
  function update() {
    node.hidden = deadline === null && !untimed;
    if (deadline === null) { node.textContent = untimed ? 'Be limito / No limit' : ''; return; }
    const seconds = Math.max(0, Math.ceil((deadline - serverNow - (performance.now() - anchor)) / 1000));
    onTick?.(seconds);
    node.textContent = seconds >= 60 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : `${seconds}s`;
  }
  return (value?: number | null, now = 0, noLimit = false, pausedMs?: number | null) => {
    if (pausedMs !== undefined) {
      window.clearInterval(timer); deadline = null;
      node.hidden = false;
      const seconds = Math.ceil((pausedMs ?? 0) / 1000);
      node.textContent = pausedMs === null ? '⏸ Pauzė / Paused' : `⏸ ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
      return;
    }
    deadline = value ?? null; untimed = noLimit; anchor = performance.now(); serverNow = now; update();
    window.clearInterval(timer); timer = deadline === null ? undefined : window.setInterval(update, 200);
  };
}
function resultMarkup(state: SoundState) {
  const r = state.round!.result!;
  const title = r.outcome === 'correct' ? 'Komanda atspėjo! / Correct!' : 'Sabotažas pavyko! / Sabotage!';
  return `<div class="sound-reveal"><p class="sound-kicker">${title}</p><h2 class="sound-bilingual">${bilingual(r.target)}</h2>
    <p>${r.guess ? `Spėjo / Guess: <strong>${escape(r.guess.lt)} / ${escape(r.guess.en)}</strong>` : 'Neatsakyta / No answer'} · ${r.saboteurs.length === 1 ? 'Sabotuotojas' : 'Sabotuotojai'}: <strong>${r.saboteurs.map(escape).join(', ')}</strong></p></div>`;
}
function answerReviewMarkup(r: NonNullable<NonNullable<SoundState['round']>['result']>) {
  return `<ul class="sound-review-grid answers">${r.answerOptions.map(a => `<li ${a.correct ? 'data-target' : ''} ${a.chosen ? 'data-used' : ''}><strong class="sound-bilingual">${bilingual(a.name)}</strong>
      <small>${[a.correct ? 'Teisinga / Correct' : 'Neteisinga / Wrong', a.chosen ? 'Pasirinkta / Guessed' : '', a.decoy ? 'Sabotuotojo tikslas' : ''].filter(Boolean).join(' · ')}</small></li>`).join('')}</ul>`;
}
// The TV combines the original options and the played clips into one board.
// Playback number and author are attached to the exact selected sound ID.
function tvResultMarkup(state: SoundState) {
  const round = state.round!, r = round.result!;
  const title = r.outcome === 'correct' ? 'Komanda atspėjo! / Correct!' : 'Sabotažas pavyko! / Sabotage!';
  return `<div class="sound-tv-review"><section class="sound-review-summary">
    ${scores(state)}<div class="sound-reveal"><p class="sound-kicker">${title}</p><h2 class="sound-bilingual">${bilingual(r.target)}</h2>
    <p>${r.guess ? 'Spėjo / Guess: ' + escape(r.guess.lt) + ' / ' + escape(r.guess.en) : 'Neatsakyta / No answer'}</p>
    <p>${r.saboteurs.length === 1 ? 'Sabotuotojas' : 'Sabotuotojai'}: <strong>${r.saboteurs.map(escape).join(', ')}</strong></p></div>
    <h3>Spėjimo variantai / Answers</h3>${answerReviewMarkup(r)}
    <p class="sound-ready-info">Pasiruošę / Ready: <strong>${round.nextReady} / ${round.nextRequired}</strong> · Balsuokite telefonuose</p>
  </section><section class="sound-board-review"><h3>Garsų lenta / Soundboard <small>${r.soundOptions.length} choices · ${r.clips.length} played</small></h3>
    <p class="sound-helper">Auksinis rėmelis – pasirinktas garsas; # – eilė. / Gold = selected; # = order.</p>
    <ul class="sound-review-grid sound-tv-board">${r.soundOptions.map(s => {
      const index = r.clips.findIndex(clip => clip.soundId === s.id), played = r.clips[index];
      return `<li ${s.onTarget ? 'data-target' : ''} ${played ? 'data-used' : ''}><strong class="sound-bilingual">${bilingual(s.label)}</strong>
        <small>${s.onTarget ? 'Vietos garsas / Core' : 'Kitas garsas / Other'}${played ? ' · #' + (index + 1) : ''}</small>
        ${played ? `<span class="sound-played-author" ${played.sabotage ? 'data-saboteur' : played.accidental ? 'data-accidental' : ''}>${escape(played.author)}${played.sabotage ? ' · Sabotuotojas' : played.accidental ? ' · Nukrypo' : ''}</span>` : ''}</li>`;
    }).join('')}</ul></section></div>`;
}
function scores(state: SoundState) {
  const m = state.match!;
  return `<div class="sound-scores"><div><span>Komanda / Group</span><strong>${m.group}</strong></div><div><span>Sabotažas / Sabotage</span><strong>${m.sabotage}</strong></div></div>`;
}
const awardTitles = {
  speed: ['Žaibo pirštas / Quick on the draw', 'Greičiausias pasirinkimas'],
  replays: ['Dar kartą! / One more time!', 'Pakartojimai'],
  listener: ['Auksinės ausys / Golden ears', 'Teisingi spėjimai'],
  sabotage: ['Sabotažo meistras / Master of mischief', 'Pavykę sabotažai'],
  confusion: ['Chaoso agentas / Agent of chaos', 'Kūrėjo pasirinkti kiti garsai'],
} as const;
function awardsMarkup(state: SoundState) {
  const awards = state.final?.awards ?? [];
  const accidental = state.final!.accidental;
  const summary = `<p class="sound-chaos-summary"><strong>${accidental.total}</strong> netyčiniai klaidinantys pasirinkimai / accidental selections${accidental.players.length ? ' · ' + accidental.players.map(p => escape(p.nickname) + ': ' + p.count).join(' · ') : ''}</p>`;
  if (!awards.length) return '<p class="sound-no-awards">Šįkart apdovanojimų nėra / No awards</p>' + summary;
  return `<section class="sound-awards"><h3>Apdovanojimai / Awards</h3><div>${awards.map(award => `<article><p class="sound-kicker">${awardTitles[award.kind][0]}</p><strong>${award.names.map(escape).join(' · ')}</strong><small>${awardTitles[award.kind][1]}: ${award.value}${award.kind === 'speed' ? 's' : ''}</small></article>`).join('')}</div>${summary}</section>`;
}
function finalMarkup(state: SoundState) {
  const m = state.match!, group = m.group > m.sabotage, tie = m.group === m.sabotage;
  const winner = tie ? 'tie' : group ? 'group' : 'sabotage';
  const mask = '<svg class="sound-mask" viewBox="0 0 120 86" aria-hidden="true"><path d="M7 30Q17 12 60 31Q103 12 113 30L101 61Q80 82 60 52Q40 82 19 61Z" fill="#633950" stroke="#f8ae77" stroke-width="3"/><path d="M20 35Q38 28 51 42Q37 58 22 48ZM100 35Q82 28 69 42Q83 58 98 48Z" fill="#251333"/><path d="M18 18L4 6M102 18L116 6" stroke="#ffce27" stroke-width="3" stroke-linecap="round"/></svg>';
  return `<section class="sound-finale" data-winner="${winner}"><canvas class="sound-fireworks" aria-hidden="true" hidden></canvas>
    ${!group ? '<div class="sound-smoke" aria-hidden="true">' + Array.from({length: 8}, (_, i) => `<i style="--p:${i}"></i>`).join('') + '</div>' : ''}
    <section class="sound-final-summary"><div class="sound-final-prize" aria-hidden="true">${group || tie ? `<img class="celebration-trophy" src="${trophy}" alt="">` : ''}${!group ? mask : ''}</div>
    <p class="sound-kicker">Žaidimas baigtas / Game over</p><h2>${tie ? 'Lygiosios / Tie' : group ? 'Komanda laimėjo! / Group wins!' : 'Sabotažas laimėjo! / Sabotage wins!'}</h2>
    <p>${m.completed} rounds · ${m.completed - m.group - m.sabotage} skipped</p>${scores(state)}</section><div class="sound-final-awards">${awardsMarkup(state)}</div></section>`;
}
function rosterMarkup(state: SoundState) {
  return state.roster.map(p => `<li><strong>${escape(p.nickname)}</strong><span class="sound-status" data-offline="${!p.online}">${p.bot ? '🤖 Bot' : !p.online ? '○ Offline' : '● Online'}</span></li>`).join('');
}
const durationLabel = (value: SoundDuration) => value === 0 ? 'Be limito / No limit' : value < 120 ? `${value}s` : `${value / 60}m`;
function unlimited(state: SoundState) {
  return state.phase === 'choosing' && state.settings.choosing === 0
    || state.phase === 'guessing' && state.settings.guessing === 0;
}
function mountDisplay(app: HTMLElement, id: string) {
  document.title = 'Sound Sabotage · PartyHub';
  app.classList.add('sound-app', 'sound-tv');
  document.body.classList.add('sound-tv-room');
  app.innerHTML = `<header class="sound-heading"><div class="sound-heading-brand"><a class="sound-brand" href="/">Party<span>Hub</span></a><p class="sound-kicker sound-room-code">Kambarys ${id.toUpperCase()}</p><h1>Sound Sabotage</h1></div>
      <div class="sound-stage-meta"><p class="sound-kicker" id="sound-round"></p><strong class="sound-saboteur-count" id="sound-saboteur-count" hidden></strong><strong id="sound-clock" class="sound-clock" aria-label="Time remaining" hidden></strong></div>
      <nav><a href="${path}">Kambariai / Rooms</a><button type="button" class="sound-secondary sound-music-toggle" id="sound-music-toggle" aria-label="Background music" aria-pressed="true" hidden>Muzika: įj. / On</button><button type="button" class="sound-secondary" data-end-room hidden>Baigti / End room</button></nav></header>
    <p class="sound-notice" id="sound-message" role="status"></p>
    <div class="sound-layout">
      <section class="sound-panel sound-stage">
        <div id="sound-scene"></div><div id="sound-controls" class="sound-actions"></div>
      </section>
      <aside class="sound-side"><section class="sound-panel sound-qr" id="sound-join"><h2>Prisijunk telefonu / Join</h2><img id="qr" hidden width="320" height="320" alt="Scan to join Sound Sabotage"><p id="qr-status">Ruošiama nuoroda…</p><a id="join-link" hidden></a></section>
        <section class="sound-panel sound-players"><h2>Žaidėjai / Players <span id="sound-count"></span></h2><ul id="sound-roster"></ul></section></aside>
    </div>`;
  theme(app);
  const socket = connectRoom(game, id);
  mountEndRoom(app, socket); void showJoinLink(game, id);
  const scene = element(app, '#sound-scene'), controls = element(app, '#sound-controls'), message = element(app, '#sound-message');
  const setTime = clock(element(app, '#sound-clock'));
  let state: SoundState | undefined, host = false, busy = false, sceneKey = '', controlsKey = '';
  let celebrated: number | undefined, stopCelebration: (() => void) | undefined;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  function clearCelebration() { stopCelebration?.(); stopCelebration = undefined; }
  function celebrateFinal() {
    if (!state?.final || celebrated === state.final.key) return;
    celebrated = state.final.key;
    if (motion.matches) return;
    const finale = element(scene, '.sound-finale');
    const winner = finale.dataset.winner!;
    finale.classList.add('sound-celebrate');
    const m = state.match!;
    const counters = [...finale.querySelectorAll<HTMLElement>('.sound-scores strong')];
    const stopCounts = counters.map((node, i) => countUp(node, i === 0 ? m.group : m.sabotage, 100, 800));
    // Sabotage gets a mischievous smoke reveal and copper sparks instead of party confetti.
    const stopEffects = startFireworks(element<HTMLCanvasElement>(finale, 'canvas'),
      winner === 'group' ? ['#79e5d6', '#ffd86a'] : winner === 'sabotage' ? ['#ff784f', '#ca90ed'] : ['#79e5d6', '#ff784f'], 500, winner !== 'sabotage');
    const timer = window.setTimeout(clearCelebration, 5500);
    stopCelebration = () => { window.clearTimeout(timer); stopCounts.forEach(stop => stop()); stopEffects(); finale.classList.remove('sound-celebrate'); };
  }
  motion.addEventListener('change', clearCelebration);
  let playback: ReturnType<typeof createSoundPlayback> | null = null, activePlaybackId: number | null = null, clip = 0;
  let audioContext: AudioContext | null = null, audioRegistering = false, registeredAudio = false;
  const musicToggle = element<HTMLButtonElement>(app, '#sound-music-toggle');
  const musicPreference = 'partyhub:sound-sabotage:background-music';
  let musicEnabled = true, music: ReturnType<typeof createSelectionMusic> | undefined;
  try { musicEnabled = sessionStorage.getItem(musicPreference) !== 'off'; } catch { /* Optional preference. */ }
  function syncMusic() {
    musicToggle.hidden = !host;
    musicToggle.disabled = !socket.connected;
    musicToggle.setAttribute('aria-pressed', String(musicEnabled));
    musicToggle.textContent = musicEnabled ? 'Muzika: įj. / On' : 'Muzika: išj. / Off';
    if (!host || !socket.connected || !registeredAudio || audioContext?.state !== 'running') {
      music?.stop();
      return;
    }
    music?.setActive(musicEnabled && !busy && state?.phase === 'choosing');
  }
  musicToggle.addEventListener('click', () => {
    if (!host || !socket.connected) return;
    musicEnabled = !musicEnabled;
    try { sessionStorage.setItem(musicPreference, musicEnabled ? 'on' : 'off'); } catch { /* Works without storage. */ }
    if (!musicEnabled) music?.stop();
    syncMusic();
  });
  function reportAudioReady() {
    if (!host || !socket.connected || audioContext?.state !== 'running' || audioRegistering || registeredAudio) return;
    audioRegistering = true;
    const connection = socket.id;
    void socket.timeout(4000).emitWithAck('sabotage:audio-ready', true).then(reply => {
      if (socket.id === connection && reply.ok) { registeredAudio = true; syncMusic(); if (message.textContent?.startsWith('TV audio interrupted')) message.textContent = ''; }
      else if (socket.id === connection) message.textContent = reply.message;
    }).catch(() => {}).finally(() => { audioRegistering = false; });
  }
  function unlockAudio() {
    if (!host) return;
    try {
      if (!audioContext || audioContext.state === 'closed') {
        music?.dispose(); audioContext = new AudioContext(); music = createSelectionMusic(audioContext);
        audioContext.addEventListener('statechange', syncMusic);
      }
      void audioContext.resume().then(() => { reportAudioReady(); syncMusic(); }).catch(() => {});
    } catch { message.textContent = 'This browser cannot enable TV audio.'; }
  }
  // Start game is normally the one local gesture needed. After a reload, a
  // tap anywhere on the host screen restores browser audio permission.
  app.addEventListener('click', unlockAudio);
  app.addEventListener('keydown', unlockAudio);
  function stopLocal() { playback?.stop(); playback = null; activePlaybackId = null; clip = 0; }
  function render() {
    if (!state) return;
    const { phase, round, match, roster } = state;
    app.dataset.phase = phase;
    syncMusic();
    // Keep host controls in the compact header during play, without losing their handlers.
    const actionParent = phase === 'lobby' ? element(app, '.sound-stage') : element(app, '.sound-heading nav');
    if (controls.parentElement !== actionParent) actionParent.append(controls);
    if (playback && (round?.playbackId !== activePlaybackId || !round?.playing)) stopLocal();
    element(app, '#sound-join').hidden = phase !== 'lobby';
    element(app, '#sound-round').textContent = round && match ? `Raundas ${round.number} / ${match.rounds}` : phase === 'finished' ? 'Rezultatai / Results' : phase === 'waiting' && match ? `Kitas raundas ${match.completed + 1} / ${match.rounds}` : 'Garsų studija';
    const humans = roster.filter(p => !p.bot && p.online).length;
    const bots = roster.filter(p => p.bot).length;
    const counts = soundRoundCounts(humans, state.settings.extraSaboteurBot);
    const count = round?.saboteurCount ?? (humans >= 2 && phase === 'lobby' ? counts.saboteurs : null);
    const status = element(app, '#sound-saboteur-count');
    status.hidden = false;
    status.toggleAttribute('data-extra-bot', state.settings.extraSaboteurBot);
    status.textContent = count === null ? (state.settings.extraSaboteurBot ? 'Papildomas sabotuotojas / Extra bot on' : 'Papildomas sabotuotojas / Extra bot off')
      : `${count} ${count === 1 ? 'sabotuotojas' : 'sabotuotojai'}${state.settings.extraSaboteurBot ? ' · + botas' : ''}`;
    element(app, '#sound-count').textContent = `${humans}/8${bots ? ' + ' + bots + (bots === 1 ? ' bot' : ' bots') : ''}`;
    const rosterHtml = rosterMarkup(state);
    if (element(app, '#sound-roster').innerHTML !== rosterHtml) element(app, '#sound-roster').innerHTML = rosterHtml;
    const nextScene = phase === 'finished' ? 'finished:' + state.final?.key : JSON.stringify([phase, round?.key, round?.guesser, round?.result, round?.clipCount, round?.playing,
      round?.selectedCount, round?.requiredCount, round?.nextReady, round?.nextRequired, round?.waitingFor, match, clip, host, state.audioReady]);
    if (nextScene !== sceneKey) {
      clearCelebration(); sceneKey = nextScene;
      const score = match ? scores(state) : '';
      if (phase === 'lobby') scene.innerHTML = `<div class="sound-intro"><div class="sound-emblem">${icon}</div><div><p class="sound-kicker">Klausyk atidžiai / Listen</p><h2>Ar pasitiki tuo, ką girdi? / Trust your ears?</h2>${quickStart(game)}<details class="quick-help"><summary>Visos taisyklės / Full rules</summary>${rules}</details><p class="sound-music-credit">Muzika / Music: <a href="https://fablefly-music.itch.io/thinking-and-tinkering" target="_blank" rel="noopener noreferrer">Thinking and Tinkering · Fablefly Music</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>)</p></div></div>`;
      else if (phase === 'waiting') scene.innerHTML = `${score}<div class="sound-scene-center"><div class="sound-emblem">${icon}</div><h2>Laukiama žaidėjų / Waiting</h2><p>Reikia 2 žaidėjų / Need 2 players.</p></div>`;
      else if (round?.waitingFor?.length) scene.innerHTML = `${score}<div class="sound-scene-center"><h2>⏸ Laukiama / Waiting</h2><p>${round.waitingFor.map(escape).join(' · ')}</p>${phase === 'choosing' ? `<p>${round.selectedCount}/${round.requiredCount} patvirtinta / confirmed</p>` : ''}</div>`;
      else if (phase === 'choosing') scene.innerHTML = `${score}<div class="sound-scene-center"><div class="sound-emblem">${icon}</div><h2>Pasirinkite garsą / Choose a sound</h2><p>Spėjikas / Guesser: <strong>${escape(round!.guesser)}</strong></p><div class="sound-progress"><strong>${round!.selectedCount} / ${round!.requiredCount}</strong><span>patvirtinta / confirmed</span></div></div>`;
      else if (phase === 'skipped') scene.innerHTML = `${score}<div class="sound-scene-center"><div class="sound-emblem">${icon}</div><h2>Raundas praleistas / Skipped</h2><p>Ne visi pateikė garsus. Taškų nėra. / Unconfirmed sounds. No points.</p></div>`;
      else if (phase === 'listening' || phase === 'guessing' && round!.playing) scene.innerHTML = `${score}<div class="sound-scene-center"><div class="sound-emblem" ${round!.playing ? 'data-playing' : ''}>${icon}</div>
        <h2>${round!.playing ? 'Klausykitės… / Listening' : 'Pasiruošk klausyti / Ready to listen'}</h2><p>${round!.clipCount} garsai / sounds</p><div class="sound-wave" ${round!.playing ? 'data-playing' : ''} aria-hidden="true">${Array.from({ length: 19 }, (_, i) => `<i style="--bar:${i % 5};--height:${25 + (i * 13 % 65)}%"></i>`).join('')}</div>
        <p>${clip ? `Garsas ${clip}/${round!.clipCount}` : round!.playing ? 'Groja TV / Playing' : !state.audioReady ? 'Paliesk TV ekraną / Tap host screen' : escape(round!.guesser) + ' valdo garsą / controls audio'}</p></div>`;
      else if (phase === 'guessing') scene.innerHTML = `${score}<div class="sound-scene-center"><div class="sound-emblem">${icon}</div><p class="sound-kicker">Kur esame? / Where are we?</p><h2>${escape(round!.guesser)}, ką girdėjai? / What did you hear?</h2><p>Pasirink atsakymą telefone / Answer on your phone.</p>${!state.audioReady && host ? '<p>Tap the screen once to restore TV audio.</p>' : ''}</div>`;
      else if (phase === 'result') scene.innerHTML = tvResultMarkup(state);
      else if (phase === 'finished') { scene.innerHTML = finalMarkup(state); celebrateFinal(); }
    }
    const blocked = busy || !socket.connected;
    const nextControls = JSON.stringify([phase, host, blocked, round?.playing, state.available, humans, match?.completed, match?.rounds, state.settings]);
    if (nextControls !== controlsKey) {
      controlsKey = nextControls;
      const action = (name: string, label: string, disabled = false, secondary = false) => `<button type="button" class="sound-${secondary ? 'secondary' : 'primary'}" data-sound-action="${name}" ${blocked || disabled ? 'disabled' : ''}>${label}</button>`;
      const setting = (key: 'choosing' | 'guessing', label: string) => `<label>${label}<select data-sound-duration="${key}" ${blocked ? 'disabled' : ''}>${SOUND_DURATIONS.map(v => `<option value="${v}" ${state!.settings[key] === v ? 'selected' : ''}>${durationLabel(v)}</option>`).join('')}</select></label>`;
      controls.innerHTML = !host ? (phase === 'lobby' ? '<small>View-only display. Start the game from the original host tab.</small>' : '') : phase === 'lobby' ? `<div class="sound-settings">${setting('choosing', 'Garso pasirinkimo laikas / Selection')}${setting('guessing', 'Spėjimo laikas / Guessing')}<label>Papildomas sabotuotojas / Extra bot<button type="button" class="sound-extra-bot" data-sound-action="extra-bot" aria-label="Papildomas sabotuotojas / Extra bot" aria-pressed="${state.settings.extraSaboteurBot}" ${blocked ? 'disabled' : ''}>${state.settings.extraSaboteurBot ? 'Įjungta / On' : 'Išjungta / Off'}</button></label><label>Ėjimai žaidėjui / Turns<select data-sound-duration="turns" ${blocked ? 'disabled' : ''}>${SOUND_TURNS.map(v => `<option value="${v}" ${state!.settings.turns === v ? 'selected' : ''}>${v} ${v === 1 ? 'turn' : 'turns'}</option>`).join('')}</select></label></div>` + action('start', 'Pradėti / Start', !state.available || humans < 2 || humans > 8)
        + `<small>${!state.available ? 'The sound collection is incomplete.' : humans < 2 ? 'Reikia 2 žaidėjų / Need 2 players.' : `${counts.bots} bots · ${counts.saboteurs} sabotuotojai · ${humans * state.settings.turns} raundai / rounds`}</small>`
        : phase === 'result' ? action('lobby', 'Į laukiamąjį / Lobby', false, true)
        : phase === 'finished' ? action('lobby', 'Į laukiamąjį / Lobby')
        : action('lobby', 'Į laukiamąjį / Lobby', false, true);
    }
  }
  async function send(action: () => Promise<SoundReply>) {
    if (!host || busy || !socket.connected) return;
    busy = true; message.textContent = ''; render();
    const connection = socket.id;
    try {
      const reply = await action();
      if (socket.id === connection && !reply.ok) message.textContent = reply.message;
    } catch { if (socket.id === connection) message.textContent = 'Could not complete the action. Try again.'; }
    finally { if (socket.id === connection) { busy = false; render(); } }
  }
  async function play({ key, playbackId, clips }: SoundPlayback) {
    if (!host || !socket.connected || state?.round?.key !== key || state.round.playbackId !== playbackId) return;
    music?.stop(); stopLocal();
    const connection = socket.id;
    let local: ReturnType<typeof createSoundPlayback> | null = null;
    const lease = { key, playbackId };
    try {
      if (audioContext?.state !== 'running') throw new Error('TV audio is not enabled.');
      local = createSoundPlayback(SOUND_EXCERPT_SECONDS, audioContext); playback = local; activePlaybackId = playbackId;
      await local.play(clips, index => { clip = index; render(); });
      if (socket.id !== connection || playback !== local) return;
      await socket.timeout(4000).emitWithAck('sabotage:played', lease);
    } catch {
      if (socket.id === connection && (local === null || playback === local)) {
        registeredAudio = false;
        message.textContent = 'TV audio interrupted. Tap the screen to enable it, then retry from the phone.';
        try { await socket.timeout(4000).emitWithAck('sabotage:playback-failed', lease); } catch { /* Lease expires or disconnect releases it. */ }
      }
    } finally {
      if (playback === local) stopLocal(); else local?.stop();
      render();
    }
  }
  socket.on('sabotage:playback', value => { void play(value); });
  controls.addEventListener('change', event => {
    if (state?.phase !== 'lobby') return;
    const select = (event.target as Element).closest<HTMLSelectElement>('select[data-sound-duration]');
    if (!select || select.disabled) return;
    const field = select.dataset.soundDuration;
    if (field === 'turns' && SOUND_TURNS.includes(Number(select.value) as SoundTurns)) {
      const settings = { ...state.settings, turns: Number(select.value) as SoundTurns };
      void send(() => socket.timeout(4000).emitWithAck('sabotage:settings', settings));
      return;
    }
    const value = Number(select.value) as SoundDuration;
    if ((field === 'choosing' || field === 'guessing') && SOUND_DURATIONS.includes(value)) {
      const settings = { ...state.settings, [field]: value };
      void send(() => socket.timeout(4000).emitWithAck('sabotage:settings', settings));
    }
  });
  controls.addEventListener('click', event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button[data-sound-action]');
    if (!button || !state || button.disabled) return;
    const key = state.round?.key;
    switch (button.dataset.soundAction) {
      case 'extra-bot': if (state.phase === 'lobby') {
        const settings = { ...state.settings, extraSaboteurBot: !state.settings.extraSaboteurBot };
        void send(() => socket.timeout(4000).emitWithAck('sabotage:settings', settings));
      } break;
      case 'start': unlockAudio(); void send(() => socket.timeout(4000).emitWithAck('sabotage:start')); break;
      case 'lobby': if (state.phase === 'finished' || window.confirm('Stop this game and return everyone to the lobby?')) {
        music?.stop(); stopLocal(); void send(() => socket.timeout(4000).emitWithAck('sabotage:lobby'));
      } break;
    }
  });
  socket.on('connect', () => { busy = false; message.textContent = ''; socket.emit('lobby:watch'); });
  socket.on('room:role', value => { host = value; reportAudioReady(); render(); });
  socket.on('sabotage:state', value => { state = value; setTime(value.round?.deadline, value.serverNow, unlimited(value), value.round?.pausedMs); render(); });
  socket.on('disconnect', () => { registeredAudio = false; audioRegistering = false; music?.stop(); stopLocal(); busy = false; message.textContent = 'Connection interrupted. Reconnecting…'; setTime(); render(); });
  socket.on('connect_error', () => { message.textContent = 'Waiting for the room…'; });
  socket.on('room:closed', () => music?.stop());
  window.addEventListener('pagehide', () => { clearCelebration(); music?.dispose(); stopLocal(); if (registeredAudio && socket.connected) socket.emit('sabotage:audio-ready', false, () => {}); registeredAudio = false; void audioContext?.close().catch(() => {}); });
}

function mountPhone(app: HTMLElement, id: string) {
  document.title = 'Sound Sabotage · PartyHub';
  app.classList.add('sound-app', 'sound-phone');
  document.body.classList.add('sound-phone-room');
  app.innerHTML = `<nav class="room-nav"><a class="back" href="${path}/join">← Kambariai / Rooms</a></nav>
    <p class="eyebrow">Kambarys ${id.toUpperCase()}</p><h1>Sound Sabotage</h1>${joinForm('Aistė')}
    <p id="player-status" class="status" role="status"></p>
    <section id="waiting" hidden><header class="sound-phone-meta"><strong id="sound-nickname"></strong><p id="sound-phone-round"></p><strong id="sound-phone-clock" class="sound-clock" hidden></strong></header>
      <section id="sound-phone-panel" class="sound-panel edge-glow"><span class="edge-glow-sweep" aria-hidden="true"></span><div id="sound-phone-scene"></div></section>
      <p class="sound-notice" id="sound-phone-message" role="status"></p></section>`;
  theme(app);
  const socket = connectRoom(game, id, true), scene = element(app, '#sound-phone-scene'), panel = element(app, '#sound-phone-panel');
  const message = element(app, '#sound-phone-message'), cues = createTurnHaptics(), warning = createDeadlineWarning();
  const setTime = clock(element(app, '#sound-phone-clock'), seconds => {
    const key = state?.round?.key;
    warning.update(key, seconds, Boolean(joined && socket.connected && state?.phase === 'choosing'
      && privateState?.key === key && privateState?.canSelect && !privateState.selected));
  });
  let state: SoundState | undefined, privateState: SoundPrivate | null = null;
  let joined = false, busy = false, selected = '', selectionKey = '', rendered = '';
  const choices = (values: { id: string; label: Bilingual }[], role?: SoundPrivate) => {
    const taken = new Set(role?.taken ?? []);
    const canChoose = !role || role.canSelect === true;
    return `<div class="sound-options">${values.map(choice => {
      const reserved = taken.has(choice.id);
      const mine = role?.selected === choice.id;
      return `<button type="button" class="sound-choice" data-choice="${escape(choice.id)}" ${reserved ? 'data-taken' : ''} ${mine ? 'data-own' : ''} aria-pressed="${selected === choice.id || mine}" ${reserved || !canChoose || busy || !socket.connected ? 'disabled' : ''}><span class="sound-choice-icon" aria-hidden="true">${reserved ? '✓' : '♪'}</span><strong class="sound-bilingual">${bilingual(choice.label)}${reserved ? `<small class="sound-taken-label">${mine ? 'Tavo pasirinkimas / Yours' : 'Užimta / Taken'}</small>` : ''}</strong></button>`;
    }).join('')}</div>
    ${canChoose ? `<button type="button" class="sound-primary" data-confirm ${!selected || busy || !socket.connected ? 'disabled' : ''}>Patvirtinti / Confirm</button>` : ''}`;
  };
  function render() {
    if (!state || !joined) return;
    const { phase, round, match } = state;
    const role = privateState?.key === round?.key ? privateState : null;
    const next = `${round?.key}:${phase}`;
    if (next !== selectionKey) { selected = ''; message.textContent = ''; selectionKey = next; }
    // A competing confirmation can reserve our locally highlighted card before we submit.
    if (phase === 'choosing' && selected && role?.taken?.includes(selected) && role.selected !== selected) {
      selected = ''; message.textContent = 'Garsas užimtas. Rinkis kitą. / Sound taken.';
    }
    const active = socket.connected && (!round?.waitingFor?.length || phase === 'choosing') && (phase === 'choosing' && Boolean(role?.canSelect)
      || (phase === 'listening' || phase === 'guessing') && role?.role === 'guesser'
      || phase === 'result' && role?.nextReady === false);
    // A public phase snapshot arrives before its matching private assignment.
    // Wait for that assignment so the actionable transition is not consumed by a stale snapshot.
    const awaitingPrivate = (phase === 'choosing' || phase === 'listening') && !role
      || phase === 'guessing' && (!role || role.role === 'guesser' && !role.answers)
      || phase === 'result' && role?.nextReady === undefined;
    if (!awaitingPrivate) cues.update(next, active);
    panel.toggleAttribute('data-edge-glow', active);
    element(app, '#sound-phone-round').textContent = round && match ? `Raundas ${round.number}/${match.rounds}` : '';
    const humans = state.roster.filter(p => !p.bot && p.online).length;
    const key = JSON.stringify([phase, round?.key, round?.result, humans, state.settings, match, role, selected, busy, socket.connected, round?.playing, state.audioReady, round?.nextReady, round?.nextRequired, round?.waitingFor]);
    if (rendered === key) return; rendered = key;
    if (phase === 'lobby') scene.innerHTML = `<div class="sound-scene-center"><div class="sound-emblem">${icon}</div><h2>Prisijungei! / Joined!</h2><p>Lauk žaidimo pradžios / Wait for start.</p></div>`;
    else if (phase === 'waiting') scene.innerHTML = '<h2>Laukiama žaidėjų / Waiting</h2><p>Reikia 2 žaidėjų / Need 2 players.</p>';
    else if (phase === 'skipped') scene.innerHTML = '<h2>Raundas praleistas / Skipped</h2><p>Ne visi pateikė garsus. Taškų nėra. / Unconfirmed sounds. No points.</p>';
    else if (phase === 'finished' && match) scene.innerHTML = '<h2>Žaidimas baigtas / Game over</h2>' + scores(state);
    else if (phase === 'result' && round) scene.innerHTML = resultMarkup(state) + `<button type="button" class="sound-${role?.nextReady ? 'secondary' : 'primary'}" data-next-ready="${!role?.nextReady}" aria-pressed="${Boolean(role?.nextReady)}" ${role?.nextReady ? 'data-vote-confirmed' : ''} ${busy || !role || !socket.connected ? 'disabled' : ''}>${role?.nextReady ? `✓ Laukiama ${round.nextReady}/${round.nextRequired} · Atšaukti / Undo` : `${match!.completed === match!.rounds ? 'Rezultatai / Results' : 'Kitas raundas / Next round'} (${round.nextReady}/${round.nextRequired})`}</button>`;
    else if (round?.waitingFor?.length && phase !== 'choosing') scene.innerHTML = `<h2>⏸ Laukiama / Waiting: ${round.waitingFor.map(escape).join(' · ')}</h2>`;
    else if (!role) scene.innerHTML = '<h2>Lauk kito raundo / Wait</h2><p>Prisijungsi kitame raunde / Join next round.</p>';
    else if (role.role === 'guesser') {
      const playbackControls = (phase === 'listening' || phase === 'guessing') && round
        ? `<button type="button" class="sound-${phase === 'guessing' ? 'secondary' : 'primary'}" data-playback="${round.playing ? 'stop' : 'play'}" ${busy || !socket.connected || !state.audioReady ? 'disabled' : ''}>${round.playing ? '■ Stabdyti / Stop' : phase === 'listening' ? '▶ Klausyti / Play' : '↻ Pakartoti / Replay'}</button><p class="sound-helper">${!state.audioReady ? 'TV: palieskite ekraną / Tap TV' : round.playing ? (phase === 'guessing' && state.settings.guessing !== 0 ? 'Groja TV · laikas sustabdytas / Paused' : 'Groja TV / Playing') : phase === 'guessing' ? 'Gali kartoti / Replay anytime' : 'Garsas tik TV / TV audio'}</p>` : '';
      scene.innerHTML = phase === 'guessing' && role.answers
        ? '<div class="sound-role"><span class="sound-role-icon">🎧</span><div><strong>Spėjikas</strong><small>Guesser</small></div></div><h2>Kur esame? <small>Where?</small></h2>' + playbackControls + choices(role.answers.map(s => ({ id: s.id, label: s.name })))
        : `<div class="sound-scene-center"><div class="sound-emblem">${icon}</div><div class="sound-role"><span class="sound-role-icon">🎧</span><div><strong>Spėjikas</strong><small>Guesser</small></div></div><h2>${phase === 'listening' ? 'Klausyk / Listen' : 'Palauk / Wait'}</h2></div>` + playbackControls;
    }
    else {
      const assignment = `<div class="sound-role" ${role.role === 'saboteur' ? 'data-secret' : ''}><span class="sound-role-icon" aria-hidden="true">${role.role === 'saboteur' ? '🎭' : '♪'}</span><div><strong>${role.role === 'saboteur' ? 'Sabotuotojas' : 'Garso kūrėjas'}</strong><small>${role.role === 'saboteur' ? 'Saboteur' : 'Designer'}</small></div></div>
        <h2 class="sound-bilingual">${bilingual(role.target!)}</h2>${role.decoy ? `<p class="sound-decoy">🎯 Suklaidink / Mislead toward: <strong>${escape(role.decoy.lt)} / ${escape(role.decoy.en)}</strong></p>` : ''}`;
      if (phase === 'choosing' && role.sounds) {
        const canSelect = Boolean(role.canSelect);
        const text = canSelect ? (role.role === 'saboteur' ? '<p class="sound-helper">Parink klaidinantį garsą / Pick a misleading sound</p>' : '<p class="sound-helper">Parink vietai tinkamą garsą / Pick a fitting sound</p>')
          : `<p class="sound-locked">✓ ${escape(role.sounds.find(s => s.id === role.selected)?.label.lt ?? 'Garsas patvirtintas')} / Locked</p>`;
        scene.innerHTML = assignment + text + (canSelect ? choices(role.sounds, { ...role, canSelect }) : '') + (round?.waitingFor?.length ? `<p>⏸ Laukiama / Waiting: ${round.waitingFor.map(escape).join(' · ')}</p>` : '');
      } else scene.innerHTML = assignment + '<p class="sound-locked">✓ ' + (role.selected ? 'Garsas patvirtintas / Locked' : 'Pasirinkimas baigtas / Closed') + '</p>';
    }
  }
  function clear() { joined = false; privateState = null; state = undefined; selected = ''; rendered = ''; busy = false; cues.reset(); panel.removeAttribute('data-edge-glow'); setTime(); scene.replaceChildren(); }
  mountPlayerJoin(game, id, socket, name => {
    joined = true; element(app, '#sound-nickname').textContent = name; render();
  }, clear, clear);
  socket.on('connect', () => socket.emit('lobby:watch'));
  socket.on('sabotage:state', value => { state = value; setTime(value.round?.deadline, value.serverNow, unlimited(value), value.round?.pausedMs); render(); });
  socket.on('sabotage:private', value => { privateState = value; render(); });
  scene.addEventListener('click', async event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button');
    if (!button || button.disabled || !joined || !socket.connected || busy) return;
    if (button.dataset.choice) { selected = button.dataset.choice; message.textContent = ''; render(); element<HTMLButtonElement>(scene, `[data-choice="${CSS.escape(selected)}"]`).focus({ preventScroll: true }); return; }
    if (button.dataset.nextReady && state?.round && state.phase === 'result') {
      const key = state.round.key, connection = socket.id;
      busy = true; message.textContent = ''; render();
      try {
        const reply = await socket.timeout(4000).emitWithAck('sabotage:next', { key, ready: button.dataset.nextReady === 'true' });
        if (socket.id === connection && !reply.ok) message.textContent = reply.message;
      } catch { if (socket.id === connection) message.textContent = 'Could not submit readiness. Try again.'; }
      finally { if (socket.id === connection) { busy = false; render(); } }
      return;
    }
    if (button.dataset.playback && state?.round) {
      const key = state.round.key, connection = socket.id;
      busy = true; message.textContent = ''; render();
      try {
        const reply = await socket.timeout(4000).emitWithAck(button.dataset.playback === 'play' ? 'sabotage:play' : 'sabotage:stop', { key });
        if (socket.id === connection && !reply.ok) message.textContent = reply.message;
      } catch { if (socket.id === connection) message.textContent = 'Could not control playback. Try again.'; }
      finally { if (socket.id === connection) { busy = false; render(); } }
      return;
    }
    if (!button.hasAttribute('data-confirm') || !state?.round || !selected) return;
    const key = state.round.key, connection = socket.id;
    busy = true; message.textContent = ''; render();
    try {
      const reply = state.phase === 'choosing'
        ? await socket.timeout(4000).emitWithAck('sabotage:select', { key, sound: selected })
        : await socket.timeout(4000).emitWithAck('sabotage:guess', { key, answer: selected });
      if (socket.id === connection && !reply.ok) message.textContent = reply.message;
    } catch { if (socket.id === connection) message.textContent = 'Could not submit. Try again.'; }
    finally { if (socket.id === connection) { busy = false; render(); } }
  });
}

export const soundViews = {
  display: mountDisplay, player: mountPhone,
  directory: { title: 'Sound Sabotage', lead: 'Klausyk garsų ir atspėk vietą. / Listen and guess the place.' },
};
