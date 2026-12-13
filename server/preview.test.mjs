import test from 'node:test';
import assert from 'node:assert/strict';
import { previewArea } from './preview.mjs';

test('nearby map positions share a bounded preview area', () => {
  const a = previewArea(78.739, 10.93);
  assert.equal(a.bounds.length, 4);
  assert.ok(a.bounds[2] - a.bounds[0] < 0.01);
  assert.equal(a.key, previewArea(78.73901, 10.93001).key);
});
test('invalid or extreme map positions do not launch a footprint lookup', () => {
  assert.throws(() => previewArea(NaN, 10));
  assert.throws(() => previewArea(180, 90));
});
