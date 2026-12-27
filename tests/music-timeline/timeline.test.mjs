import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fixture, signal, until, watch } from '../support/rooms.mjs';
import { timelineGoal } from '../../dist/server/games/music-timeline/shared/timeline.js';
import { fitsYear } from '../../dist/server/games/music-timeline/server/timeline-room.js';
import { parseCSV, loadTimelineContent } from '../../dist/server/games/music-timeline/server/timeline-content.js';

test('original success goals, inclusive chronological placement and CSV quoting', () => {
  assert.deepEqual([2,3,4,5,6,7,8].map(timelineGoal),[6,6,5,5,4,4,4]);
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
  const content=loadTimelineContent(root);
  assert.equal(content.recordings.length,1); assert.equal(content.recordings[0].year,1950);
  assert.equal(content.recordings[0].artist,'Nat King Cole'); assert.match(content.recordings[0].audio,/local title.mp3$/);
  assert.equal(content.issue,'Trūksta / Missing: 119 · Netinkamos / Invalid: 0');
});
async function setup(t,n=2,{sameYear=false, turnMs=1200,countdownMs=30,count=100}={}) {
  const dir=mkdtempSync(join(tmpdir(),'timeline-fixture-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const audio=join(dir,'private.mp3'); writeFileSync(audio,Buffer.from('0123456789'));
  const cover=join(dir,'private.jpg'); writeFileSync(cover,Buffer.from('cover'));
  const recordings=Array.from({length:count},(_,i)=>({id:'secret-'+i,artist:'Artist '+i,title:'Title '+i,year:sameYear?1980:1900+i,audio,cover}));
  const f=await fixture(t,'',undefined,undefined,undefined,undefined,undefined,undefined,{content:{recordings,issue:null},random:()=>.999999,turnMs,countdownMs});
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
    for(const c of clients.filter(c=>c.socket.connected)) assert.equal((await ack(c.socket,'timeline:next',{key,ready:true})).ok,true);
    return next;
  }
  return {...f,room,host,spectator,open,clients,identities,ack,begin,active,syncPrivate,advance,get state(){return state;}};
}
test('countdown then automatic private audio, role checks, reconnect, wrong/timeout and unanimous readiness', async t=>{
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
  assert.equal(s.key,c.key); assert.equal(s.cards.length,1); assert.ok(s.roster.every(p=>p.remaining===6));
  assert.equal(own.remaining,6); assert.equal(own.id,s.active);
  assert.equal('hand' in own,false); assert.equal('selected' in own,false);
  assert.equal(JSON.stringify(s).includes('secret-98'),false); assert.equal(JSON.stringify(s).includes('private.mp3'),false);
  assert.equal((await f.ack(wrongPlayer.socket,'timeline:place',{key:s.key,gap:0})).ok,false);
  const response=await fetch(f.url+grant.url,{headers:{Range:'bytes=2-4'}});
  assert.equal(response.status,206); assert.equal(await response.text(),'234');
  assert.equal((await fetch(f.url+'/music-timeline/media/private.mp3')).status,404);
  assert.equal((await f.ack(active.socket,'timeline:place',{key:s.key,gap:99})).ok,false);
  const again=until(f.host,'timeline:audio',p=>p&&p.playback>grant.playback);
  assert.equal((await f.ack(active.socket,'timeline:replay',{key:s.key})).ok,true);
  assert.equal((await again).url,grant.url);
  const privateNext=signal(active.socket,'disconnect'); active.socket.disconnect(); await privateNext;
  const index=f.clients.indexOf(active);
  const resumed=await f.open(); active.socket=resumed;
  resumed.on('timeline:private',p=>active.private=p); await watch(resumed);
  assert.equal((await f.ack(resumed,'player:resume',{token:f.identities[index].token})).ok,true);
  assert.equal(active.private.id,own.id); assert.equal(active.private.remaining,6);
  const resultPromise=until(f.host,'timeline:state',r=>r.phase==='result');
  // Identity shuffle deals the highest year as starter and the next lower one on the first turn.
  assert.equal((await f.ack(resumed,'timeline:place',{key:s.key,gap:1})).ok,true);
  const result=await resultPromise;
  assert.equal(result.result.outcome,'wrong'); assert.equal(result.cards.length,1); assert.equal(result.roster.find(p=>p.id===s.active).remaining,6);
  assert.equal((await fetch(f.url+grant.url)).status,200); // song continues during reveal
  assert.equal((await f.ack(f.spectator,'timeline:next',{key:s.key,ready:true})).ok,false);
  assert.equal((await f.ack(resumed,'timeline:next',{key:s.key,ready:true})).ok,true);
  assert.equal(f.state.nextReady,1); assert.equal(f.state.phase,'result');
  assert.equal((await fetch(f.url+grant.url)).status,200);
  assert.equal((await f.ack(resumed,'timeline:next',{key:s.key,ready:false})).ok,true);
  assert.equal(f.state.nextReady,0);
  const next=await f.advance();
  assert.equal((await f.ack(resumed,'timeline:place',{key:s.key,gap:0})).ok,false);
  const expired=await until(f.host,'timeline:state',p=>p.phase==='result'&&p.key===next.key,2500);
  assert.equal(expired.result.outcome,'timeout'); assert.equal(expired.roster.find(p=>p.id===next.active).remaining,6);
  assert.notEqual(expired.result.song.id,result.result.song.id); assert.equal(expired.nextReady,0);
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
  // A phone refresh recovers the last accepted draft and does not reset the deadline.
  const index=f.clients.indexOf(active);
  active.socket.disconnect();
  const resumed=await f.open(); active.socket=resumed;
  resumed.on('timeline:private',p=>active.private=p); await watch(resumed);
  await f.ack(resumed,'player:resume',{token:f.identities[index].token});
  assert.equal(f.state.draftGap,0); assert.equal(f.state.deadline,first.deadline);
  const result=await until(f.host,'timeline:state',p=>p.phase==='result');
  assert.equal(result.result.outcome,'correct'); assert.equal(result.draftGap,null);
  assert.equal(result.cards.length,2); assert.equal(result.cards[0].id,'secret-98');
  assert.equal(result.roster.find(p=>p.id===first.active).remaining,5);
  assert.equal((await ack(active,1)).ok,false);
  const next=await f.advance(); assert.equal(next.draftGap,null);
  const nextPlayer=f.active(); await ack(nextPlayer,1,next.key);
  const wrong=await until(f.host,'timeline:state',p=>p.phase==='result');
  assert.equal(wrong.result.outcome,'wrong'); assert.equal(wrong.cards.length,2);
  assert.equal(wrong.roster.find(p=>p.id===next.active).remaining,6);
});
test('readiness survives reconnect, disconnect rechecks consensus, and no song is consumed during a cancelled countdown', async t=>{
  const f=await setup(t,3,{sameYear:true,countdownMs:180,turnMs:2000});
  const first=await f.begin(), active=f.active(), result=until(f.host,'timeline:state',p=>p.phase==='result');
  await f.ack(active.socket,'timeline:place',{key:first.key,gap:0}); await result;
  const [a,b,c]=f.clients;
  await f.ack(a.socket,'timeline:next',{key:first.key,ready:true});
  // Reconnecting a ready player preserves the vote.
  let disconnected=signal(a.socket,'disconnect'); a.socket.disconnect(); await disconnected;
  const resumed=await f.open(); a.socket=resumed; resumed.on('timeline:private',p=>a.private=p); await watch(resumed);
  await f.ack(resumed,'player:resume',{token:f.identities[0].token});
  assert.equal(a.private.nextReady,true);
  await f.ack(b.socket,'timeline:next',{key:first.key,ready:true});
  const counting=until(f.host,'timeline:state',s=>s.phase==='countdown');
  c.socket.disconnect(); const next=await counting;
  assert.equal(next.cards.length,2);
  // Only one contender online: stop countdown and wait for reconnection.
  const waiting=until(f.host,'timeline:state',s=>s.phase==='waiting');
  b.socket.disconnect(); await waiting;
  const turn=until(f.host,'timeline:state',s=>s.phase==='turn');
  const b2=await f.open(); b.socket=b2; b2.on('timeline:private',p=>b.private=p); await watch(b2);
  await f.ack(b2,'player:resume',{token:f.identities[1].token}); const resumedTurn=await turn;
  const readyResult=until(f.host,'timeline:state',p=>p.phase==='result');
  await f.ack(f.active().socket,'timeline:place',{key:resumedTurn.key,gap:0}); const second=await readyResult;
  assert.equal(second.result.song.id,'secret-97'); // starter 99, first 98, second 97
  assert.equal(second.turn,2); // cancelled countdown did not count as a played turn
  const stop=until(f.host,'timeline:state',p=>p.phase==='countdown');
  for(const p of [a,b])await f.ack(p.socket,'timeline:next',{key:resumedTurn.key,ready:true});
  await stop; await f.ack(f.host,'timeline:lobby'); assert.equal(f.state.phase,'lobby');
});
test('equal-turn end condition with one-song playoff, replay and fixed room isolation', async t=>{
  const f=await setup(t,2,{sameYear:true,countdownMs:8,turnMs:250});
  await f.begin();
  const second=await f.createRoom('/api/music-timeline-rooms');
  const other=await f.client({auth:{game:'music-timeline',roomId:second.id,hostToken:second.hostToken}});
  const otherState=signal(other,'timeline:state'); await watch(other); assert.equal((await otherState).phase,'lobby');
  let leaked=0; other.on('timeline:state',()=>leaked++);
  for(let i=0;i<12;i++){
    const s=f.state, active=f.active();
    const result=until(f.host,'timeline:state',p=>p.phase==='result');
    assert.equal((await f.ack(active.socket,'timeline:place',{key:s.key,gap:0})).ok,true); await result;
    await f.advance();
  }
  assert.equal(f.state.cards.length,13);
  assert.deepEqual(f.state.roster.map(p=>p.remaining),[1,1]);
  assert.equal(f.state.goal,1); assert.equal(f.state.playoff,true); assert.equal(f.state.round,7); assert.equal(f.state.turn,13);
  // One finalist succeeds and the other runs out of time.
  const s=f.state, active=f.active(), winner=s.active;
  const result=until(f.host,'timeline:state',p=>p.phase==='result');
  await f.ack(active.socket,'timeline:place',{key:s.key,gap:0}); await result; await f.advance();
  await until(f.host,'timeline:state',p=>p.phase==='result');
  const final=await f.advance('finished');
  assert.deepEqual(final.winners,[winner]); assert.equal(leaked,0);
  assert.equal(final.turn,14); assert.equal(final.summary.scores.find(p=>p.id!==winner).timeout,1);
  await f.ack(f.host,'timeline:lobby'); const replay=await f.begin();
  assert.equal(replay.cards.length,1); assert.deepEqual(replay.roster.map(p=>p.remaining),[6,6]);
  const closed=signal(f.spectator,'room:closed');
  await f.ack(f.host,'room:end'); await closed; assert.ok(other.connected);
});
test('eight players receive four cards and ninth is rejected',async t=>{
  const f=await setup(t,8);
  const ninth=await f.open(); assert.equal((await f.ack(ninth,'player:join',{nickname:'Ninth'})).ok,false);
  const s=await f.begin(); assert.equal(s.roster.length,8); assert.ok(s.roster.every(p=>p.remaining===4));
});

test('progress counts actual turns and remaining goals; awards use resolved attempts only and reset on replay', async t=>{
  const f=await setup(t,2,{count:16,countdownMs:15,turnMs:300});
  const first=await f.begin();
  assert.equal(first.goal,6); assert.equal(first.round,1); assert.equal(first.turn,1); assert.equal(first.roundRemaining,2);
  assert.equal(first.summary,null); assert.equal(first.playoff,false);
  const a=f.active();
  await f.ack(a.socket,'timeline:replay',{key:first.key});
  await f.ack(a.socket,'timeline:replay',{key:first.key});
  await f.ack(a.socket,'timeline:place',{key:first.key,gap:1});
  assert.equal(f.state.result.outcome,'wrong'); assert.equal(f.state.roundRemaining,1);
  assert.equal(f.state.roster.find(p=>p.id===first.active).remaining,6);
  assert.equal(f.state.summary,null);
  const second=await f.advance();
  assert.equal(second.round,1); assert.equal(second.turn,2); assert.equal(second.roundRemaining,1);
  await f.ack(f.active().socket,'timeline:place',{key:second.key,gap:0});
  assert.equal(f.state.roundRemaining,0);
  assert.equal(f.state.roster.find(p=>p.id===second.active).remaining,5);
  const third=await f.advance();
  assert.equal(third.round,2); assert.equal(third.turn,3); assert.equal(third.roundRemaining,2);
  // Lowest remaining wins after six correct by the second player, finishing the round.
  for(let i=0;i<10;i++){
    const s=f.state;
    await f.ack(f.active().socket,'timeline:place',{key:s.key,gap:0});
    await f.advance(i===9?'finished':'turn');
  }
  const final=f.state;
  assert.equal(final.turn,12); assert.equal(final.round,6); assert.equal(final.roundRemaining,0);
  assert.deepEqual(final.summary.scores.find(p=>p.id===first.active),{id:first.active,correct:5,wrong:1,timeout:0});
  assert.deepEqual(final.summary.scores.find(p=>p.id===second.active),{id:second.active,correct:6,wrong:0,timeout:0});
  assert.deepEqual(final.summary.awards.find(a=>a.kind==='furthest'),{kind:'furthest',value:1,playerIds:[first.active]});
  assert.deepEqual(final.summary.awards.find(a=>a.kind==='replays'),{kind:'replays',value:2,playerIds:[first.active]});
  assert.equal(final.summary.awards.find(a=>a.kind==='accuracy').value,100);
  await f.ack(f.host,'timeline:lobby'); const replay=await f.begin();
  assert.equal(replay.round,1); assert.equal(replay.turn,1); assert.equal(replay.summary,null);
});
