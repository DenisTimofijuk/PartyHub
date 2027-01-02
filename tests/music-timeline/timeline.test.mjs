import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer, createConnection } from 'node:net';
import { once } from 'node:events';
import { io as connect } from 'socket.io-client';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fixture, signal, until, watch } from '../support/rooms.mjs';
import { timelineTurnsPerPlayer } from '../../dist/server/games/music-timeline/shared/timeline.js';
import { fitsYear } from '../../dist/server/games/music-timeline/server/timeline-room.js';
import { parseCSV, loadTimelineContent } from '../../dist/server/games/music-timeline/server/timeline-content.js';

test('fixed turn counts, inclusive chronological placement and CSV quoting', () => {
  assert.deepEqual([2,3,4,5,6,7,8].map(timelineTurnsPerPlayer),[6,6,5,5,4,4,4]);
  const cards = [{year:1970},{year:1980},{year:1980}];
  assert.ok(fitsYear(cards,1960,0)); assert.ok(fitsYear(cards,1975,1));
  assert.ok(fitsYear(cards,1980,1)); assert.ok(fitsYear(cards,1980,2)); assert.ok(fitsYear(cards,1980,3));
  assert.equal(fitsYear(cards,1960,2),false); assert.equal(fitsYear(cards,1980,4),false);
  assert.deepEqual(parseCSV('\uFEFFid,title\r\n1,"A, ""B"""\r\n'),[['id','title'],['1','A, "B"']]);
});
test('local CSV overrides only audio filename; missing and traversal entries excluded', t => {
  const root=mkdtempSync(join(tmpdir(),'timeline-content-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const dir=join(root,'001-classic-pop-rock'); mkdirSync(dir);
  writeFileSync(join(dir,'local title.mp3'),'fixture');
  writeFileSync(join(dir,'mt001-001.jpg'),'fixture');
  writeFileSync(join(root,'outside.mp3'),'fixture');
  writeFileSync(join(dir,'001-classic-pop-rock.csv'),'id,artist,title,release_year,audio_file,cover_file\nmt001-001,bogus,bogus,2000,local title.mp3,mt001-001.jpg\nmt001-002,bogus,bogus,2000,../outside.mp3,mt001-002.jpg\n');
  const second=join(root,'002-lithuanian-hits'); mkdirSync(second);
  writeFileSync(join(second,'mt002-001.mp3'),'fixture');
  const content=loadTimelineContent(root);
  assert.equal(content.recordings.length,1); assert.equal(content.recordings[0].year,1950);
  assert.equal(content.recordings[0].artist,'Nat King Cole'); assert.match(content.recordings[0].audio,/local title.mp3$/);
  assert.equal(content.issue,'Trūksta / Missing: 769 · Netinkamos / Invalid: 0');
  assert.deepEqual(content.playlists.map(p=>[p.id,p.total,p.recordings.length]),[['001-classic-pop-rock',770,1],['002-lithuanian-hits',200,1]]);
  assert.equal(content.playlists[1].recordings[0].id,'mt002-001');
});
test('a malformed local playlist override cannot disable another playlist', t => {
  const root=mkdtempSync(join(tmpdir(),'timeline-isolation-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const first=join(root,'001-classic-pop-rock'), second=join(root,'002-lithuanian-hits');
  mkdirSync(first); mkdirSync(second);
  writeFileSync(join(first,'mt001-001.mp3'),'fixture'); writeFileSync(join(second,'mt002-001.mp3'),'fixture');
  writeFileSync(join(second,'002-lithuanian-hits.csv'),'id;artist;title;release_year;audio_file;cover_file\n');
  let content=loadTimelineContent(root);
  assert.equal(content.recordings.length,1);
  assert.equal(content.playlists[1].recordings.length,0); assert.match(content.playlists[1].issue,/Invalid playlist CSV/);
  assert.equal(content.playlists[1].total,200);
  rmSync(join(second,'002-lithuanian-hits.csv'));
  writeFileSync(join(first,'001-classic-pop-rock.csv'),'"unclosed');
  content=loadTimelineContent(root);
  assert.equal(content.recordings.length,0); assert.match(content.playlists[0].issue,/Invalid playlist CSV/);
  assert.equal(content.playlists[1].recordings.length,1);
});
test('new mounted playlist folders are discovered without rebuilding and use their own CSV metadata', t => {
  const root=mkdtempSync(join(tmpdir(),'timeline-discovery-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const first=join(root,'001-classic-pop-rock'), custom=join(root,'003-Lietuvos šokiai'), empty=join(root,'no-csv'), malformed=join(root,'004-broken');
  for(const directory of [first,custom,empty,malformed]) mkdirSync(directory);
  writeFileSync(join(first,'mt001-001.mp3'),'fixture');
  writeFileSync(join(custom,'custom title.mp3'),'fixture');
  writeFileSync(join(custom,'mt003-002.mp3'),'fixture');
  writeFileSync(join(empty,'anything.mp3'),'fixture');
  writeFileSync(join(malformed,'004-broken.csv'),'id;artist;title;release_year;audio_file;cover_file\n');
  writeFileSync(join(custom,'003-Lietuvos šokiai.csv'), 'id,artist,title,release_year,audio_file,cover_file\nmt003-001,Artist,Custom title,1999,custom title.mp3,\nmt003-002,Artist,Second title,2001,missing-name.mp3,\nmt003-003,Artist,Missing audio,2000,missing.mp3,\nmt003-004,Artist,Invalid year,not-a-year,missing.mp3,\n');
  const content=loadTimelineContent(root);
  assert.equal(content.recordings.length,1);
  assert.deepEqual(content.playlists.map(p=>[p.id,p.total,p.recordings.length]),[['001-classic-pop-rock',770,1],['002-lithuanian-hits',200,0],['003-Lietuvos šokiai',4,2],['004-broken',0,0]]);
  assert.equal(content.playlists[2].recordings[0].year,1999);
  assert.equal(content.playlists[2].recordings[0].title,'Custom title');
  assert.match(content.playlists[2].recordings[1].audio,/mt003-002.mp3$/);
  assert.match(content.playlists[2].issue,/Missing: 1.*Invalid: 1/);
  assert.match(content.playlists[3].issue,/Invalid playlist CSV/);
  rmSync(custom,{recursive:true});
  assert.equal(loadTimelineContent(root).playlists.some(p=>p.id==='003-Lietuvos šokiai'),false);
});
async function setup(t,n=2,{sameYear=false, turnMs=1200,countdownMs=30,finalRevealMs=250,count=100,secondCount}={}) {
  const dir=mkdtempSync(join(tmpdir(),'timeline-fixture-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const audio=join(dir,'private.mp3'); writeFileSync(audio,Buffer.from('0123456789'));
  const cover=join(dir,'private.jpg'); writeFileSync(cover,Buffer.from('cover'));
  const recordings=Array.from({length:count},(_,i)=>({id:'secret-'+i,artist:'Artist '+i,title:'Title '+i,year:sameYear?1980:1900+i,audio,cover}));
  const playlists=secondCount===undefined?undefined:[
    {id:'001-classic-pop-rock',recordings,issue:null,total:count},
    {id:'002-lithuanian-hits',recordings:recordings.slice(0,secondCount).map(r=>({...r,id:'lt-'+r.id})),issue:'Lithuanian diagnostic',total:200},
  ];
  const f=await fixture(t,'',undefined,undefined,undefined,undefined,undefined,undefined,{content:{recordings,issue:null,playlists},random:()=>.999999,turnMs,countdownMs,finalRevealMs});
  const room=await f.createRoom('/api/music-timeline-rooms');
  const open=(host=false)=>f.client({auth:{game:'music-timeline',roomId:room.id,hostToken:host?room.hostToken:undefined}});
  const host=await open(true), spectator=await open();
  let state; host.on('timeline:state',s=>state=s);
  await watch(host); await watch(spectator);
  const clients=[]; const identities=[];
  for(let i=0;i<n;i++){
    const socket=await open(), member={socket,private:null};
    socket.on('timeline:private',p=>member.private=p);
    await watch(socket);
    identities.push(await socket.timeout(1000).emitWithAck('player:join',{nickname:'P'+i})); clients.push(member);
  }
  const ack=(s,event,...args)=>s.timeout(1000).emitWithAck(event,...args);
  async function begin(){
    const next=until(host,'timeline:state',s=>s.phase==='turn');
    assert.equal((await ack(host,'timeline:start')).ok,true); return next;
  }
  const active=()=>clients[Number(state.roster.find(p=>p.id===state.active).nickname.slice(1))];
  const syncPrivate=async member=>{ if(member.private?.key===state.key)return member.private; return until(member.socket,'timeline:private',p=>p?.key===state.key); };
  async function advance(expected='turn'){
    const key=state.key;
    const next=until(host,'timeline:state',s=>s.phase===expected&&(expected==='finished'||s.key!==key));
    if(expected!=='finished'){
      const master=clients.find(c=>c.socket.connected&&c.private?.id===state.master);
      assert.equal((await ack(master?.socket??host,'timeline:next',{key})).ok,true);
    }
    return next;
  }
  return {...f,room,host,spectator,open,clients,identities,ack,begin,active,syncPrivate,advance,get state(){return state;}};
}
test('playlist selection is host-only, lobby-only, room-local and isolates the actual deck', async t=>{
  const f=await setup(t,2,{secondCount:15,turnMs:2000});
  const international='001-classic-pop-rock', lithuanian='002-lithuanian-hits';
  assert.equal(f.state.playlistId,international); assert.equal(f.state.available,100);
  assert.equal((await f.ack(f.spectator,'timeline:playlist',{id:lithuanian})).ok,false);
  assert.equal((await f.ack(f.clients[0].socket,'timeline:playlist',{id:lithuanian})).ok,false);
  assert.equal((await f.ack(f.host,'timeline:playlist',{id:'bad'})).ok,false);
  const phone=until(f.clients[0].socket,'timeline:state',s=>s.playlistId===lithuanian);
  assert.equal((await f.ack(f.host,'timeline:playlist',{id:lithuanian})).ok,true);
  assert.equal((await phone).available,15); assert.equal(f.state.issue,'Lithuanian diagnostic');
  assert.equal(f.state.playlists[1].total,200); assert.equal(JSON.stringify(f.state).includes('lt-secret-'),false);
  const otherRoom=await f.createRoom('/api/music-timeline-rooms');
  const otherHost=await f.client({auth:{game:'music-timeline',roomId:otherRoom.id,hostToken:otherRoom.hostToken}});
  const otherState=until(otherHost,'timeline:state',()=>true); await watch(otherHost);
  assert.equal((await otherState).playlistId,international);
  const started=await f.begin(); assert.match(started.cards[0].id,/^lt-/);
  assert.equal((await f.ack(f.host,'timeline:playlist',{id:international})).ok,false);
  assert.equal((await f.ack(f.active().socket,'timeline:place',{key:started.key,gap:0})).ok,true);
  assert.match(f.state.result.song.id,/^lt-/);
  assert.equal((await f.ack(f.host,'timeline:lobby')).ok,true); assert.equal(f.state.playlistId,lithuanian);
  assert.equal((await f.ack(f.host,'timeline:playlist',{id:international})).ok,true);
  assert.match((await f.begin()).cards[0].id,/^secret-/);
});
test('a playlist with too few installed tracks cannot start, even with a healthy other playlist', async t=>{
  const f=await setup(t,2,{secondCount:12});
  assert.equal((await f.ack(f.host,'timeline:playlist',{id:'002-lithuanian-hits'})).ok,true);
  assert.equal(f.state.available,12); assert.equal((await f.ack(f.host,'timeline:start')).ok,false);
  assert.equal(f.state.phase,'lobby');
  assert.equal((await f.ack(f.host,'timeline:playlist',{id:'001-classic-pop-rock'})).ok,true);
  assert.equal((await f.begin()).phase,'turn');
});
test('countdown then automatic private audio, role checks, reconnect, wrong/timeout and game-master authority', async t=>{
  const f=await setup(t,2,{turnMs:1500,countdownMs:80});
  let leaks=0; f.spectator.on('timeline:private',()=>leaks++); f.spectator.on('timeline:audio',()=>leaks++);
  assert.equal((await f.ack(f.spectator,'timeline:start')).ok,false);
  const countdown=until(f.host,'timeline:state',s=>s.phase==='countdown');
  const audio=until(f.host,'timeline:audio',Boolean);
  const begin=f.begin(), c=await countdown;
  assert.ok(c.deadline>c.serverNow); assert.equal(c.cards.length,1);
  const wrongPlayer=f.clients.find(p=>p!==f.active());
  assert.equal((await f.ack(f.active().socket,'timeline:place',{key:c.key,gap:0})).ok,false);
  const s=await begin, grant=await audio, active=f.active(), own=await f.syncPrivate(active);
  assert.equal(s.key,c.key); assert.equal(s.cards.length,1); assert.ok(s.roster.every(p=>p.score===0));
  assert.equal(own.score,0); assert.equal(own.id,s.active);
  assert.equal('hand' in own,false); assert.equal('selected' in own,false);
  assert.equal(JSON.stringify(s).includes('secret-98'),false); assert.equal(JSON.stringify(s).includes('private.mp3'),false);
  assert.equal((await f.ack(wrongPlayer.socket,'timeline:place',{key:s.key,gap:0})).ok,false);
  const response=await fetch(f.url+grant.url,{headers:{Range:'bytes=2-4'}});
  assert.equal(response.status,206); assert.equal(await response.text(),'234');
  assert.equal((await fetch(f.url+'/music-timeline/media/private.mp3')).status,404);
  assert.equal((await f.ack(active.socket,'timeline:place',{key:s.key,gap:99})).ok,false);
  let replayPackets=0;
  f.host.on('timeline:audio',p=>{if(p)replayPackets++;});
  assert.equal((await f.ack(active.socket,'timeline:replay',{key:s.key})).ok,false);
  assert.equal((await f.ack(wrongPlayer.socket,'timeline:replay',{key:s.key})).ok,false);
  assert.equal(replayPackets,0);

  const paused=until(f.host,'timeline:state',p=>p.phase==='paused'); active.socket.disconnect(); await paused;
  const index=f.clients.indexOf(active);
  const resumed=await f.open(); active.socket=resumed;
  resumed.on('timeline:private',p=>active.private=p); await watch(resumed);
  assert.equal((await f.ack(resumed,'player:resume',{token:f.identities[index].token})).ok,true);
  assert.equal(active.private.id,own.id); assert.equal(active.private.score,0);
  const resultPromise=until(f.host,'timeline:state',r=>r.phase==='result');
  // Identity shuffle deals the highest year as starter and the next lower one on the first turn.
  assert.equal((await f.ack(resumed,'timeline:place',{key:s.key,gap:1})).ok,true);
  const result=await resultPromise;
  assert.equal(result.result.outcome,'wrong'); assert.equal(result.cards.length,1); assert.equal(result.roster.find(p=>p.id===s.active).score,0);
  assert.equal((await fetch(f.url+grant.url)).status,200); // song continues during reveal
  assert.equal((await f.ack(f.spectator,'timeline:next',{key:s.key})).ok,false);
  assert.equal((await f.ack(resumed,'timeline:next',{key:s.key})).ok,false);
  assert.equal((await f.ack(f.host,'timeline:next',{key:s.key})).ok,false); // master is online
  assert.equal(f.state.phase,'result');
  assert.equal((await fetch(f.url+grant.url)).status,200);
  const next=await f.advance();
  assert.equal((await f.ack(resumed,'timeline:place',{key:s.key,gap:0})).ok,false);
  const expired=await until(f.host,'timeline:state',p=>p.phase==='result'&&p.key===next.key,2500);
  assert.equal(expired.result.outcome,'timeout'); assert.equal(expired.roster.find(p=>p.id===next.active).score,0);
  assert.notEqual(expired.result.song.id,result.result.song.id);
  assert.equal(leaks,0);
  assert.equal((await f.ack(f.host,'timeline:lobby')).ok,true);
  assert.equal(f.state.phase,'lobby'); assert.equal(f.state.cards.length,0);
  assert.equal((await fetch(f.url+s.cards[0].cover)).status,404);
});
test('live draft is public but answer is not, last valid placement auto-confirms at deadline', async t=>{
  const f=await setup(t,2,{turnMs:550,countdownMs:15});
  const first=await f.begin(), active=f.active(), other=f.clients.find(p=>p!==active);
  const ack=(p,gap,key=first.key)=>f.ack(p.socket,'timeline:draft',{key,gap});
  assert.equal((await ack(other,0)).ok,false);
  assert.equal((await ack(active,-1)).ok,false);
  assert.equal((await ack(active,1.5)).ok,false);
  assert.equal((await ack(active,1,first.key-1)).ok,false);
  assert.equal(f.state.draftGap,null);
  let live=until(f.spectator,'timeline:state',p=>p.draftGap===1);
  assert.equal((await ack(active,1)).ok,true); await live;
  live=until(f.spectator,'timeline:state',p=>p.draftGap===0);
  assert.equal((await ack(active,0)).ok,true);
  const draft=await live;
  assert.equal(draft.cards.length,1); assert.equal(draft.result,null);
  assert.equal(JSON.stringify(draft).includes('secret-98'),false);
  // A phone refresh pauses the timer and restores the last accepted draft and remaining time.
  const index=f.clients.indexOf(active);
  const pausedPromise=until(f.host,'timeline:state',p=>p.phase==='paused');
  active.socket.disconnect(); const paused=await pausedPromise;
  assert.equal(paused.deadline,null); assert.ok(paused.remainingMs>0);
  await new Promise(resolve=>setTimeout(resolve,650)); assert.equal(f.state.phase,'paused');
  const resumed=await f.open(); active.socket=resumed;
  resumed.on('timeline:private',p=>active.private=p); await watch(resumed);
  const resumedState=until(f.host,'timeline:state',p=>p.phase==='turn'&&p.key===first.key);
  assert.equal((await f.ack(resumed,'player:resume',{token:f.identities[index].token})).ok,true);
  const resumedTurn=await resumedState;
  assert.equal(resumedTurn.draftGap,0); assert.equal(resumedTurn.phase,'turn'); assert.ok(resumedTurn.deadline>first.deadline); assert.ok(resumedTurn.deadline-resumedTurn.serverNow<=paused.remainingMs);
  const result=await until(f.host,'timeline:state',p=>p.phase==='result');
  assert.equal(result.result.outcome,'correct'); assert.equal(result.draftGap,null);
  assert.equal(result.cards.length,2); assert.equal(result.cards[0].id,'secret-98');
  assert.equal(result.roster.find(p=>p.id===first.active).score,1);
  assert.equal((await ack(active,1)).ok,false);
  const next=await f.advance(); assert.equal(next.draftGap,null);
  const nextPlayer=f.active(); await ack(nextPlayer,1,next.key);
  const wrong=await until(f.host,'timeline:state',p=>p.phase==='result');
  assert.equal(wrong.result.outcome,'wrong'); assert.equal(wrong.cards.length,2);
  assert.equal(wrong.roster.find(p=>p.id===next.active).score,0);
});
test('silent TCP loss is detected by the shared heartbeat and pauses a 30-second Timeline turn', async t => {
  const f = await setup(t, 2, { sameYear: true, turnMs: 30_000, countdownMs: 15 });
  const first = await f.begin();
  const active = f.active();
  const index = f.clients.indexOf(active);
  const targetPort = Number(new URL(f.url).port);
  let blocked = false;
  const wires = new Set();
  // Forward real WebSocket frames until the radio link is "lost". Then drop traffic in
  // both directions without forwarding FIN/RST, so the server must detect a missing pong.
  const proxy = createServer(phone => {
    const upstream = createConnection({ port: targetPort, host: '127.0.0.1' });
    wires.add(phone); wires.add(upstream);
    phone.on('data', data => { if (!blocked) upstream.write(data); });
    upstream.on('data', data => { if (!blocked) phone.write(data); });
    phone.on('close', () => { if (!blocked) upstream.destroy(); });
    upstream.on('close', () => { if (!blocked) phone.destroy(); });
    phone.on('error', () => { if (!blocked) upstream.destroy(); });
    upstream.on('error', () => { if (!blocked) phone.destroy(); });
  });
  const listening = once(proxy, 'listening');
  proxy.listen(0, '127.0.0.1');
  await listening;
  const proxied = connect(`http://127.0.0.1:${proxy.address().port}`, {
    auth: { game: 'music-timeline', roomId: f.room.id },
    transports: ['websocket'], forceNew: true, reconnection: false,
  });
  t.after(() => {
    proxied.disconnect();
    for (const wire of wires) wire.destroy();
    return new Promise(resolve => proxy.close(resolve));
  });
  await signal(proxied, 'connect');
  await watch(proxied);
  assert.equal((await f.ack(proxied, 'player:resume', { token: f.identities[index].token })).ok, true);
  active.socket.disconnect(); // The duplicate connection still holds this identity online.
  const drafted = until(f.host, 'timeline:state', s => s.key === first.key && s.draftGap === 0);
  assert.equal((await f.ack(proxied, 'timeline:draft', { key: first.key, gap: 0 })).ok, true);
  assert.equal((await drafted).phase, 'turn');

  const serverPhone = f.io.sockets.sockets.get(proxied.id);
  assert.ok(serverPhone);
  const reason = new Promise(resolve => serverPhone.once('disconnect', resolve));
  const pausedState = until(f.host, 'timeline:state', s => s.phase === 'paused', 18_000);
  const at = performance.now();
  blocked = true;
  const paused = await pausedState;
  const elapsed = performance.now() - at;
  assert.equal(await reason, 'ping timeout');
  // The server has detected the loss. Close the artificial link now rather
  // than wait for the WebSocket library's graceful-close timeout at teardown.
  for (const wire of wires) wire.destroy();
  assert.ok(elapsed >= 9_000 && elapsed < 18_000, `Heartbeat detected loss after ${elapsed}ms`);
  assert.equal(paused.key, first.key);
  assert.equal(paused.deadline, null);
  assert.equal(paused.draftGap, 0);
  assert.ok(paused.remainingMs > 12_000 && paused.remainingMs <= 30_000);
  assert.equal(paused.roster.find(p => p.id === first.active).online, false);
  assert.ok(f.host.connected && f.spectator.connected);
  assert.ok(f.clients.find(p => p !== active).socket.connected);
  t.diagnostic(`Silent loss detected in ${Math.round(elapsed)}ms; ${paused.remainingMs}ms of guessing time preserved`);

  const restored = await f.open();
  active.socket = restored;
  await watch(restored);
  const returning = until(f.host, 'timeline:state', s => s.phase === 'turn' && s.key === first.key);
  assert.equal((await f.ack(restored, 'player:resume', { token: f.identities[index].token })).ok, true);
  const resumed = await returning;
  assert.equal(resumed.active, first.active);
  assert.equal(resumed.draftGap, 0);
  assert.equal(resumed.roster.find(p => p.id === first.active).online, true);
  assert.ok(resumed.deadline - resumed.serverNow <= paused.remainingMs);
  assert.ok(resumed.deadline - resumed.serverNow >= paused.remainingMs - 250);
  const result = until(f.host, 'timeline:state', s => s.phase === 'result' && s.key === first.key);
  assert.equal((await f.ack(restored, 'timeline:place', { key: first.key, gap: 0 })).ok, true);
  assert.equal((await result).result.outcome, 'correct');
});

test('offline scheduled guesser waits without consuming a song; master reconnect and host fallback',async t=>{
  const f=await setup(t,3,{sameYear:true,countdownMs:80,turnMs:2000});
  const first=await f.begin(), active=f.active();
  await f.ack(active.socket,'timeline:place',{key:first.key,gap:0});
  const [a,b,c]=f.clients; // fixed random starts c, then a, then b
  assert.equal(f.state.master,a.private.id);
  const offline=until(f.host,'timeline:state',s=>s.roster.some(p=>p.id===a.private.id&&!p.online));
  a.socket.disconnect(); await offline;
  const waiting=until(f.host,'timeline:state',s=>s.phase==='waiting');
  assert.equal((await f.ack(b.socket,'timeline:next',{key:first.key})).ok,false);
  assert.equal((await f.ack(f.host,'timeline:next',{key:first.key})).ok,true);
  const pause=await waiting;
  assert.equal(pause.active,a.private.id); assert.equal(pause.completedTurns,1); assert.equal(pause.deadline,null);
  await new Promise(resolve=>setTimeout(resolve,200));
  assert.equal(f.state.phase,'waiting'); assert.equal(f.state.completedTurns,1);
  const turn=until(f.host,'timeline:state',s=>s.phase==='turn');
  const resumed=await f.open(); a.socket=resumed; resumed.on('timeline:private',p=>a.private=p); await watch(resumed);
  await f.ack(resumed,'player:resume',{token:f.identities[0].token});
  const s=await turn; assert.equal(s.active,a.private.id); assert.equal(s.turn,2);
  await f.ack(resumed,'timeline:place',{key:s.key,gap:0});
  assert.equal(f.state.result.song.id,'secret-97'); assert.equal(f.state.completedTurns,2);
  assert.equal((await f.ack(f.host,'timeline:next',{key:s.key})).ok,false);
  await f.advance();
  assert.equal(f.state.turn,3); assert.equal(f.state.active,b.private.id);
});
test('fixed-turn tie ends without a playoff, replay and room isolation', async t=>{
  const f=await setup(t,2,{sameYear:true,countdownMs:8,turnMs:250,finalRevealMs:600});
  let grant; f.host.on('timeline:audio',p=>grant=p);
  await f.begin();
  const second=await f.createRoom('/api/music-timeline-rooms');
  const other=await f.client({auth:{game:'music-timeline',roomId:second.id,hostToken:second.hostToken}});
  const otherState=signal(other,'timeline:state'); await watch(other); assert.equal((await otherState).phase,'lobby');
  let leaked=0; other.on('timeline:state',()=>leaked++);
  for(let i=0;i<12;i++){
    const s=f.state, active=f.active();
    const result=until(f.host,'timeline:state',p=>p.phase==='result');
    assert.equal((await f.ack(active.socket,'timeline:place',{key:s.key,gap:0})).ok,true); await result;
    if(i===11){
      const deadline=f.state.deadline; assert.ok(deadline-f.state.serverNow>=590&&deadline-f.state.serverNow<=600);
      assert.equal((await fetch(f.url+grant.url)).status,200);
      assert.equal((await f.ack(active.socket,'timeline:next',{key:s.key,ready:true})).ok,false);
      assert.equal(f.state.phase,'result');
      // Player disconnection cannot shorten or restart the final viewing interval.
      const disconnected=until(f.host,'timeline:state',p=>p.roster.some(x=>x.id===s.active&&!x.online));
      active.socket.disconnect(); await disconnected;
      assert.equal(f.state.phase,'result');
      const final=await until(f.host,'timeline:state',p=>p.phase==='finished');
      assert.ok(final.serverNow>=deadline);
      assert.equal(final.deadline,null);
      assert.equal((await fetch(f.url+grant.url)).status,200);
      const idx=f.clients.indexOf(active), resumed=await f.open(); active.socket=resumed;
      resumed.on('timeline:private',p=>active.private=p); await watch(resumed);
      await f.ack(resumed,'player:resume',{token:f.identities[idx].token});
      assert.equal(f.state.phase,'finished');
    }else await f.advance();
  }
  assert.equal(f.state.cards.length,13);
  assert.deepEqual(f.state.roster.map(p=>p.score),[6,6]);
  assert.equal(f.state.turn,12); assert.equal(f.state.completedTurns,12);
  assert.equal(f.state.winners.length,2); assert.equal(leaked,0);
  const lastUrl=grant.url; await f.ack(f.host,'timeline:lobby');
  assert.equal((await fetch(f.url+lastUrl)).status,404);
  const replay=await f.begin();
  assert.equal(replay.cards.length,1); assert.deepEqual(replay.roster.map(p=>p.score),[0,0]);
  const closed=signal(f.spectator,'room:closed');
  await f.ack(f.host,'room:end'); await closed; assert.ok(other.connected);
});
test('eight players receive four turns and ninth is rejected',async t=>{
  const f=await setup(t,8);
  const ninth=await f.open(); assert.equal((await f.ack(ninth,'player:join',{nickname:'Ninth'})).ok,false);
  const s=await f.begin(); assert.equal(s.roster.length,8); assert.equal(s.totalTurns,32); assert.equal(s.turnsPerPlayer,4); assert.ok(s.roster.every(p=>p.score===0));
});

test('wrong and timeout consume fixed turns, scores count correct only, awards reset on replay', async t=>{
  const f=await setup(t,2,{count:13,countdownMs:15,turnMs:300});
  const first=await f.begin();
  assert.equal(first.turnsPerPlayer,6); assert.equal(first.round,1); assert.equal(first.turn,1); assert.equal(first.totalTurns,12); assert.equal(first.completedTurns,0);
  assert.equal(first.summary,null);
  await f.ack(f.active().socket,'timeline:place',{key:first.key,gap:1});
  assert.equal(f.state.result.outcome,'wrong'); assert.equal(f.state.completedTurns,1);
  assert.equal(f.state.roster.find(p=>p.id===first.active).score,0);
  const second=await f.advance();
  assert.equal(second.round,1); assert.equal(second.turn,2); assert.equal(second.completedTurns,1);
  await until(f.host,'timeline:state',p=>p.phase==='result');
  assert.equal(f.state.result.outcome,'timeout'); assert.equal(f.state.completedTurns,2);
  assert.equal(f.state.roster.find(p=>p.id===second.active).score,0);
  const third=await f.advance();
  assert.equal(third.round,2); assert.equal(third.turn,3); assert.equal(third.completedTurns,2);
  for(let i=0;i<10;i++){
    const s=f.state;
    await f.ack(f.active().socket,'timeline:place',{key:s.key,gap:i===0?s.cards.length:0});
    await f.advance(i===9?'finished':'turn');
  }
  const final=f.state;
  assert.equal(final.turn,12); assert.equal(final.round,6); assert.equal(final.completedTurns,12); assert.equal(final.totalTurns,12);
  assert.deepEqual(final.summary.scores.find(p=>p.id===first.active),{id:first.active,correct:4,wrong:2,timeout:0});
  assert.deepEqual(final.summary.scores.find(p=>p.id===second.active),{id:second.active,correct:5,wrong:0,timeout:1});
  assert.deepEqual(final.winners,[second.active]);
  assert.equal(final.summary.awards.find(a=>a.kind==='furthest').value,3);
  assert.equal(final.summary.awards.find(a=>a.kind==='accuracy').value,83);
  await f.ack(f.host,'timeline:lobby'); const replay=await f.begin();
  assert.equal(replay.round,1); assert.equal(replay.turn,1); assert.equal(replay.completedTurns,0); assert.equal(replay.summary,null);
});
test('master selection and duration are host-authorized; kick and quit revoke identities and remove future slots',async t=>{
  const f=await setup(t,3,{sameYear:true,countdownMs:20,turnMs:300});
  const [a,b,c]=f.clients;
  const bId=b.private.id, aId=a.private.id;
  assert.equal((await f.ack(a.socket,'timeline:settings',{guessSeconds:30,master:bId})).ok,false);
  assert.equal((await f.ack(f.host,'timeline:settings',{guessSeconds:17,master:bId})).ok,false);
  assert.equal((await f.ack(f.host,'timeline:settings',{guessSeconds:30,master:bId})).ok,true);
  assert.equal(f.state.guessSeconds,30); assert.equal(f.state.master,bId);
  const turn=await f.begin(); assert.ok(turn.deadline-turn.serverNow>29900);
  assert.equal((await f.ack(a.socket,'timeline:kick',{id:bId})).ok,false);
  // Kick the current guesser. They lose their remaining slots but not another player's turns.
  const kicked=f.active(); const kickedId=kicked.private.id, oldToken=f.identities[f.clients.indexOf(kicked)].token;
  const removed=signal(kicked.socket,'timeline:removed');
  assert.equal((await f.ack(b.socket,'timeline:kick',{id:kickedId})).ok,true); await removed;
  assert.equal(f.state.roster.length,2); assert.equal(f.state.totalTurns,12);
  assert.equal(f.state.completedTurns,0); assert.notEqual(f.state.active,kickedId);
  const rogue=await f.open(); assert.equal((await f.ack(rogue,'player:resume',{token:oldToken})).ok,false);
  assert.equal((await f.ack(kicked.socket,'timeline:place',{key:f.state.key,gap:0})).ok,false);
  // One of the remaining players explicitly quits, ending the match.
  const quit=signal(a.socket,'timeline:removed'), finished=until(f.host,'timeline:state',p=>p.phase==='finished'); assert.equal((await f.ack(a.socket,'timeline:quit')).ok,true); await quit; await finished;
  assert.equal(f.state.phase,'finished'); assert.deepEqual(f.state.winners,[bId]);
  assert.equal(f.state.roster.some(p=>p.id===aId),false);
  await f.ack(f.host,'timeline:lobby'); assert.equal(f.state.roster.length,1);
});
test('returning to lobby cancels the last reveal timer and revokes its audio',async t=>{
  const f=await setup(t,2,{sameYear:true,countdownMs:8,turnMs:300,finalRevealMs:400});
  let grant; f.host.on('timeline:audio',p=>grant=p);
  await f.begin();
  for(let i=0;i<12;i++){
    const s=f.state;
    await f.ack(f.active().socket,'timeline:place',{key:s.key,gap:0});
    if(i<11) await f.advance();
  }
  assert.equal(f.state.completedTurns,12);
  assert.equal(f.state.phase,'result');
  const url=grant.url;
  await f.ack(f.host,'timeline:lobby');
  assert.equal((await fetch(f.url+url)).status,404);
  await new Promise(resolve=>setTimeout(resolve,450));
  assert.equal(f.state.phase,'lobby'); assert.equal(f.state.summary,null);
});

test('master can remove an offline waiting guesser and host can reassign master without losing a turn',async t=>{
  const f=await setup(t,3,{sameYear:true,countdownMs:20,turnMs:1000});
  const [a,b,c]=f.clients;
  const first=await f.begin();
  await f.ack(c.socket,'timeline:place',{key:first.key,gap:0});
  const aId=a.private.id,bId=b.private.id,cId=c.private.id;
  const offline=until(f.host,'timeline:state',s=>s.roster.some(p=>p.id===aId&&!p.online));
  a.socket.disconnect(); await offline;
  const waiting=until(f.host,'timeline:state',s=>s.phase==='waiting');
  await f.ack(f.host,'timeline:next',{key:first.key}); await waiting;
  assert.equal(f.state.active,aId);
  assert.equal((await f.ack(c.socket,'timeline:master',{id:cId})).ok,false);
  assert.equal((await f.ack(f.host,'timeline:master',{id:bId})).ok,true);
  const next=until(f.host,'timeline:state',s=>s.phase==='turn');
  assert.equal((await f.ack(b.socket,'timeline:kick',{id:aId})).ok,true);
  const resumed=await next; assert.equal(resumed.active,bId); assert.equal(resumed.turn,2); assert.equal(resumed.totalTurns,12);
  const old=await f.open(); assert.equal((await f.ack(old,'player:resume',{token:f.identities[0].token})).ok,false);
  await f.ack(b.socket,'timeline:place',{key:resumed.key,gap:0});
  assert.equal(f.state.result.song.id,'secret-97');
});
