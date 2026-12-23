import assert from 'node:assert/strict';
import test from 'node:test';
import { createDeadlineWarning } from '../../src/games/sound-sabotage/client/deadline-warning.ts';

test('same last-five-second warning for every unfinished contributor, at most once per round', () => {
  let calls = 0;
  let supported = true;
  const warning = createDeadlineWarning(() => { calls++; return supported; });
  warning.update(1, 6, true);
  warning.update(1, 5, false);
  warning.update(1, 0, true);
  assert.equal(calls, 0);
  warning.update(1, 5, true);
  warning.update(1, 4, true);
  assert.equal(calls, 1);
  warning.update(2, 5, true);
  assert.equal(calls, 2);
  supported = false;
  warning.update(3, 5, true);
  supported = true;
  warning.update(3, 4, true);
  warning.update(3, 1, true);
  assert.equal(calls, 4);
});
