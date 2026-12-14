import { expect, it } from 'vitest';
import { mirroredEntrances } from './entrance-mirrors';
import { findRoute, type Campus, type Point } from './model';

it('shows a single outdoor doorway on the ground floor and routes through it', () => {
  const outside: Point = { id: 'door', name: 'Main entrance', kind: 'building-entrance', buildingId: 'b', floorId: null, entranceRole: 'main', coordinates: [78,10] };
  const lift: Point = { id: 'lift', name: 'Lift', kind: 'elevator', buildingId: 'b', floorId: 'f', coordinates: [78.00004,10] };
  const campus: Campus = { buildings: [], floors: [{ id: 'f', buildingId: 'b', level: 0, name: 'Ground' }], points: [outside, lift], edges: [], elements: [{ id: 'hall', name: 'Hall', kind: 'corridor', buildingId: 'b', floorId: 'f', coordinates: [outside.coordinates, lift.coordinates] }] };
  const mirror = mirroredEntrances(campus);
  expect(mirror).toHaveLength(1); expect(mirror[0].inside.floorId).toBe('f');
  expect(findRoute(campus, outside.id, lift.id)?.map(p => p.id)).toContain('mirror:door');
  expect(mirroredEntrances({ ...campus, points: [...campus.points, { ...outside, id: 'inside', floorId: 'f' }] })).toHaveLength(0);
  expect(mirroredEntrances({ ...campus, floors: [{ ...campus.floors[0], level: 1 }] })).toHaveLength(0);
});
