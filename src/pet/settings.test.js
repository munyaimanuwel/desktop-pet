const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { normalize, persist, load, publicView } = require('./settings');

test('normalize fills defaults and clamps name', () => {
  const s = normalize({ name: '  Maple  ', speech: 'loud', roam: false });
  assert.strictEqual(s.name, 'Maple');
  assert.strictEqual(s.speech, 'normal');
  assert.strictEqual(s.roam, false);
  assert.strictEqual(s.alwaysOnTop, true);
  assert.strictEqual(s.clickThrough, true);
});

test('normalize respects clickThrough false', () => {
  const s = normalize({ clickThrough: false });
  assert.strictEqual(s.clickThrough, false);
});

test('publicView hides the api key and exposes clickThrough', () => {
  const view = publicView({ ...normalize({ apiKey: 'secret', clickThrough: false }) });
  assert.strictEqual(view.hasApiKey, true);
  assert.strictEqual(view.apiKey, undefined);
  assert.strictEqual(view.clickThrough, false);
});

test('persist then load round-trips', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pet-set-'));
  persist(dir, { name: 'Bean', roam: false, speech: 'quiet', clickThrough: false });
  const s = load(dir);
  assert.strictEqual(s.name, 'Bean');
  assert.strictEqual(s.speech, 'quiet');
  assert.strictEqual(s.roam, false);
  assert.strictEqual(s.clickThrough, false);
});

test('lastBounds defaults to null and survives a round-trip', () => {
  assert.strictEqual(normalize({}).lastBounds, null);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pet-set-'));
  persist(dir, { lastBounds: { x: 120, y: 640 } });
  assert.deepStrictEqual(load(dir).lastBounds, { x: 120, y: 640 });
});

test('lastBounds garbage normalizes to null and stays out of publicView', () => {
  assert.strictEqual(normalize({ lastBounds: 'nope' }).lastBounds, null);
  assert.strictEqual(normalize({ lastBounds: { x: 'a', y: 1 } }).lastBounds, null);
  const view = publicView(normalize({ lastBounds: { x: 10, y: 20 } }));
  assert.strictEqual(view.lastBounds, undefined);
});

test('autoUpdate defaults on and can be turned off', () => {
  assert.strictEqual(normalize({}).autoUpdate, true);
  assert.strictEqual(normalize({ autoUpdate: false }).autoUpdate, false);
  assert.strictEqual(publicView(normalize({ autoUpdate: false })).autoUpdate, false);
});

test('persist and load encrypt apiKey with codec and leave no .tmp files', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pet-set-enc-'));
  const codec = {
    encrypt: (plain) => Buffer.from(plain, 'utf8').toString('base64'),
    decrypt: (encoded) => Buffer.from(encoded, 'base64').toString('utf8'),
  };
  const sampleKey = 'xai-mock-key';
  persist(dir, { name: 'Pip', apiKey: sampleKey }, { codec });

  const files = fs.readdirSync(dir);
  assert.ok(files.includes('settings.json'));
  assert.ok(!files.some((f) => f.endsWith('.tmp')), `unexpected tmp file in ${files.join(', ')}`);

  const raw = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'));
  assert.strictEqual(raw.apiKey, undefined);
  assert.ok(typeof raw.apiKeyEncrypted === 'string' && raw.apiKeyEncrypted.length > 0);
  assert.ok(!JSON.stringify(raw).includes(sampleKey));

  const loaded = load(dir, { codec });
  assert.strictEqual(loaded.apiKey, sampleKey);
});
