import assert from 'node:assert/strict';
import test from 'node:test';
import { generatePictureKey } from '../../dist/server/games/codenames-pictures/server/pictures-key.js';

test('both starting teams get 8 of 20 cards, and each shuffle draw uses the remaining range', () => {
  for (const [index, startingTeam] of ['red', 'blue'].entries()) {
    const bounds = [];
    const key = generatePictureKey(upper => {
      bounds.push(upper);
      if (bounds.length === 1) return index;
      return upper === 20 ? 0 : upper - 1; // Move the assassin to position 01.
    });
    assert.equal(key.startingTeam, startingTeam);
    assert.deepEqual(bounds, [2, ...Array.from({ length: 19 }, (_, i) => 20 - i)]);
    assert.equal(key.cells.length, 20);
    assert.equal(key.cells.filter(cell => cell === startingTeam).length, 8);
    assert.equal(key.cells.filter(cell => cell === (startingTeam === 'red' ? 'blue' : 'red')).length, 7);
    assert.equal(key.cells.filter(cell => cell === 'neutral').length, 4);
    assert.equal(key.cells.filter(cell => cell === 'assassin').length, 1);
    assert.equal(key.cells[0], 'assassin');
    assert.equal(key.cells[19], startingTeam);
  }
});
