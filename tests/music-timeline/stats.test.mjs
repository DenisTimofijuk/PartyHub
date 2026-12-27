import assert from 'node:assert/strict';
import test from 'node:test';
import { placementDistance, summarizeTimeline } from '../../dist/server/games/music-timeline/server/timeline-stats.js';

test('year distance honors open and equal boundaries',()=>{
  const cards=[{year:1970},{year:1980},{year:1980}];
  assert.equal(placementDistance(cards,2000,0),30);
  assert.equal(placementDistance(cards,1950,3),30);
  assert.equal(placementDistance(cards,1975,1),0);
  assert.equal(placementDistance(cards,1980,2),0);
  assert.equal(placementDistance(cards,1975,2),5);
});
test('awards skip absent categories, share ties, count timeouts and bound award count',()=>{
  const a=(playerId,outcome,seconds,yearsOff=null)=>({playerId,outcome,seconds,yearsOff});
  const result=summarizeTimeline(['a','b','c'],[a('a','wrong',12,25),a('a','correct',2),a('a','correct',3),a('b','timeout',90),a('b','correct',2),a('b','wrong',8,3)]);
  assert.deepEqual(result.scores,[{id:'a',correct:2,wrong:1,timeout:0},{id:'b',correct:1,wrong:1,timeout:1},{id:'c',correct:0,wrong:0,timeout:0}]);
  assert.deepEqual(result.awards.find(x=>x.kind==='fastest'),{kind:'fastest',value:2,playerIds:['a','b']});
  assert.deepEqual(result.awards.find(x=>x.kind==='furthest'),{kind:'furthest',value:25,playerIds:['a']});
  assert.deepEqual(result.awards.find(x=>x.kind==='closest'),{kind:'closest',value:3,playerIds:['b']});
  assert.deepEqual(result.awards.find(x=>x.kind==='quickMiss'),{kind:'quickMiss',value:8,playerIds:['b']});
  assert.equal(result.awards.some(x=>x.kind==='streak'),false);
  assert.deepEqual(result.awards.find(x=>x.kind==='thinking'),{kind:'thinking',value:100,playerIds:['b']});
  assert.equal(result.awards.length,6);
  assert.deepEqual(summarizeTimeline(['a'],[]).awards,[]);
  assert.equal(summarizeTimeline(['a'],[a('a','timeout',90)]).awards.some(x=>x.kind==='furthest'||x.kind==='quickMiss'),false);
});
