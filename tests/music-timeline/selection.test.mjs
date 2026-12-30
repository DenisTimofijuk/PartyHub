import assert from 'node:assert/strict';
import test from 'node:test';
import { createTimelineSelection } from '../../dist/server/games/music-timeline/server/timeline-selection.js';
test('recent song history survives replay, sparse years stay eligible, and match decks do not repeat',()=>{
  const all=Array.from({length:6},(_,i)=>({id:String(i),year:i===0?1950:2000,audio:'local'}));
  const select=createTimelineSelection(()=>.99);
  let deck=[...all];
  const first=select(deck,6); const second=select(deck,6);
  assert.notEqual(first.id,second.id);
  deck=[...all]; const next=select(deck,6);
  assert.notEqual(next.id,first.id); assert.notEqual(next.id,second.id);
  const picks=[next,...Array.from({length:5},()=>select(deck,6))];
  assert.equal(new Set(picks.map(x=>x.id)).size,6);
  assert.ok(picks.some(x=>x.year===1950)); assert.equal(deck.length,0);
  // All tracks recently played: reuse remains possible; no starvation.
  assert.ok(select([...all],6));
  const separate=createTimelineSelection(()=>.99);
  assert.equal(separate([...all],6).id,first.id);
});

test('ten-song years support consecutive full matches with fresh tracks and broad year diversity',()=>{
  let seed=123456;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
  const all=Array.from({length:770},(_,i)=>({id:String(i),year:1950+Math.floor(i/10),audio:'local'}));
  const select=createTimelineSelection(random);
  const seen=new Set();
  for(let match=0;match<3;match++){
    const deck=[...all], songs=Array.from({length:33},()=>select(deck,66));
    assert.equal(new Set(songs.map(s=>s.id)).size,33);
    assert.ok(new Set(songs.map(s=>s.year)).size>=20);
    assert.ok(songs.every(s=>!seen.has(s.id)));
    songs.forEach(s=>seen.add(s.id));
  }
});
