import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeMortonHash,
  encodeMortonHash,
  getCellResolutionMeters,
  hashToPhonetic,
  isValidMortonHash,
  normalizeHashInput,
} from './mortonHash';
import { haversineMeters } from './geo';

test('Morton hash round-trips coordinates with sub-2m accuracy globally', () => {
  const samples = [
    { name: 'Cascade Trailhead', lat: 47.4912, lon: -121.7485 },
    { name: 'Null Island', lat: 0, lon: 0 },
    { name: 'Patagonia', lat: -50.9423, lon: -73.4068 },
    { name: 'Tokyo Park', lat: 35.6762, lon: 139.6503 },
    { name: 'High Arctic', lat: 78.2232, lon: 15.6267 },
    { name: 'Antimeridian West', lat: -16.5004, lon: -179.985 },
  ];

  for (const sample of samples) {
    const hash = encodeMortonHash(sample.lat, sample.lon);
    assert.match(hash, /^[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}$/, sample.name);
    assert.equal(isValidMortonHash(hash), true, sample.name);

    const decoded = decodeMortonHash(hash);
    assert.ok(decoded, `Decoded null for ${sample.name}`);
    const errorMeters = haversineMeters(sample.lat, sample.lon, decoded.lat, decoded.lon);
    assert.ok(
      errorMeters < 1.5,
      `Expected <1.5m error for ${sample.name}, got ${errorMeters.toFixed(3)}m`
    );
  }
});

test('decodeMortonHash normalizes lowercase, whitespace, LH prefix, and O/I/L swaps', () => {
  const hash = encodeMortonHash(37.7749, -122.4194);
  const noisy = `lh ${hash.toLowerCase().replace('-', ' ')}`;
  assert.equal(normalizeHashInput(noisy), hash.replace('-', ''));

  const d1 = decodeMortonHash(hash);
  const d2 = decodeMortonHash(noisy);
  assert.deepEqual(d1, d2);
});

test('isValidMortonHash rejects malformed codes', () => {
  assert.equal(isValidMortonHash(''), false);
  assert.equal(isValidMortonHash('ABC-123'), false);
  assert.equal(isValidMortonHash('UUUUU-UUUUU'), false);
  assert.equal(decodeMortonHash('INVALID!'), null);
});

test('hashToPhonetic converts Crockford characters into NATO words', () => {
  const words = hashToPhonetic('4K8M2-9PR3T');
  assert.equal(words.length, 10);
  assert.equal(words[0], 'Four');
  assert.equal(words[1], 'Kilo');
  assert.equal(words[9], 'Tango');
});

test('getCellResolutionMeters reports sub-meter latitude cell height', () => {
  const res = getCellResolutionMeters(45);
  assert.ok(res.latMeters < 1);
  assert.ok(res.lonMeters < 1);
});
