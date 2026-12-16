import assert from 'node:assert/strict';
import test from 'node:test';
import { PicturesRound } from '../../dist/server/games/codenames-pictures/server/pictures-round.js';

const key = (startingTeam = 'red') => ({
  startingTeam,
  cells: [...Array(8).fill(startingTeam), ...Array(7).fill(startingTeam === 'red' ? 'blue' : 'red'),
    ...Array(4).fill('neutral'), 'assassin'],
});
const a = { id: 'a', nickname: 'Ada' };
const b = { id: 'b', nickname: 'Bo' };
const clue = (round, count = 2) => {
  const { turn, roundId } = round.snapshot(0);
  return round.submitClue({ word: 'Ocean', count, roundId, turn });
};

function select(round, voter, card, now) {
  const { step, votes, roundId } = round.snapshot(now);
  return round.select(voter.id, { step, roundId, choice: card, revision: votes.find(v => v.id === voter.id).revision }, now);
}

function commitOne(round, card) {
  round.setOperatives([a]);
  assert.equal(select(round, a, card, 0), undefined);
  assert.equal(round.commitDue(3000), true);
  assert.equal(round.commitDue(3001), false);
  return round.snapshot(3000);
}

test('consensus is unanimous, cancellable, identity-based and versioned for each guess', () => {
  const round = new PicturesRound(key(), 1);
  round.setOperatives([a, b]);
  assert.match(select(round, a, 1, 0), /no longer current/);
  for (const [word, count] of [['two words', 1], ['12', 1], ['Ocean', 0], ['Ocean', 9], ['Ocean', 1.5], [null, 1]]) {
    assert.match(round.submitClue({ roundId: 1, word, count, turn: 1 }), /one word/);
  }
  assert.equal(clue(round), undefined);
  assert.match(clue(round), /not waiting/);
  const old = { roundId: 1, choice: 1, step: round.snapshot(0).step, revision: 0 };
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
  assert.ok(round.snapshot(6200).votes.every(vote => vote.choice === null));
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
  const round = new PicturesRound(key(), 1);
  assert.equal(round.snapshot(0).activeTeam, 'red');
  assert.deepEqual(round.snapshot(0).remainingAgents, { red: 8, blue: 7 });
  assert.equal(clue(round, 1), undefined);
  assert.equal(commitOne(round, 1).guessesLeft, 1);
  let state = commitOne(round, 2);
  assert.equal(state.activeTeam, 'blue');
  assert.equal(state.stage, 'clue');
  assert.equal(state.clue, null);
  assert.match(round.submitClue({ roundId: 1, word: 'Bridge', count: 2, turn: 1 }), /not waiting/);
  assert.equal(clue(round), undefined);
  state = commitOne(round, 16);
  assert.deepEqual(state.revealed.at(-1), { card: 16, role: 'neutral' });
  assert.equal(state.activeTeam, 'red');
  assert.deepEqual(state.remainingAgents, { red: 6, blue: 7 });
  assert.equal(clue(round), undefined);
  state = commitOne(round, 9);
  assert.deepEqual(state.revealed.at(-1), { card: 9, role: 'blue' });
  assert.deepEqual(state.remainingAgents, { red: 6, blue: 6 });
  assert.equal(state.activeTeam, 'blue');
  assert.equal(clue(round), undefined);
  state = commitOne(round, 20);
  assert.equal(state.stage, 'finished');
  assert.deepEqual(state.result, { winner: 'red', reason: 'assassin' });
  assert.deepEqual(state.remainingAgents, { red: 6, blue: 6 });
  assert.equal(state.guessesLeft, 0);
  assert.equal(state.canEndTurn, false);
  assert.match(clue(round), /not waiting/);
  assert.match(round.select(a.id, { roundId: 1, choice: 'end-turn', step: state.step, revision: 0 }, 4000), /no longer current/);
  assert.equal(round.setOperatives([b]), false);
  assert.deepEqual(round.snapshot(4000), state);
  assert.equal(round.commitDue(10000), false);
});

test('either team wins on its last agent before another guess or turn switch', () => {
  const own = new PicturesRound(key(), 1);
  assert.equal(clue(own, 8), undefined);
  for (let card = 1; card <= 8; card++) commitOne(own, card);
  assert.deepEqual(own.snapshot(3000).result, { winner: 'red', reason: 'agents' });
  assert.equal(own.snapshot(3000).turn, 1);

  const opponent = new PicturesRound(key('blue'), 1);
  assert.equal(opponent.snapshot(0).activeTeam, 'blue');
  assert.equal(clue(opponent, 7), undefined);
  for (let card = 1; card <= 7; card++) commitOne(opponent, card);
  assert.equal(commitOne(opponent, 16).activeTeam, 'red');
  assert.equal(clue(opponent, 1), undefined);
  const state = commitOne(opponent, 8);
  assert.equal(state.activeTeam, 'red');
  assert.equal(state.turn, 2);
  assert.deepEqual(state.result, { winner: 'blue', reason: 'agents' });
  assert.deepEqual(state.remainingAgents, { red: 7, blue: 0 });
  assert.equal(state.stage, 'finished');
});

test('voluntary end-turn requires a committed guess and uses the same cancellable consensus', () => {
  const round = new PicturesRound(key(), 1);
  const end = 'end-turn';
  round.setOperatives([a, b]);
  assert.match(select(round, a, end, 0), /no longer current/);
  assert.equal(clue(round, 2), undefined);
  assert.equal(round.snapshot(0).canEndTurn, false);
  assert.match(select(round, a, end, 0), /at least one guess/);
  select(round, a, 1, 0);
  select(round, b, 1, 0);
  assert.match(select(round, a, end, 2000), /at least one guess/);
  assert.equal(round.commitDue(3000), true);
  const first = round.snapshot(3000);
  assert.equal(first.canEndTurn, true);
  assert.equal(first.guessesLeft, 2);

  select(round, a, end, 3100);
  select(round, b, 2, 3100);
  assert.equal(round.deadline, null);
  select(round, b, end, 3200);
  assert.deepEqual(round.snapshot(3200).countdown, { choice: end, seconds: 3 });
  select(round, a, 3, 3300);
  assert.equal(round.commitDue(6200), false);
  select(round, a, end, 6300);
  select(round, b, end, 6400); // deselect
  assert.equal(round.deadline, null);
  select(round, b, end, 6500);
  assert.equal(round.commitDue(9499), false);
  const stale = round.snapshot(9499);
  assert.equal(round.commitDue(9500), true);
  assert.equal(round.commitDue(9501), false);
  const next = round.snapshot(9501);
  assert.equal(next.turn, first.turn + 1);
  assert.equal(next.activeTeam, 'blue');
  assert.equal(next.stage, 'clue');
  assert.equal(next.clue, null);
  assert.equal(next.guessesLeft, 0);
  assert.equal(next.canEndTurn, false);
  assert.deepEqual(next.revealed, first.revealed);
  assert.deepEqual(next.remainingAgents, first.remainingAgents);
  assert.equal(next.countdown, null);
  assert.deepEqual(next.votes, []);
  round.setOperatives([b]);
  assert.equal(clue(round), undefined);
  assert.match(round.select(b.id, { roundId: 1, choice: end, step: stale.step, revision: 1 }, 9502), /no longer current/);
  assert.match(select(round, b, end, 9502), /at least one guess/);
});
