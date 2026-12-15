const assert = require('node:assert/strict');

function add(a, b) {
  return a + b;
}

assert.strictEqual(add(2, 3), 5);
console.log('Capability test passed.');
