const test = require('node:test');
const assert = require('node:assert/strict');
const { ESC, NACHLAUF_MS, STRG_RECHTS, createEigene, deuten } = require('./eingabe');

test('Esc stops at any moment, also while the bot clicks, types or presses another key', () => {
  for (const eigene of [null, { befehl: 'klicken' }, { befehl: 'tippen' }, { befehl: 'scrollen' }, { befehl: 'taste', tasten: [17, 83] }]) {
    assert.equal(deuten({ art: 'taste', code: ESC }, eigene), 'stopp');
  }
  assert.equal(deuten({ art: 'taste', code: ESC }, { befehl: 'taste', tasten: [27] }), null);
});

test('the person takes over with a click, a key or the wheel, also while the bot types', () => {
  for (const eigene of [null, { befehl: 'tippen' }]) {
    assert.equal(deuten({ art: 'maus' }, eigene), 'eingriff');
    assert.equal(deuten({ art: 'rad' }, eigene), 'eingriff');
    assert.equal(deuten({ art: 'taste', code: 0x1e }, eigene), 'eingriff');
  }
});

test('input of our own is not the person', () => {
  assert.equal(deuten({ art: 'maus' }, { befehl: 'klicken' }), null);
  assert.equal(deuten({ art: 'rad' }, { befehl: 'scrollen' }), null);
  assert.equal(deuten({ art: 'taste', code: 0x1c }, { befehl: 'taste', tasten: [13] }), null);
  assert.equal(deuten({ art: 'taste', code: 0 }, null), null); // Unicode packets, whenever they arrive
});

test('the dictation key is not a take-over', () => {
  assert.equal(deuten({ art: 'taste', code: STRG_RECHTS }, null), null);
  assert.equal(deuten({ art: 'taste', code: 0x2a }, null), null); // Shift with it: words for the bot
  assert.equal(deuten({ art: 'taste', code: 0x36 }, null), null);
});

test('own input counts a moment longer, then no more', () => {
  let t = 1000;
  const e = createEigene(() => t);
  assert.equal(e.jetzt, null);
  e.setzen({ befehl: 'klicken' });
  assert.equal(e.jetzt.befehl, 'klicken');
  e.setzen(null);
  t += NACHLAUF_MS - 1;
  assert.equal(e.jetzt.befehl, 'klicken');
  t += 1;
  assert.equal(e.jetzt, null);
});
