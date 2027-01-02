import { connectRoom, mountEndRoom, showJoinLink, savePlayerToken } from '../../../client/rooms.js';
import { joinForm, mountPlayerJoin } from '../../../client/player-join.js';
import { loadLibraryFonts, libraryDisplayFont } from '../../../client/library-fonts.js';
import { quickStart } from '../../../client/quick-start.js';
import { createTurnHaptics } from '../../../client/turn-haptics.js';
import { startFireworks } from '../../../client/celebration/effects.js';
import trophy from '../../../client/celebration/trophy.svg?url';
import { createTimelineAudio } from './timeline-audio.js';
import { createDisplayWakeLock } from './timeline-wake.js';
import { timelineTurnsPerPlayer, TIMELINE_DURATIONS, type TimelineState, type TimelinePrivate, type TimelineSong, type TimelineReply } from '../shared/timeline.js';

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
    clear(); if (state?.phase === 'paused' && state.remainingMs !== null) { const sec = Math.ceil(state.remainingMs / 1000); node.textContent = `⏸ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2,'0')}`; return; }
    if (!state || state.deadline === null || !['turn','countdown','result'].includes(state.phase)) return;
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
const isFinalReveal = (s: TimelineState) => s.phase === 'result' && s.completedTurns === s.totalTurns;
const masterName = (s: TimelineState) => s.roster.find(p => p.id === s.master)?.nickname ?? 'TV';
const masterOnline = (s: TimelineState) => s.roster.some(p => p.id === s.master && p.online);
const waitText = (s: TimelineState) => s.roster.some(p => p.id === s.active && !p.online)
  ? `Laukiama / Waiting for: ${esc(s.roster.find(p => p.id === s.active)?.nickname ?? '')}`
  : 'Laukiama žaidėjų / Waiting for players';
