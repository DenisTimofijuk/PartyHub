import assert from 'node:assert/strict';
import test from 'node:test';
import { createTurnHaptics } from '../../src/client/turn-haptics.ts';

function mockBrowser(t) {
  const page = { visibilityState: 'visible' };
  const buzz = t.mock.fn();
  const phone = { userActivation: { hasBeenActive: true }, vibrate: buzz };
  Object.defineProperty(globalThis, 'document', { value: page, configurable: true });
  t.after(() => { delete globalThis.document; });
  t.mock.getter(globalThis, 'navigator', () => phone);
  return { page, phone, buzz };
}

test('turn vibration is once per new actionable phase and never on the first snapshot after a reset', t => {
  const { buzz } = mockBrowser(t);
  const haptics = createTurnHaptics();
  haptics.update('lobby', false);
  haptics.update('1:clue', true);
  haptics.update('1:clue', true);
  haptics.update('1:guess', false);
  haptics.update('2:clue', false);
  haptics.update('2:guess', true);
  haptics.reset();
  haptics.update('2:guess', true);
  assert.deepEqual(buzz.mock.calls.map(call => call.arguments), [[80], [80]]);
});

test('hidden, unactivated and unsupported pages do not vibrate or retry the same phase', t => {
  const { page, phone, buzz } = mockBrowser(t);
  const haptics = createTurnHaptics();
  haptics.update('lobby', false);
  page.visibilityState = 'hidden';
  haptics.update('1', true);
  page.visibilityState = 'visible';
  haptics.update('1', true);
  phone.userActivation.hasBeenActive = false;
  haptics.update('2', true);
  phone.userActivation.hasBeenActive = true;
  haptics.update('2', true);
  delete phone.vibrate;
  haptics.update('3', true);
  assert.equal(buzz.mock.callCount(), 0);
});
