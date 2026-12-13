import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { validateCampus } from './validation.mjs';

const make = () => {
  const building = randomUUID(), floor = randomUUID(), outside = randomUUID(), inside = randomUUID(), door = randomUUID();
  return { buildings: [{ id: building, name: 'Admin', height: 12, footprint: [[78,10], [78.01,10], [78,10.01]] }],
    floors: [{ id: floor, buildingId: building, name: 'Ground', level: 0 }],
    points: [
      { id: outside, buildingId: building, floorId: null, name: 'Entrance outside', kind: 'building-entrance', coordinates: [78,10] },
      { id: inside, buildingId: building, floorId: floor, name: 'Entrance inside', kind: 'building-entrance', coordinates: [78,10] },
      { id: door, buildingId: building, floorId: floor, name: 'Lab door', kind: 'room-door', coordinates: [78,10] },
    ], edges: [{ id: randomUUID(), from: outside, to: inside, accessible: true }] };
};
test('accepts an explicitly connected building entrance', () => assert.doesNotThrow(() => validateCampus(make())));
test('rejects a room door as an outdoor entrance', () => { const data = make(); data.edges[0].to = data.points[2].id; assert.throws(() => validateCampus(data), /building entrance/); });
test('rejects paths with missing endpoints', () => { const data = make(); data.edges[0].to = randomUUID(); assert.throws(() => validateCampus(data), /connection/); });
test('rejects a floor belonging to another building', () => { const data = make(); data.points[1].buildingId = randomUUID(); assert.throws(() => validateCampus(data), /building/); });
test('accepts a fresh empty campus', () => assert.doesNotThrow(() => validateCampus({ buildings: [], floors: [], points: [], edges: [] })));
test('validates optional floor counts', () => {
  const data = make();
  data.buildings[0].floorCount = 3;
  assert.doesNotThrow(() => validateCampus(data));
  for (const value of [0, -1, 1.5, 201]) {
    data.buildings[0].floorCount = value;
    assert.throws(() => validateCampus(data), /building/i);
  }
});
test('floor layouts must belong to the correct building and floor', () => {
  const data = make();
  data.elements = [{ id: randomUUID(), buildingId: data.buildings[0].id, floorId: data.floors[0].id, name: 'Lab', kind: 'room', coordinates: [[78,10], [78.001,10], [78,10.001]] }];
  assert.doesNotThrow(() => validateCampus(data));
  data.elements[0].buildingId = randomUUID();
  assert.throws(() => validateCampus(data), /floor element/i);
});
test('floor reference requires a valid image and noncrossing corners', () => {
  const data = make();
  data.floors[0].plan = { image: 'data:image/png;base64,iVBORw0KGgo=', corners: [[78,10.01], [78.01,10.01], [78.01,10], [78,10]] };
  assert.doesNotThrow(() => validateCampus(data));
  data.floors[0].plan.corners = [[78,10.01], [78.01,10], [78.01,10.01], [78,10]];
  assert.throws(() => validateCampus(data), /floor-plan/);
});
test('campus gates are outdoor points with a separate main or side role', () => {
  const data = make();
  data.points.push({ id: randomUUID(), name: 'Main gate', buildingId: null, floorId: null, kind: 'campus-gate', entranceRole: 'main', coordinates: [78,10] });
  assert.doesNotThrow(() => validateCampus(data));
  data.points.at(-1).buildingId = data.buildings[0].id;
  assert.throws(() => validateCampus(data), /campus gate/i);
});
