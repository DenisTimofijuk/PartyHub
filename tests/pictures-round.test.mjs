import assert from 'node:assert/strict';
import test from 'node:test';
import { PicturesRound } from '../dist/server/server/pictures-round.js';

const key = (startingTeam = 'red') => ({
  startingTeam,
  cells: [...Array(8).fill(startingTeam), ...Array(7).fill(startingTeam === 'red' ? 'blue' : 'red'),
    ...Array(4).fill('neutral'), 'assassin'],
});
const a = { id: 'a', nickname: 'Ada' };
const b = { id: 'b', nickname: 'Bo' };
const clue = (round, count = 2) => round.submitClue({ word: 'Ocean', count, turn: round.snapshot(0).turn });

function select(round, voter, card, now) {
  const { step, votes } = round.snapshot(now);
  return round.select(voter.id, { step, card, revision: votes.find(v => v.id === voter.id).revision }, now);
}

function commitOne(round, card) {
  round.setOperatives([a]);
  assert.equal(select(round, a, card, 0), undefined);
  assert.equal(round.commitDue(3000), true);
  assert.equal(round.commitDue(3001), false);
  return round.snapshot(3000);
}

test('consensus is unanimous, cancellable, identity-based and versioned for each guess', () => {
  const round = new PicturesRound(key());
  round.setOperatives([a, b]);
  assert.match(select(round, a, 1, 0), /no longer current/);
  for (const [word, count] of [['two words', 1], ['12', 1], ['Ocean', 0], ['Ocean', 9], ['Ocean', 1.5], [null, 1]]) {
    assert.match(round.submitClue({ word, count, turn: 1 }), /one word/);
  }
  assert.equal(clue(round), undefined);
  assert.match(clue(round), /not waiting/);
  const old = { card: 1, step: round.snapshot(0).step, revision: 0 };
  assert.equal(round.select(a.id, old, 0), undefined);
  assert.match(round.select(a.id, old, 10), /no longer current/);
  assert.equal(select(round, b, 2, 50), undefined);
  assert.equal(round.deadline, null);
  assert.equal(select(round, b, 1, 100), undefined);
  assert.equal(round.deadline, 3100);
  assert.deepEqual([100, 1100, 2100].map(now => round.snapshot(now).countdown.seconds), [3, 2, 1]);

  assert.equal(round.setOperatives([b, a]), false);
  assert.equal(round.deadline, 3100);
  assert.equal(select(round, a, 1, 200), undefined); // same card toggles off
  assert.equal(round.deadline, null);
  assert.equal(round.commitDue(3100), false);
  assert.equal(select(round, a, 1, 3200), undefined);
  assert.equal(round.deadline, 6200);
  assert.equal(round.setOperatives([b]), true);
  assert.equal(round.commitDue(6200), false);
  assert.ok(round.snapshot(6200).votes.every(vote => vote.card === null));
  assert.equal(select(round, b, 1, 6300), undefined); // one connected player can agree
  assert.equal(round.setOperatives([a, b]), true);
  assert.equal(round.commitDue(9300), false);
  assert.equal(round.setOperatives([]), true);
  assert.equal(round.commitDue(9600), false);
  round.setOperatives([a]);

  assert.equal(select(round, a, 1, 9700), undefined);
  assert.equal(round.commitDue(12699), false);
  assert.equal(round.commitDue(12700), true);
  assert.equal(round.commitDue(12701), false);
  assert.deepEqual(round.snapshot(12701).revealed, [{ card: 1, role: 'red' }]);
  assert.match(round.select(a.id, old, 12800), /no longer current/);
  assert.match(select(round, a, 1, 12800), /unrevealed/);
  assert.match(select(round, a, 21, 12800), /unrevealed/);
  assert.equal(round.snapshot(12800).guessesLeft, 2);
});

test('standard clue allowance, neutral, opponent and assassin rule transitions', () => {
  const round = new PicturesRound(key());
  assert.equal(round.snapshot(0).activeTeam, 'red');
  assert.equal(clue(round, 1), undefined);
  assert.equal(commitOne(round, 1).guessesLeft, 1);
  let state = commitOne(round, 2);
  assert.equal(state.activeTeam, 'blue');
  assert.equal(state.stage, 'clue');
  assert.equal(state.clue, null);
  assert.match(round.submitClue({ word: 'Bridge', count: 2, turn: 1 }), /not waiting/);
  assert.equal(clue(round), undefined);
  state = commitOne(round, 16);
  assert.deepEqual(state.revealed.at(-1), { card: 16, role: 'neutral' });
  assert.equal(state.activeTeam, 'red');
  assert.equal(clue(round), undefined);
  state = commitOne(round, 9);
  assert.deepEqual(state.revealed.at(-1), { card: 9, role: 'blue' });
  assert.equal(state.activeTeam, 'blue');
  assert.equal(clue(round), undefined);
  state = commitOne(round, 20);
  assert.equal(state.stage, 'finished');
  assert.equal(state.winner, 'red');
  assert.match(clue(round), /not waiting/);
  assert.match(round.select(a.id, { card: 3, step: state.step, revision: 0 }, 4000), /no longer current/);
  assert.equal(round.setOperatives([b]), false);
  assert.deepEqual(round.snapshot(4000), state);
  assert.equal(round.commitDue(10000), false);
});

test('either team wins on its last agent before another guess or turn switch', () => {
  const own = new PicturesRound(key());
  assert.equal(clue(own, 8), undefined);
  for (let card = 1; card <= 8; card++) commitOne(own, card);
  assert.equal(own.snapshot(3000).winner, 'red');
  assert.equal(own.snapshot(3000).turn, 1);

  const opponent = new PicturesRound(key('blue'));
  assert.equal(opponent.snapshot(0).activeTeam, 'blue');
  assert.equal(clue(opponent, 7), undefined);
  for (let card = 1; card <= 7; card++) commitOne(opponent, card);
  assert.equal(commitOne(opponent, 16).activeTeam, 'red');
  assert.equal(clue(opponent, 1), undefined);
  const state = commitOne(opponent, 8);
  assert.equal(state.activeTeam, 'red');
  assert.equal(state.turn, 2);
  assert.equal(state.winner, 'blue');
  assert.equal(state.stage, 'finished');
});
