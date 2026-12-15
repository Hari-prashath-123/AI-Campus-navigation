import { expect, it } from 'vitest';
import { roadSnap } from './road-snap';
import { findRoute, findRouteOptions, type Campus, type Point } from './model';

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

it('connects outdoor-area access points to their nearest road and chooses the shortest reachable one', () => {
  const gate: Point = { id: 'gate', name: 'Gate', kind: 'campus-gate', floorId: null, buildingId: null, coordinates: [78, 10] };
  const access = (id: string, coordinates: [number, number]): Point => ({ id, name: 'Ground', kind: 'waypoint', floorId: null, buildingId: null, coordinates });
  const data: Campus = { buildings: [], floors: [], points: [gate, access('near', [78.0002, 10.00012]), access('far', [78.0009, 10.00012]), { ...access('ordinary', [78.0003, 10.00012]), name: 'Other point' }], edges: [], roads: [{ id: 'road', name: 'Road', coordinates: [[78, 10], [78.001, 10]] }], areas: [{ id:'area', name:'Ground', kind:'playground', coordinates:[[78,10],[78.001,10],[78,10.001]] }] };
  expect(findRouteOptions(data, ['gate', 'area:area'])[0]?.map(p => p.id)).toContain('near');
  expect(findRouteOptions(data, ['area:area', 'gate'])[0]?.map(p => p.id)).toContain('near');
  expect(findRoute(data, 'gate', 'ordinary')).toBeNull();
  expect(findRouteOptions(data, ['gate', 'area:area'], true)).toHaveLength(0);
  expect(findRouteOptions({ ...data, roads: [] }, ['gate', 'area:area'])).toHaveLength(0);
});

it('measures the gap to a road without selecting the access point itself', () => {
  const gate: Point = { id: 'gate', name: 'Ground', kind: 'waypoint', floorId: null, buildingId: null, coordinates: [78.00005, 10.00012] };
  const data: Campus = { buildings: [], floors: [], points: [gate], edges: [], roads: [{ id: 'road', name: 'Road', coordinates: [[78, 10], [78.0001, 10]] }] };
  expect(roadSnap(data, gate.coordinates)?.distance).toBe(0);
  expect(roadSnap(data, gate.coordinates, Infinity, false)?.distance).toBeGreaterThan(13);
  expect(roadSnap({ ...data, roads: [] }, gate.coordinates, Infinity, false)).toBeNull();
});
