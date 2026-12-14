import { expect, it } from 'vitest';
import { roadSnap } from './road-snap';
import { findRoute, type Campus, type Point } from './model';

it('snaps road branches to the middle of a road and to outdoor points', () => {
  const gate: Point = { id: 'gate', name: 'Gate', kind: 'campus-gate', floorId: null, buildingId: null, coordinates: [78, 10] };
  const entry: Point = { id: 'entry', name: 'Entry', kind: 'building-entrance', floorId: null, buildingId: 'b', coordinates: [78.00005, 10.00004] };
  const data: Campus = { buildings: [], floors: [], points: [gate, entry], edges: [], roads: [{ id: 'road', name: 'Main road', coordinates: [[78, 10], [78.0001, 10]] }] };
  const start = roadSnap(data, [78.00005, 10.000001])!;
  const end = roadSnap(data, [78.00005, 10.000041])!;
  expect(start.kind).toBe('road'); expect(start.name).toBe('Main road'); expect(end.coordinates).toEqual(entry.coordinates);
  expect(findRoute({ ...data, roads: [...data.roads!, { id: 'branch', name: 'Main road', coordinates: [start.coordinates, end.coordinates] }] }, gate.id, entry.id)).not.toBeNull();
  expect(roadSnap(data, [78.01, 10])).toBeNull();
});
