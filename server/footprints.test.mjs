import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFootprints, parseRoadSegments, validateBounds } from './footprints.mjs';

test('imports only identified road lines, preserving their names and coordinates', () => {
  const line = { type: 'LineString', coordinates: [[78, 10], [78.01, 10.01]] };
  const roads = parseRoadSegments({ type: 'FeatureCollection', features: [
    { id: 'road-1', properties: { subtype: 'road', names: { primary: 'Main Road' } }, geometry: line },
    { id: 'rail-1', properties: { subtype: 'rail' }, geometry: line },
    { properties: { subtype: 'road' }, geometry: line },
  ] });
  assert.deepEqual(roads, [{ sourceId: 'road-1', name: 'Main Road', geometry: line }]);
});

test('limits footprint lookup to a valid campus-sized area', () => {
  assert.deepEqual(validateBounds([78.7, 10.9, 78.71, 10.91]), [78.7, 10.9, 78.71, 10.91]);
  assert.throws(() => validateBounds([0, 0, 1, 1]));
  assert.throws(() => validateBounds([0, 0, NaN, 1]));
});
test('imports simple footprints while reporting unsupported geometry', () => {
  const result = parseFootprints({ type: 'FeatureCollection', features: [
    { id: 'one', properties: { height: 15, names: { primary: 'Lab' } }, geometry: { type: 'Polygon', coordinates: [[[78, 10], [78.1, 10], [78, 10.1], [78, 10]]] } },
    { properties: {}, geometry: { type: 'MultiPolygon', coordinates: [] } },
  ] });
  assert.equal(result.candidates.length, 1);
  assert.equal(result.candidates[0].name, 'Lab');
  assert.equal(result.candidates[0].height, 15);
  assert.equal(result.skipped, 1);
});
test('preserves courtyards and separate parts when importing', () => {
  const ring = [[78, 10], [78.01, 10], [78.01, 10.01], [78, 10.01], [78, 10]];
  const hole = [[78.002, 10.002], [78.002, 10.004], [78.004, 10.004], [78.004, 10.002], [78.002, 10.002]];
  const separate = [[78.02, 10], [78.03, 10], [78.03, 10.01], [78.02, 10.01], [78.02, 10]];
  const geometry = { type: 'MultiPolygon', coordinates: [[ring, hole], [separate]] };
  const result = parseFootprints({ type: 'FeatureCollection', features: [{ properties: {}, geometry }] });
  assert.equal(result.skipped, 0);
  assert.deepEqual(result.candidates[0].geometry, geometry);
});