const masterOptions = (s: TimelineState) => s.roster.filter(p=>p.online).map(p=>`<option value="${esc(p.id)}" ${p.id === s.master ? 'selected' : ''}>${esc(p.nickname)}</option>`).join('');
const playlistLabel = (id: string) => id === '001-classic-pop-rock' ? 'Tarptautiniai hitai / International hits' : id === '002-lithuanian-hits' ? 'Lietuviški hitai / Lithuanian hits' : id.replace(/^\d{3}[-_ ]+/, '').replace(/[-_]+/g, ' ').replace(/^\p{L}/u, c => c.toUpperCase());
// Keep playlist identity separate from gameplay and from the meaning of status colors.
function displayPlaylist(app: HTMLElement, badge: HTMLElement, id: string) {
  if (badge.dataset.playlist === id) return;
  badge.dataset.playlist = id;
  const theme = id === '001-classic-pop-rock' ? 'international' : id === '002-lithuanian-hits' ? 'lithuanian' : 'custom';
  app.dataset.playlistTheme = theme;
  const icon = theme === 'lithuanian' ? '<span class="timeline-playlist-flag" aria-hidden="true"></span>'
    : theme === 'international' ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4.5" ry="10"/><path d="M2 12h20M4.6 6.5h14.8M4.6 17.5h14.8"/></svg>'
    : '<span class="timeline-playlist-note" aria-hidden="true">♫</span>';
  const labels = theme === 'custom' ? [playlistLabel(id)] : playlistLabel(id).split(' / ');
  badge.innerHTML = icon + `<span><strong>${esc(labels[0])}</strong>${labels[1] ? `<small>${esc(labels[1])}</small>` : ''}</span>`;
  badge.hidden = false;
}
const playlistOptions = (s: TimelineState) => s.playlists.map(p => `<option value="${esc(p.id)}" ${p.id === s.playlistId ? 'selected' : ''}>${esc(playlistLabel(p.id))} (${p.available}/${p.total})</option>`).join('');
const finalRevealText = 'Netrukus rezultatai… / Results shortly…';
function matchProgress(s: TimelineState) {
  const left = s.totalTurns - s.completedTurns;
  return `<div class="timeline-match-count"><span><small>Ėjimas / Turn</small><strong>${s.turn || 1}<span> / ${s.totalTurns}</span></strong></span><span class="timeline-match-left"><strong>${left}</strong><small>Ėjimų liko / Turns left</small></span></div><div class="timeline-match-meter" role="progressbar" aria-label="Žaidimo eiga / Match progress" aria-valuemin="0" aria-valuemax="${s.totalTurns}" aria-valuenow="${s.completedTurns}"><i style="width:${100*s.completedTurns/Math.max(1,s.totalTurns)}%"></i></div>`;
}
const awardLabels = {
  fastest: ['⚡','Žaibas','Greičiausias teisingas / Fastest correct','s'],
  furthest: ['🎯','Visiškai pro šalį','Didžiausia metų paklaida / Biggest miss',' m. / yr'],
  accuracy: ['👂','Auksinė ausis','Didžiausias tikslumas / Best accuracy','%'],
  quickMiss: ['💨','Skubotasis','Greičiausia klaida / Fastest miss',' s'],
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
  app.innerHTML = `<header class="timeline-header"><div><a href="/">Party<strong>Hub</strong></a><p class="eyebrow">Kambarys ${id.toUpperCase()}</p><h1>Music Timeline</h1></div><div id="timeline-playlist-badge" class="timeline-playlist-badge" hidden></div><div class="timeline-turn"><strong id="timeline-active"></strong><strong id="timeline-clock"></strong></div><nav><a href="${path}">Kambariai / Rooms</a><button type="button" class="timeline-secondary" data-end-room hidden>Baigti / End room</button></nav></header>
  <p id="timeline-message" role="status"></p><div class="timeline-main"><section class="timeline-stage"><div id="timeline-scene"></div><div id="timeline-actions"></div><button id="timeline-unlock" hidden>🔊 Įjungti garsą / Enable audio</button></section>
  <aside class="timeline-aside"><section id="timeline-join"><h2>Prisijunk telefonu / Join</h2><img id="qr" hidden width="280" height="280" alt="Join QR"><p id="qr-status">Ruošiama nuoroda…</p><a id="join-link" hidden></a></section><section><h2>Žaidėjai / Players</h2><div id="timeline-round-progress" class="timeline-round-progress" hidden></div><p id="timeline-goal-label" class="timeline-goal-label" hidden>Taškai <small>Score · correct guesses</small></p><ul id="timeline-roster"></ul></section></aside></div><div class="timeline-countdown-overlay" id="timeline-countdown" hidden><div class="timeline-countdown-panel"><p>Pasiruošk! <small>Get ready!</small></p><strong id="timeline-countdown-name"></strong><div id="timeline-countdown-number" aria-hidden="true"></div><p>Spėjikas / Guesser</p></div></div>`;
  theme(app);
  const socket = connectRoom(game,id); mountEndRoom(app,socket); void showJoinLink(game,id);
  const scene = find(app,'#timeline-scene'), actions = find(app,'#timeline-actions'), message = find(app,'#timeline-message');
  const unlock = find<HTMLButtonElement>(app,'#timeline-unlock');
  const countdown = find(app,'#timeline-countdown');
  const playlistBadge = find(app,'#timeline-playlist-badge');
  const setClock = clock(find(app,'#timeline-clock'), find(app,'#timeline-countdown-number'));
  let state: TimelineState | undefined, host = false, rendered = '', stopEffects: (() => void) | undefined, celebrated = -1;
  const player = createTimelineAudio(unlock, message), wakeLock = createDisplayWakeLock();
  unlock.onclick = () => { void player.play(); };
  function render() {
    if (!state) return;
    const s = state, lobby = s.phase === 'lobby', active = s.roster.find(p => p.id === s.active);
    displayPlaylist(app, playlistBadge, s.playlistId);
    if (lobby || !host) player.stop();
    player.setPaused(s.phase === 'paused');
    wakeLock.setActive(!lobby);
    app.toggleAttribute('data-playing', !lobby);
    app.toggleAttribute('data-final', s.phase === 'finished');
    const roundInfo = find(app,'#timeline-round-progress');
    roundInfo.hidden = lobby || s.phase === 'finished';
    roundInfo.innerHTML = lobby ? '' : matchProgress(s);
    find(app,'#timeline-goal-label').hidden = lobby || s.phase === 'finished';
    find(app,'#timeline-join').hidden = !lobby;
    countdown.hidden = s.phase !== 'countdown';
    find(app,'#timeline-countdown-name').textContent = active?.nickname ?? '';
    find(app,'#timeline-active').textContent = lobby ? '' : (s.phase === 'waiting' || s.phase === 'paused') ? 'Pauzė / Paused' : s.phase === 'finished' ? 'Finišas / Finished' : active?.nickname ?? '';
    find(app,'#timeline-roster').innerHTML = s.roster.map(p => `<li ${p.id === s.active && ['turn','countdown','waiting','paused'].includes(s.phase) ? 'data-active' : ''}><span class="timeline-roster-name"><span class="timeline-presence" data-online="${p.online}" role="img" aria-label="${p.online ? 'Prisijungęs / Online' : 'Atsijungęs / Offline'}"></span> ${esc(p.nickname)}${p.id===s.master ? ' <small title="Game master">♛</small>' : ''}</span>${!lobby ? `<strong class="timeline-score-count">${p.score}</strong>` : ''}</li>`).join('');
    const manageOpen = actions.querySelector('details')?.open;
    actions.innerHTML = !host ? '' : lobby ? `<div class="timeline-settings"><label>Grojaraštis / Playlist<select id="timeline-playlist">${playlistOptions(s)}</select></label><label>Spėjimo laikas / Guess time<select id="timeline-duration">${TIMELINE_DURATIONS.map(n=>`<option value="${n}" ${n===s.guessSeconds?'selected':''}>${n} s</option>`).join('')}</select></label><label>Žaidimo vedėjas / Game master<select id="timeline-master" ${s.roster.length?'':'disabled'}>${masterOptions(s)}</select></label><button data-action="start" ${s.roster.length < 2 || s.available < s.roster.length * timelineTurnsPerPlayer(s.roster.length) + 1 ? 'disabled' : ''}>Pradėti / Start game</button></div>` : `<div class="timeline-host-actions">${s.phase==='result' && !isFinalReveal(s) && !masterOnline(s)?'<button data-action="next">Kitas ėjimas / Next turn</button>':''}<button class="timeline-secondary" data-action="lobby">Į laukiamąjį / Return to lobby</button>${s.phase!=='finished'? `<details class="timeline-manage"><summary>Žaidėjai / Manage players</summary><label>Žaidimo vedėjas / Game master<select id="timeline-master">${masterOnline(s)?'':'<option value="" selected>TV</option>'}${masterOptions(s)}</select></label>${s.roster.map(p=>`<button class="timeline-secondary" data-action="kick" data-player="${esc(p.id)}">Pašalinti / Kick · ${esc(p.nickname)}</button>`).join('')}</details>`:''}</div>`;
    if (manageOpen && actions.querySelector('details')) actions.querySelector('details')!.open = true;
    const renderKey = JSON.stringify([s.key,s.phase,s.cards,s.result,s.winners,s.available,s.issue,s.playlistId,s.draftGap,s.summary,s.guessSeconds,s.master,masterOnline(s),s.active,s.roster.find(p=>p.id===s.active)?.online]);
    if (renderKey === rendered) return;
    rendered = renderKey; stopEffects?.(); stopEffects = undefined;
    if (lobby) {
      scene.innerHTML = `<div class="timeline-lobby"><div class="timeline-disc" aria-hidden="true">♫</div><h2>Dainos laike <small>Music in time</small></h2><p><strong>${s.available}</strong> dainų / songs · 2–8 žaid. · ${s.guessSeconds}s</p><p>2–3: 6 · 4–5: 5 · 6–8: 4 ėjimai žaidėjui / turns per player</p>${s.issue ? `<p class="timeline-warning">${esc(s.issue)}</p>` : ''}${quickStart(game)}</div>`; return;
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
    scene.innerHTML = `<div class="timeline-banner">${s.phase === 'result' ? resultMarkup(s, true) + (isFinalReveal(s) ? `<p class="timeline-readiness">${finalRevealText}</p>` : `<p class="timeline-readiness">Kitas ėjimas / Next turn · ${esc(masterOnline(s) ? masterName(s) : 'TV')}</p>`) : (s.phase === 'waiting' || s.phase === 'paused') ? `<h2>${waitText(s)}</h2>` : `<div class="timeline-mystery"><span class="timeline-disc" aria-hidden="true">♫</span><div><h2>${s.phase === 'countdown' ? 'Tuoj skambės daina / Get ready' : 'Klausykitės / Listen'}</h2><p>${esc(active?.nickname ?? '')} · ${s.phase === 'countdown' ? 'Kitas spėjikas / Next guesser' : 'Rask vietą laike / Find its place'}</p></div></div>`}</div><h2 class="timeline-board-title">Laiko juosta <small>Timeline · ${s.cards.length} ♫</small></h2><div class="timeline-board" style="--count:${Math.min(8,Math.max(1,items.length))}">${items.join('')}</div>`;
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
  socket.on('disconnect',() => { wakeLock.setActive(false); player.stop(); setClock(); countdown.hidden = true; message.textContent = 'Jungiamasi iš naujo… / Reconnecting…'; });
  socket.on('connect',() => { message.textContent = ''; });
  actions.onclick = async event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button[data-action]');
    if (!button || button.disabled || !socket.connected) return;
    if (button.dataset.action === 'lobby' && state?.phase !== 'finished' && !confirm('Nutraukti žaidimą? / End this game?')) return;
    if (button.dataset.action === 'kick' && !confirm('Pašalinti žaidėją? / Remove player?')) return;
    button.disabled = true;
    try {
      const reply = button.dataset.action === 'next' ? await socket.timeout(4000).emitWithAck('timeline:next',{key:state!.key})
        : button.dataset.action === 'kick' ? await socket.timeout(4000).emitWithAck('timeline:kick',{id:button.dataset.player!})
        : await socket.timeout(4000).emitWithAck(button.dataset.action === 'start' ? 'timeline:start' : 'timeline:lobby');
      message.textContent = reply.ok ? '' : reply.message;
    } catch { message.textContent = 'Bandyk dar kartą / Try again'; }
    finally { button.disabled = false; }
  };
  actions.onchange = async event => {
    const field = event.target as HTMLSelectElement;
    if (!host || !state || !socket.connected || !['timeline-duration','timeline-master','timeline-playlist'].includes(field.id)) return;
    try {
      const reply = field.id === 'timeline-playlist'
        ? await socket.timeout(4000).emitWithAck('timeline:playlist',{id:field.value})
        : state.phase === 'lobby'
        ? await socket.timeout(4000).emitWithAck('timeline:settings',{guessSeconds:Number(find<HTMLSelectElement>(actions,'#timeline-duration').value),master:find<HTMLSelectElement>(actions,'#timeline-master').value || null})
        : await socket.timeout(4000).emitWithAck('timeline:master',{id:field.value});
      message.textContent = reply.ok ? '' : reply.message;
    } catch { message.textContent = 'Bandyk dar kartą / Try again'; }
  };
  window.addEventListener('pagehide',() => { wakeLock.dispose(); player.dispose(); stopEffects?.(); });
}
function mountPhone(app: HTMLElement,id: string) {
  app.classList.add('timeline-app','timeline-phone'); document.title = 'Music Timeline · PartyHub';
  app.innerHTML = `<a class="back" href="${path}">← Kambariai / Rooms</a><p class="eyebrow">Kambarys ${id.toUpperCase()}</p><h1>Music Timeline</h1><p id="player-status" role="status"></p>${joinForm('Melomanas')}<section id="waiting" hidden><div class="timeline-phone-meta"><strong id="timeline-name"></strong><strong id="timeline-phone-clock"></strong></div><div id="timeline-phone-actions"></div><div class="timeline-phone-panel edge-glow"><span class="edge-glow-sweep" aria-hidden="true"></span><div id="timeline-phone-progress" class="timeline-phone-progress" hidden></div><div id="timeline-console"></div><p id="timeline-error" role="status"></p></div></section>`;
  theme(app);
  const socket = connectRoom(game,id,true), scene = find(app,'#timeline-console'), panel = find(app,'.timeline-phone-panel'), message = find(app,'#timeline-error'), phoneActions = find(app,'#timeline-phone-actions');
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
    progress.hidden = s.phase === 'lobby' || s.phase === 'finished';
    progress.innerHTML = progress.hidden ? '' : matchProgress(s);
    const isMaster = own?.id === s.master && own !== null;
    const wasOpen = phoneActions.querySelector('details')?.open;
    const actionMarkup = `${isMaster && s.phase !== 'finished' ? `<details class="timeline-manage"><summary>♛ Žaidimo vedėjas / Game master</summary>${s.roster.filter(p=>p.id!==own?.id).map(p=>`<button class="timeline-secondary" data-kick="${esc(p.id)}">Pašalinti / Kick · ${esc(p.nickname)}</button>`).join('')}</details>` : ''}<button class="timeline-secondary" data-quit>Išeiti / Quit game</button>`;
    if (phoneActions.dataset.markup !== actionMarkup) {
      phoneActions.dataset.markup = actionMarkup; phoneActions.innerHTML = actionMarkup;
      if (wasOpen && phoneActions.querySelector('details')) phoneActions.querySelector('details')!.open = true;
    }
    const key = JSON.stringify([s.key,s.phase,s.cards,s.result,s.winners,s.active,s.master,masterOnline(s),s.guessSeconds,s.playlistId,own,busy,gap,s.summary,s.roster.find(p=>p.id===s.active)?.online]);
    if (key === rendered) return;
    rendered = key;
    if (s.phase === 'lobby') { scene.innerHTML = `<h2>Laukiame pradžios / Waiting to start</h2><p>${esc(playlistLabel(s.playlistId))}</p><p>${s.guessSeconds} s · ♛ ${esc(masterName(s))}</p>` + quickStart(game); return; }
    if (s.phase === 'finished') { scene.innerHTML = `<h2>Žaidimas baigtas / Game over</h2><p>🏆 ${s.roster.filter(p=>s.winners.includes(p.id)).map(p=>esc(p.nickname)).join(' · ')}</p>${finalStats(s)}`; return; }
    if (s.phase === 'result') {
      if (isFinalReveal(s)) {
        if (scene.dataset.resultKey !== String(s.key) || !scene.querySelector('.timeline-final-reveal')) {
          scene.dataset.resultKey = String(s.key);
          scene.innerHTML = resultMarkup(s, own?.id === s.active) + `<p class="timeline-final-reveal">${finalRevealText}</p>`;
        }
        return;
      }
      if (scene.dataset.resultKey !== String(s.key) || !scene.querySelector('.timeline-next-control')) {
        scene.dataset.resultKey = String(s.key);
        scene.innerHTML = resultMarkup(s, own?.id === s.active) + '<div class="timeline-next-control"></div>';
      }
      const controls = find(scene,'.timeline-next-control');
      controls.innerHTML = isMaster ? `<button data-next ${busy?'disabled':''}>Kitas ėjimas / Next turn</button>` : `<p>Kitas ėjimas / Next turn · ${esc(masterOnline(s)?masterName(s):'TV')}</p>`;
      return;
    }
    if (s.phase === 'countdown') {
      scene.innerHTML = `<h2>${own?.id === s.active ? 'Tavo eilė tuoj! / Your turn next!' : 'Nauja daina / Next song'}</h2><p>${esc(s.roster.find(p=>p.id===s.active)?.nickname ?? '')}</p>`; return;
    }
    if (!canAct) {
      scene.innerHTML = `<h2>${s.phase === 'waiting' || s.phase === 'paused' ? waitText(s) : 'Klausykis / Listen'}</h2>${s.phase === 'waiting' || s.phase === 'paused' ? '' : `<p>${esc(s.roster.find(p=>p.id===s.active)?.nickname ?? '')}</p>`}`; return;
    }
    const scroll = scene.querySelector('.timeline-gaps') ? window.scrollY : null;
    const focusedGap = (document.activeElement as HTMLElement | null)?.dataset.gap;
    scene.innerHTML = `<h2>Kur ši daina? <small>Where does it fit?</small></h2><div class="timeline-gaps">${gapMarkup(s)}</div><button data-place ${busy||gap<0?'disabled':''}>Patvirtinti dabar / Confirm now</button><small class="timeline-auto-confirm">Pasirinkimas įskaitomas pasibaigus laikui. / Selection locks when time ends.</small>`;
    if (scroll !== null) window.scrollTo({top:scroll,behavior:'instant'});
    if (focusedGap !== undefined) find(scene,`[data-gap="${focusedGap}"]`)?.focus({preventScroll:true});
  }
  async function perform(which: 'next'|'place', value?: number) {
    if (busy || !state || !socket.connected || (which === 'next' ? state.phase !== 'result' || isFinalReveal(state) || own?.id !== state.master : !active())) return;
    busy = true; message.textContent = ''; render();
    let reply: TimelineReply;
    try {
      const key = state.key;
      reply = which==='next' ? await socket.timeout(4000).emitWithAck('timeline:next',{key})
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
    if (b.hasAttribute('data-next')) { void perform('next'); return; }
    if (!active()) return;
    if (b.dataset.gap !== undefined) void chooseGap(Number(b.dataset.gap));
    else if (b.hasAttribute('data-place') && gap>=0) void perform('place',gap);
  });
  phoneActions.onclick = async event => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button');
    if (!b || !socket.connected || b.disabled) return;
    if (!confirm(b.hasAttribute('data-quit') ? 'Išeiti iš žaidimo? / Quit game?' : 'Pašalinti žaidėją? / Remove player?')) return;
    b.disabled = true;
    try {
      const reply = b.hasAttribute('data-quit') ? await socket.timeout(4000).emitWithAck('timeline:quit') : await socket.timeout(4000).emitWithAck('timeline:kick',{id:b.dataset.kick!});
      if (!reply.ok) message.textContent = reply.message;
    } catch { message.textContent = 'Bandyk dar kartą / Try again'; }
    finally { b.disabled = false; }
  };
  socket.on('timeline:removed', () => { savePlayerToken(game,id,null); location.assign(path); });
  function reset() { joined=false; own=null; state=undefined; rendered=''; busy=false; lastKey=-1; cues.reset(); setClock(); panel.removeAttribute('data-edge-glow'); find(app,'#timeline-phone-progress').hidden=true; scene.replaceChildren(); phoneActions.replaceChildren(); delete phoneActions.dataset.markup; }
  mountPlayerJoin(game,id,socket,name=>{joined=true; find(app,'#timeline-name').textContent=name; render();},reset,reset);
  socket.on('connect',()=>socket.emit('lobby:watch'));
  socket.on('timeline:state',value=>{ state=value; setClock(value); render(); });
  socket.on('timeline:private',value=>{own=value; render();});
}
export const timelineViews = { display: mountDisplay, player: mountPhone, directory: { title: 'Music Timeline', lead: 'Klausyk dainų ir rask jų vietą laike. / Listen and place songs in time.' } };
