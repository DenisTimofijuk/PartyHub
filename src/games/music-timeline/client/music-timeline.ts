import { connectRoom, mountEndRoom, showJoinLink } from '../../../client/rooms.js';
import { joinForm, mountPlayerJoin } from '../../../client/player-join.js';
import { loadLibraryFonts, libraryDisplayFont } from '../../../client/library-fonts.js';
import { quickStart } from '../../../client/quick-start.js';
import { createTurnHaptics } from '../../../client/turn-haptics.js';
import { startFireworks } from '../../../client/celebration/effects.js';
import trophy from '../../../client/celebration/trophy.svg?url';
import { createTimelineAudio } from './timeline-audio.js';
import { timelineGoal, type TimelineState, type TimelinePrivate, type TimelineSong, type TimelineReply } from '../shared/timeline.js';

const game = 'music-timeline';
const path = '/music-timeline';
const esc = (v: string) => v.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const find = <T extends HTMLElement = HTMLElement>(parent: ParentNode, selector: string) => parent.querySelector<T>(selector)!;
function theme(app: HTMLElement) {
  document.body.classList.add('timeline-room', 'timeline-loading');
  const label = document.createElement('p'); label.className = 'timeline-loader'; label.textContent = 'Kraunama… / Loading…'; app.before(label);
  void loadLibraryFonts(libraryDisplayFont).then(([ready]) => {
    document.body.classList.toggle('timeline-fallback', !ready); document.body.classList.remove('timeline-loading'); label.remove();
  });
}
function clock(node: HTMLElement, countdownNumber?: HTMLElement) {
  let timer: number | undefined;
  const clear = () => { window.clearInterval(timer); node.textContent = ''; };
  window.addEventListener('pagehide', clear);
  return (state?: TimelineState) => {
    clear(); if (!state || state.deadline === null || !['turn','countdown'].includes(state.phase)) return;
    const start = performance.now(), remaining = state.deadline - state.serverNow;
    const tick = () => {
      const sec = Math.max(0, Math.ceil((remaining - (performance.now() - start))/1000));
      if (state.phase === 'countdown' && countdownNumber) {
        const number = String(Math.max(1, sec));
        if (countdownNumber.dataset.turn !== String(state.key) || countdownNumber.textContent !== number) {
          countdownNumber.dataset.turn = String(state.key);
          const digit = document.createElement('span'); digit.textContent = number; countdownNumber.replaceChildren(digit);
        }
      }
      node.textContent = state.phase === 'countdown' ? String(Math.max(1, sec)) : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2,'0')}`;
    };
    tick(); timer = window.setInterval(tick, 200);
  };
}
const art = (song: TimelineSong) => song.cover ? `<img alt="" src="${esc(song.cover)}" width="100" height="100">` : '<span class="timeline-record" aria-hidden="true">♫</span>';
function songCard(song: TimelineSong, extra = '') {
  const sparks = extra ? `<span class="timeline-card-sparks" aria-hidden="true">${Array.from({length:12}, (_, i) => `<i style="--angle:${i * 30}deg;--delay:${(i % 3) * 55}ms"></i>`).join('')}</span>` : '';
  return `<article class="timeline-song ${extra}" data-song="${esc(song.id)}"><div class="timeline-card-face">${art(song)}<strong class="timeline-year">${song.year}</strong><b>${esc(song.title)}</b><small>${esc(song.artist)}</small></div>${sparks}</article>`;
}
const outcomes = {correct:'Teisingai! / Correct!', wrong:'Ne visai! / Wrong placement', timeout:'Laikas baigėsi / Time’s up'};
function resultMarkup(state: TimelineState, animate = false) {
  const r = state.result;
  return r ? `<div class="timeline-reveal" data-outcome="${r.outcome}" ${animate ? 'data-reward' : ''}>${art(r.song)}<div><p><span class="timeline-result-mark" aria-hidden="true">${r.outcome === 'correct' ? '✓' : '×'}</span> ${outcomes[r.outcome]} · ${esc(r.nickname)}</p><h2>${esc(r.song.title)}</h2><p>${esc(r.song.artist)} · <b>${r.song.year}</b></p></div></div>` : '';
}
function roundProgress(s: TimelineState) {
  return `<span><b>${s.playoff ? '⚡ Atkrintamosios / Playoff' : 'Raundas / Round'} ${s.round}</b><small>Ėjimas / Turn ${s.turn}</small></span><span class="timeline-round-left"><strong>${s.roundRemaining}</strong><small>Ėjimų liko raunde<br>Turns left this round</small></span>`;
}
function goalProgress(s: TimelineState, p: TimelineState['roster'][number]) {
  if (!s.finalists.includes(p.id)) return '<span class="timeline-eliminated">Stebi / Watching</span>';
  return `<div class="timeline-goal-count"><strong>${p.remaining}</strong><span>liko / left</span></div><div class="timeline-goal-meter" role="progressbar" aria-label="Teisingos dainos / Correct songs" aria-valuemin="0" aria-valuemax="${s.goal}" aria-valuenow="${s.goal-p.remaining}">${Array.from({length:s.goal}, (_,i) => `<i ${i<s.goal-p.remaining?'data-earned':''}></i>`).join('')}</div>`;
}
const awardLabels = {
  fastest: ['⚡','Žaibas','Greičiausias teisingas / Fastest correct','s'],
  furthest: ['🕰️','Laiko keliautojas','Didžiausias nukrypimas / Furthest miss',' m. / yr'],
  accuracy: ['🎯','Auksinė ausis','Didžiausias tikslumas / Best accuracy','%'],
  streak: ['🔥','Ant bangos','Ilgiausia serija / Correct streak',' ✓'],
  replays: ['🔁','Dar kartą!','Daugiausia kartojimų / Most replays',' ×'],
  closest: ['😬','Per plauką','Mažiausias nukrypimas / Closest miss',' m. / yr'],
  comeback: ['🚀','Sugrįžimas','Serija po klaidos / Comeback streak',' ✓'],
  thinking: ['🎵','Melomanas','Daugiausia ėjimo laiko / Most turn time',' s'],
} as const;
function finalStats(s: TimelineState) {
  if (!s.summary) return '';
  const nickname = (id: string) => esc(s.roster.find(p=>p.id===id)?.nickname ?? '');
  const names = (ids: string[]) => {
    if (ids.length === s.roster.length && ids.length > 1) return `Visi ${ids.length} / All ${ids.length}`;
    if (ids.length > s.roster.length / 2 && ids.length > 3) return 'Visi, išskyrus / All except: ' + s.roster.filter(p=>!ids.includes(p.id)).map(p=>nickname(p.id)).join(' · ');
    return ids.map(nickname).join(' · ');
  };
  const scores = [...s.summary.scores].sort((a,b)=>Number(s.winners.includes(b.id))-Number(s.winners.includes(a.id)) || b.correct-a.correct);
  return `<div class="timeline-final-stats"><h2>Rezultatai <small>Results</small></h2><div class="timeline-final-scores" style="--scores:${Math.min(4,scores.length)}">${scores.map(p=>{
    const total=p.correct+p.wrong+p.timeout;
    return `<div class="timeline-score-card" ${s.winners.includes(p.id)?'data-winner':''}><b>${nickname(p.id)}</b><strong>${p.correct}/${total} ✓ <span>${total?Math.round(p.correct/total*100)+'%':'–'}</span></strong><small>Teisingi / Correct · Tikslumas / Accuracy</small></div>`;
  }).join('')}</div>${s.summary.awards.length?`<h2>Apdovanojimai <small>Awards</small></h2><div class="timeline-awards">${s.summary.awards.map(a=>{
    const [icon,lt,en,unit]=awardLabels[a.kind];
    return `<article class="timeline-award" data-award="${a.kind}"><span class="timeline-award-icon" aria-hidden="true">${icon}</span><div><b>${lt}</b><small>${en}</small><strong>${names(a.playerIds)}</strong></div><em>${a.value}${unit}</em></article>`;
  }).join('')}</div>`:''}</div>`;
}
function mountDisplay(app: HTMLElement, id: string) {
  app.classList.add('timeline-app','timeline-tv');
  document.title = 'Music Timeline · PartyHub';
  app.innerHTML = `<header class="timeline-header"><div><a href="/">Party<strong>Hub</strong></a><p class="eyebrow">Kambarys ${id.toUpperCase()}</p><h1>Music Timeline</h1></div><div class="timeline-turn"><strong id="timeline-active"></strong><strong id="timeline-clock"></strong></div><nav><a href="${path}">Kambariai / Rooms</a><button type="button" class="timeline-secondary" data-end-room hidden>Baigti / End room</button></nav></header>
  <p id="timeline-message" role="status"></p><div class="timeline-main"><section class="timeline-stage"><div id="timeline-scene"></div><div id="timeline-actions"></div><button id="timeline-unlock" hidden>🔊 Įjungti garsą / Enable audio</button></section>
  <aside class="timeline-aside"><section id="timeline-join"><h2>Prisijunk telefonu / Join</h2><img id="qr" hidden width="280" height="280" alt="Join QR"><p id="qr-status">Ruošiama nuoroda…</p><a id="join-link" hidden></a></section><section><h2>Žaidėjai / Players</h2><div id="timeline-round-progress" class="timeline-round-progress" hidden></div><p id="timeline-goal-label" class="timeline-goal-label" hidden>Liko teisingų dainų <small>Correct songs to win</small></p><ul id="timeline-roster"></ul></section></aside></div><div class="timeline-countdown-overlay" id="timeline-countdown" hidden><div class="timeline-countdown-panel"><p>Pasiruošk! <small>Get ready!</small></p><strong id="timeline-countdown-name"></strong><div id="timeline-countdown-number" aria-hidden="true"></div><p>Spėjikas / Guesser</p></div></div>`;
  theme(app);
  const socket = connectRoom(game,id); mountEndRoom(app,socket); void showJoinLink(game,id);
  const scene = find(app,'#timeline-scene'), actions = find(app,'#timeline-actions'), message = find(app,'#timeline-message');
  const unlock = find<HTMLButtonElement>(app,'#timeline-unlock');
  const countdown = find(app,'#timeline-countdown');
  const setClock = clock(find(app,'#timeline-clock'), find(app,'#timeline-countdown-number'));
  let state: TimelineState | undefined, host = false, rendered = '', stopEffects: (() => void) | undefined, celebrated = -1;
  const player = createTimelineAudio(unlock, message);
  unlock.onclick = () => { void player.play(); };
  function render() {
    if (!state) return;
    const s = state, lobby = s.phase === 'lobby', active = s.roster.find(p => p.id === s.active);
    if (lobby || !host) player.stop();
    app.toggleAttribute('data-playing', !lobby);
    app.toggleAttribute('data-final', s.phase === 'finished');
    const roundInfo = find(app,'#timeline-round-progress');
    roundInfo.hidden = lobby || s.phase === 'finished';
    roundInfo.innerHTML = lobby ? '' : roundProgress(s);
    find(app,'#timeline-goal-label').hidden = lobby || s.phase === 'finished';
    find(app,'#timeline-join').hidden = !lobby;
    countdown.hidden = s.phase !== 'countdown';
    find(app,'#timeline-countdown-name').textContent = active?.nickname ?? '';
    find(app,'#timeline-active').textContent = lobby ? '' : s.phase === 'waiting' ? 'Laukiama / Waiting' : s.phase === 'finished' ? 'Finišas / Finished' : active?.nickname ?? '';
    find(app,'#timeline-roster').innerHTML = s.roster.map(p => `<li ${p.id === s.active && (s.phase === 'turn' || s.phase === 'countdown') ? 'data-active' : ''}><span class="timeline-roster-name"><span class="timeline-presence" data-online="${p.online}" role="img" aria-label="${p.online ? 'Prisijungęs / Online' : 'Atsijungęs / Offline'}"></span> ${esc(p.nickname)}</span>${!lobby ? goalProgress(s,p) : ''}</li>`).join('');
    actions.innerHTML = !host ? '' : lobby ? `<button data-action="start" ${s.roster.length < 2 || s.available < s.roster.length * timelineGoal(s.roster.length) + 2 ? 'disabled' : ''}>Pradėti / Start game</button>` : '<button class="timeline-secondary" data-action="lobby">Į laukiamąjį / Return to lobby</button>';
    const readiness = scene.querySelector('.timeline-readiness strong');
    if (readiness) readiness.textContent = `${s.nextReady} / ${s.nextRequired}`;
    const renderKey = JSON.stringify([s.key,s.phase,s.cards,s.result,s.winners,s.available,s.issue,s.draftGap,s.summary]);
    if (renderKey === rendered) return;
    rendered = renderKey; stopEffects?.(); stopEffects = undefined;
    if (lobby) {
      scene.innerHTML = `<div class="timeline-lobby"><div class="timeline-disc" aria-hidden="true">♫</div><h2>Dainos laike <small>Music in time</small></h2><p><strong>${s.available}</strong> dainų / songs · 2–8 žaid. · 90s</p><p>2–3: 6 · 4–5: 5 · 6–8: 4 teisingi spėjimai / correct guesses</p>${s.issue ? `<p class="timeline-warning">${esc(s.issue)}</p>` : ''}${quickStart(game)}</div>`; return;
    }
    if (s.phase === 'finished') {
      const names = s.roster.filter(p => s.winners.includes(p.id)).map(p => esc(p.nickname)).join(' · ');
      scene.innerHTML = `<div class="timeline-final"><canvas aria-hidden="true" hidden></canvas><div class="timeline-winner"><img src="${trophy}" alt=""><div><h2>${s.winners.length > 1 ? 'Lygiosios / Tie' : 'Laimėtojas / Winner'}</h2><strong>${names}</strong><small>${s.round} raund. / rounds · ${s.turn} ėj. / turns</small></div></div>${finalStats(s)}</div>`;
      if (celebrated !== s.key && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        celebrated = s.key; const stop = startFireworks(find<HTMLCanvasElement>(scene,'canvas'), ['#ffd86a','#70e7d4','#df8fe8'],100,true);
        const t = window.setTimeout(stop,5500); stopEffects = () => { clearTimeout(t); stop(); };
      }
      return;
    }
    const before = scene.querySelector<HTMLElement>('.timeline-board')?.scrollTop ?? 0;
    const items = s.cards.map(c => songCard(c,c.id === s.result?.song.id ? 'timeline-latest' : ''));
    if (s.draftGap !== null) items.splice(s.draftGap, 0,
      `<article class="timeline-song timeline-preview" data-preview-gap="${s.draftGap}"><span class="timeline-record" aria-hidden="true">♫</span><strong class="timeline-year">?</strong><b>${esc(active?.nickname ?? '')}</b><small>Spėjimas / Guess</small></article>`);
    scene.innerHTML = `<div class="timeline-banner">${s.phase === 'result' ? resultMarkup(s, true) + `<p class="timeline-readiness">Pasiruošę / Ready <strong>${s.nextReady} / ${s.nextRequired}</strong> · Patvirtinkite telefonu / Confirm on phones</p>` : s.phase === 'waiting' ? '<h2>Laukiama žaidėjų / Waiting for players</h2>' : `<div class="timeline-mystery"><span class="timeline-disc" aria-hidden="true">♫</span><div><h2>${s.phase === 'countdown' ? 'Tuoj skambės daina / Get ready' : 'Klausykitės / Listen'}</h2><p>${esc(active?.nickname ?? '')} · ${s.phase === 'countdown' ? 'Kitas spėjikas / Next guesser' : 'Rask vietą laike / Find its place'}</p></div></div>`}</div><h2 class="timeline-board-title">Laiko juosta <small>Timeline · ${s.cards.length} ♫</small></h2><div class="timeline-board" style="--count:${Math.min(8,Math.max(1,items.length))}">${items.join('')}</div>`;
    find(scene,'.timeline-banner').append(player.visualizer);
    const board = find(scene,'.timeline-board'); board.scrollTop = before;
    const latest = board.querySelector<HTMLElement>('.timeline-latest, .timeline-preview'); if (latest) board.scrollTop = Math.max(0, latest.offsetTop - board.clientHeight / 2);
  }
  socket.on('connect',() => socket.emit('lobby:watch'));
  socket.on('room:role', value => { host = value; render(); });
  socket.on('timeline:state', value => { state = value; setClock(value); render(); });
  socket.on('timeline:audio', value => {
    if (!value) { player.fade(); return; }
    if (host) player.load(value.key + ':' + value.playback, value.url);
  });
  socket.on('disconnect',() => { player.stop(); setClock(); countdown.hidden = true; message.textContent = 'Jungiamasi iš naujo… / Reconnecting…'; });
  socket.on('connect',() => { message.textContent = ''; });
  actions.onclick = async event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button[data-action]');
    if (!button || button.disabled || !socket.connected) return;
    if (button.dataset.action === 'lobby' && state?.phase !== 'finished' && !confirm('Nutraukti žaidimą? / End this game?')) return;
    button.disabled = true;
    try {
      const reply = await socket.timeout(4000).emitWithAck(button.dataset.action === 'start' ? 'timeline:start' : 'timeline:lobby');
      message.textContent = reply.ok ? '' : reply.message;
    } catch { message.textContent = 'Bandyk dar kartą / Try again'; }
    finally { button.disabled = false; }
  };
  window.addEventListener('pagehide',() => { player.dispose(); stopEffects?.(); });
}
function mountPhone(app: HTMLElement,id: string) {
  app.classList.add('timeline-app','timeline-phone'); document.title = 'Music Timeline · PartyHub';
  app.innerHTML = `<a class="back" href="${path}">← Kambariai / Rooms</a><p class="eyebrow">Kambarys ${id.toUpperCase()}</p><h1>Music Timeline</h1><p id="player-status" role="status"></p>${joinForm('Melomanas')}<section id="waiting" hidden><div class="timeline-phone-meta"><strong id="timeline-name"></strong><strong id="timeline-phone-clock"></strong></div><div class="timeline-phone-panel edge-glow"><span class="edge-glow-sweep" aria-hidden="true"></span><div id="timeline-phone-progress" class="timeline-phone-progress" hidden></div><div id="timeline-console"></div><p id="timeline-error" role="status"></p></div></section>`;
  theme(app);
  const socket = connectRoom(game,id,true), scene = find(app,'#timeline-console'), panel = find(app,'.timeline-phone-panel'), message = find(app,'#timeline-error');
  const setClock = clock(find(app,'#timeline-phone-clock')), cues = createTurnHaptics();
  let joined = false, state: TimelineState | undefined, own: TimelinePrivate | null = null, rendered = '', busy = false, gap = -1, lastKey = -1;
  function active() { return joined && state?.phase === 'turn' && own?.id === state.active; }
  function gapMarkup(s: TimelineState) {
    return Array.from({length:s.cards.length+1}, (_,i) => {
      const left = s.cards[i-1]?.year, right = s.cards[i]?.year;
      return `<button type="button" class="timeline-gap" data-gap="${i}" aria-pressed="${gap === i}"><span>${left ?? '←'} &nbsp; + &nbsp; ${right ?? '→'}</span><small>${i===0 ? 'Prieš / Before' : i===s.cards.length ? 'Po / After' : 'Tarp / Between'}</small></button>${i<s.cards.length ? `<div class="timeline-phone-song"><b>${right}</b> ${esc(s.cards[i].title)}<small>${esc(s.cards[i].artist)}</small></div>` : ''}`;
    }).join('');
  }
  function render() {
    if (!joined || !state) return;
    const s = state, canAct = Boolean(active());
    if (lastKey !== s.key) { lastKey = s.key; message.textContent = ''; busy = false; }
    gap = s.phase === 'turn' ? s.draftGap ?? -1 : -1;
    cues.update(String(s.key) + s.phase,canAct);
    panel.toggleAttribute('data-edge-glow',canAct);
    const progress = find(app,'#timeline-phone-progress');
    const me = s.roster.find(p=>p.id===own?.id);
    const leader = Math.min(...s.roster.filter(p=>s.finalists.includes(p.id)).map(p=>p.remaining));
    progress.hidden = !me || s.phase === 'lobby' || s.phase === 'finished';
    progress.innerHTML = progress.hidden || !me ? '' : `<div class="timeline-phone-progress-top"><div><small>Tavo tikslas / Your goal</small>${goalProgress(s,me)}</div><div class="timeline-phone-leader"><strong>${leader}</strong><small>${leader===0?'Užbaikite raundą / Finish round':'Lyderiui liko / Closest to win'}</small></div></div><div class="timeline-round-progress">${roundProgress(s)}</div>`;
    const key = JSON.stringify([s.key,s.phase,s.cards,s.result,s.winners,s.active,s.nextReady,s.nextRequired,own,busy,gap,s.summary]);
    if (key === rendered) return;
    rendered = key;
    if (s.phase === 'lobby') { scene.innerHTML = '<h2>Laukiame pradžios / Waiting to start</h2>' + quickStart(game); return; }
    if (s.phase === 'finished') { scene.innerHTML = `<h2>Žaidimas baigtas / Game over</h2><p>🏆 ${s.roster.filter(p=>s.winners.includes(p.id)).map(p=>esc(p.nickname)).join(' · ')}</p>${finalStats(s)}`; return; }
    if (s.phase === 'result') {
      const ready = own?.key === s.key && own.nextReady;
      // Preserve the animated reveal node across readiness and reconnect-state updates.
      if (scene.dataset.resultKey !== String(s.key) || !scene.querySelector('[data-ready]')) {
        scene.dataset.resultKey = String(s.key);
        scene.innerHTML = resultMarkup(s, own?.id === s.active) + '<p class="timeline-readiness">Pasiruošę / Ready <strong></strong></p><button data-ready=""></button>';
      }
      find(scene,'.timeline-readiness strong').textContent = `${s.nextReady} / ${s.nextRequired}`;
      const button = find<HTMLButtonElement>(scene,'[data-ready]');
      button.dataset.ready = String(!ready); button.setAttribute('aria-pressed',String(Boolean(ready)));
      button.disabled = busy || own?.key !== s.key; button.classList.toggle('timeline-secondary',Boolean(ready));
      button.textContent = ready ? '✓ Pasiruošiau · Atšaukti / Undo' : 'Pasiruošiau / Ready'; return;
    }
    if (s.phase === 'countdown') {
      scene.innerHTML = `<h2>${own?.id === s.active ? 'Tavo eilė tuoj! / Your turn next!' : 'Nauja daina / Next song'}</h2><p>${esc(s.roster.find(p=>p.id===s.active)?.nickname ?? '')}</p>`; return;
    }
    if (!canAct) {
      scene.innerHTML = `<h2>${s.phase === 'waiting' ? 'Laukiame žaidėjų / Waiting' : 'Klausykis / Listen'}</h2><p>${esc(s.roster.find(p=>p.id===s.active)?.nickname ?? '')}</p>`; return;
    }
    const scroll = scene.querySelector('.timeline-gaps')?.scrollTop ?? 0;
    const focusedGap = (document.activeElement as HTMLElement | null)?.dataset.gap;
    scene.innerHTML = `<h2>Kur ši daina? <small>Where does it fit?</small></h2><div class="timeline-drag-row"><button type="button" data-drag class="timeline-drag" aria-label="Drag song to a timeline gap">♫ <small>Tempk / Drag</small></button><button data-replay class="timeline-secondary" ${busy?'disabled':''}>▶ Pakartoti / Replay</button></div><div class="timeline-gaps">${gapMarkup(s)}</div><button data-place ${busy||gap<0?'disabled':''}>Patvirtinti dabar / Confirm now</button><small class="timeline-auto-confirm">Pasirinkimas įskaitomas pasibaigus laikui. / Selection locks when time ends.</small>`;
    find(scene,'.timeline-gaps').scrollTop = scroll;
    if (focusedGap !== undefined) find(scene,`[data-gap="${focusedGap}"]`)?.focus({preventScroll:true});
  }
  async function perform(which: 'next'|'replay'|'place', value?: boolean|number) {
    if (busy || !state || !socket.connected || (which === 'next' ? state.phase !== 'result' || own?.key !== state.key : !active())) return;
    busy = true; message.textContent = ''; render();
    let reply: TimelineReply;
    try {
      const key = state.key;
      reply = which==='next' ? await socket.timeout(4000).emitWithAck('timeline:next',{key,ready:Boolean(value)})
        : which==='replay' ? await socket.timeout(4000).emitWithAck('timeline:replay',{key})
        : await socket.timeout(4000).emitWithAck('timeline:place',{key,gap:Number(value)});
      if (!reply.ok) message.textContent = reply.message;
    } catch { message.textContent = 'Bandyk dar kartą / Try again'; }
    finally { busy = false; render(); }
  }
  async function chooseGap(value: number) {
    if (!active() || busy || !state || !socket.connected) return;
    const key = state.key, connection = socket.id;
    try {
      const reply = await socket.timeout(4000).emitWithAck('timeline:draft',{key,gap:value});
      if (socket.id === connection && state?.key === key && state.phase === 'turn' && !reply.ok) message.textContent = reply.message;
    } catch { if (socket.id === connection && state?.key === key && state.phase === 'turn') message.textContent = 'Bandyk dar kartą / Try again'; }
  }
  scene.addEventListener('click', event => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button');
    if (!b || b.disabled) return;
    if (b.dataset.ready !== undefined) { void perform('next', b.dataset.ready === 'true'); return; }
    if (!active()) return;
    if (b.hasAttribute('data-replay')) void perform('replay');
    else if (b.dataset.gap !== undefined) void chooseGap(Number(b.dataset.gap));
    else if (b.hasAttribute('data-place') && gap>=0) void perform('place',gap);
  });
  // Actual card follows pointer, valid drop zones illuminate; tap/keyboard remains equivalent.
  let drag: { id: number; ghost: HTMLElement; key: number } | null = null;
  let target: HTMLElement | null = null;
  function endDrag(event?: PointerEvent, drop = false) {
    if (!drag || (event && drag.id !== event.pointerId)) return;
    const chosen = drop && drag.key === state?.key && target?.dataset.gap !== undefined ? Number(target.dataset.gap) : -1;
    drag.ghost.remove(); target?.classList.remove('timeline-drop-target'); target = null; drag = null;
    if (chosen>=0 && active()) void chooseGap(chosen);
  }
  scene.addEventListener('pointerdown', event => {
    const source = (event.target as Element).closest<HTMLElement>('[data-drag]');
    if (!source || !active() || busy || drag || event.button!==0) return;
    event.preventDefault(); const ghost = source.cloneNode(true) as HTMLElement; ghost.classList.add('timeline-ghost'); ghost.style.left=event.clientX+'px'; ghost.style.top=event.clientY+'px'; document.body.append(ghost);
    drag={id:event.pointerId,ghost,key:state!.key}; source.setPointerCapture(event.pointerId);
  });
  scene.addEventListener('pointermove', event => {
    if(!drag||drag.id!==event.pointerId) return;
    drag.ghost.style.left=event.clientX+'px'; drag.ghost.style.top=event.clientY+'px';
    const list=scene.querySelector<HTMLElement>('.timeline-gaps'), bounds=list?.getBoundingClientRect();
    if(list&&bounds&&event.clientY>bounds.bottom-24&&event.clientY<bounds.bottom+35) list.scrollTop+=14;
    if(list&&bounds&&event.clientY<bounds.top+24&&event.clientY>bounds.top-35) list.scrollTop-=14;
    target?.classList.remove('timeline-drop-target');
    target=document.elementFromPoint(event.clientX,event.clientY)?.closest<HTMLElement>('[data-gap]')??null;
    target?.classList.add('timeline-drop-target');
  });
  scene.addEventListener('pointerup', e=>endDrag(e,true)); scene.addEventListener('pointercancel', e=>endDrag(e)); scene.addEventListener('lostpointercapture', e=>endDrag(e));
  document.addEventListener('visibilitychange',()=>{ if(document.hidden) endDrag(); }); window.addEventListener('blur',()=>endDrag()); window.addEventListener('pagehide',()=>endDrag());
  function reset() { endDrag(); joined=false; own=null; state=undefined; rendered=''; busy=false; lastKey=-1; cues.reset(); setClock(); panel.removeAttribute('data-edge-glow'); find(app,'#timeline-phone-progress').hidden=true; scene.replaceChildren(); }
  mountPlayerJoin(game,id,socket,name=>{joined=true; find(app,'#timeline-name').textContent=name; render();},reset,reset);
  socket.on('connect',()=>socket.emit('lobby:watch'));
  socket.on('timeline:state',value=>{ if(value.key!==state?.key||value.phase!==state?.phase) endDrag(); state=value; setClock(value); render(); });
  socket.on('timeline:private',value=>{own=value; render();});
}
export const timelineViews = { display: mountDisplay, player: mountPhone, directory: { title: 'Music Timeline', lead: 'Klausyk dainų ir rask jų vietą laike. / Listen and place songs in time.' } };
