import { describe, expect, it } from 'vitest';
import { connectionError, findRoute, removeBuilding, routeFailureMessage, type Campus, type Point } from './model';

const point = (id: string, kind: Point['kind'], floorId: string | null, buildingId: string | null, x: number): Point => ({
  id, kind, floorId, buildingId, name: id, coordinates: [78.74 + x / 100000, 10.93],
});

describe('fresh navigation graph', () => {
  const gate = point('gate', 'waypoint', null, null, 0);
  const outside = point('outside entrance', 'building-entrance', null, 'admin', 1);
  const inside = point('inside entrance', 'building-entrance', 'ground', 'admin', 1);
  const corridor = point('corridor', 'waypoint', 'ground', 'admin', 2);
  const door = point('lab door', 'room-door', 'ground', 'admin', 3);
  const room = point('lab', 'destination', 'ground', 'admin', 4);
  const points = [gate, outside, inside, corridor, door, room];
  const edges = points.slice(1).map((p, i) => ({ id: String(i), from: points[i].id, to: p.id, accessible: true }));
  const campus: Campus = { buildings: [], floors: [], points, edges };

  it('routes from the gate through the building entrance and corridor to the room', () => {
    expect(findRoute(campus, 'gate', 'lab')?.map(p => p.id)).toEqual(points.map(p => p.id));
  });

  it('rejects a room door as an outside-to-floor connection', () => {
    expect(connectionError(outside, door)).toMatch(/building entrance/i);
    expect(findRoute({ ...campus, edges: [{ id: 'bad', from: outside.id, to: door.id, accessible: true }] }, outside.id, door.id)).toBeNull();
  });

  it('returns no route for disconnected components instead of fabricating one', () => {
    expect(findRoute({ ...campus, edges: edges.filter(e => e.from !== outside.id) }, 'gate', 'lab')).toBeNull();
  });

  it('respects accessibility restrictions', () => {
    const inaccessible = { ...campus, edges: edges.map((e, i) => ({ ...e, accessible: i !== 2 })) };
    expect(findRoute(inaccessible, 'gate', 'lab')).not.toBeNull();
    expect(findRoute(inaccessible, 'gate', 'lab', true)).toBeNull();
    expect(routeFailureMessage(inaccessible, 'gate', 'lab', true)).toMatch(/verified as accessible/);
  });

  it('identifies a disconnected destination rather than inventing a route', () => {
    const disconnected = { ...campus, edges: edges.filter(edge => edge.to !== room.id) };
    expect(findRoute(disconnected, 'gate', 'lab')).toBeNull();
    expect(routeFailureMessage(disconnected, 'gate', 'lab')).toMatch(/Destination “lab” is not connected to a corridor/);
  });
});

it('removes a building and its dependent floor data without removing other routes or roads', () => {
  const inside = point('inside', 'building-entrance', 'f1', 'b1', 0);
  const gate = point('gate', 'campus-gate', null, null, 1);
  const other = point('other', 'waypoint', 'f2', 'b2', 2);
  const campus: Campus = { buildings: [{ id: 'b1', name: 'One', footprint: [], height: 3 }, { id: 'b2', name: 'Two', footprint: [], height: 3 }], floors: [{ id: 'f1', buildingId: 'b1', name: 'First', level: 0 }, { id: 'f2', buildingId: 'b2', name: 'Second', level: 0 }], points: [inside, gate, other], edges: [{ id: 'removed', from: inside.id, to: gate.id, accessible: true }, { id: 'kept', from: gate.id, to: other.id, accessible: true }], roads: [{ id: 'road', name: 'Road', coordinates: [[78,10],[78.1,10.1]] }], elements: [{ id: 'room1', buildingId: 'b1', floorId: 'f1', name: 'Room', kind: 'room', coordinates: [] }, { id: 'room2', buildingId: 'b2', floorId: 'f2', name: 'Room 2', kind: 'room', coordinates: [] }] };
  const updated = removeBuilding(campus, 'b1');
  expect(updated.buildings.map(b => b.id)).toEqual(['b2']);
  expect(updated.floors.map(f => f.id)).toEqual(['f2']);
  expect(updated.points.map(p => p.id)).toEqual(['gate', 'other']);
  expect(updated.edges.map(e => e.id)).toEqual(['kept']);
  expect(updated.elements?.map(e => e.id)).toEqual(['room2']);
  expect(updated.roads).toEqual(campus.roads);
});

describe('routes derived from drawn campus roads and floor corridors', () => {
  const at = (id: string, kind: Point['kind'], floorId: string | null, buildingId: string | null, x: number, y: number): Point => ({ id, kind, floorId, buildingId, name: id, coordinates: [78 + x * 0.00001, 10 + y * 0.00001] });
  const gate = at('gate', 'campus-gate', null, null, 0, 0);
  const outside = at('outside', 'building-entrance', null, 'admin', 2, 2);
  const inside = at('inside', 'building-entrance', 'ground', 'admin', 0, 0);
  const lab = at('lab', 'destination', 'ground', 'admin', 2, 2);
  const door = at('door', 'room-door', 'ground', 'admin', 2, 2);
  const data: Campus = {
    buildings: [], floors: [], points: [gate, outside, inside, door, lab],
    roads: [{ id: 'road', name: 'Campus road', coordinates: [gate.coordinates, [78, 10.00002], outside.coordinates] }],
    elements: [{ id: 'corridor', kind: 'corridor', name: 'Hall', floorId: 'ground', buildingId: 'admin', coordinates: [inside.coordinates, [78, 10.00002], lab.coordinates] }],
    edges: [{ id: 'entrance', from: outside.id, to: inside.id, accessible: true }, { id: 'door-link', from: door.id, to: lab.id, accessible: true }],
  };
  it('follows the bends in outdoor and indoor geometry through the declared entrance', () => {
    const route = findRoute(data, gate.id, lab.id)!;
    expect(route.map(p => p.id)).toContain('outside');
    expect(route.map(p => p.id)).toContain('inside');
    expect(route.filter(p => p.id.startsWith('line:')).map(p => p.coordinates)).toContainEqual([78, 10.00002]);
    expect(route.filter(p => p.floorId === null).length).toBeGreaterThan(2);
    expect(route.filter(p => p.floorId === 'ground').length).toBeGreaterThan(2);
  });
  it('does not use a removed road, a room door as an entrance, or an unconnected line', () => {
    expect(findRoute({ ...data, roads: [] }, gate.id, lab.id)).toBeNull();
    expect(findRoute({ ...data, points: data.points.map(p => p.id === 'inside' ? { ...p, kind: 'room-door' } : p) }, gate.id, lab.id)).toBeNull();
    expect(findRoute({ ...data, points: data.points.map(p => p.id === 'gate' ? { ...p, coordinates: [77.99, 10] } : p) }, gate.id, lab.id)).toBeNull();
  });
  it('joins crossing roads but does not connect roads to corridors on a different floor', () => {
    const destination = at('end', 'campus-gate', null, null, 1, 3);
    const roads = [{ id: 'a', name: 'A', coordinates: [[78, 10.00001], [78.00002, 10.00001]] as [number, number][] }, { id: 'b', name: 'B', coordinates: [[78.00001, 10], [78.00001, 10.00003]] as [number, number][] }];
    const crossing = { ...data, points: [at('start', 'campus-gate', null, null, 0, 1), destination], roads, elements: [], edges: [] };
    expect(findRoute(crossing, 'start', 'end')).not.toBeNull();
    expect(findRoute({ ...data, edges: [] }, gate.id, lab.id)).toBeNull();
  });
  it('does not claim unverified roads are accessible', () => {
    expect(findRoute(data, gate.id, lab.id, true)).toBeNull();
  });
  it('connects a destination placed at its room door, while leaving a distant room disconnected', () => {
    const destinationAtDoor = at('door destination', 'destination', 'ground', 'admin', 2, 2);
    const linked = { ...data, points: [...data.points, destinationAtDoor], edges: [{ id: 'entrance', from: outside.id, to: inside.id, accessible: true }, { id: 'room', from: destinationAtDoor.id, to: lab.id, accessible: true }] };
    expect(findRoute(linked, gate.id, lab.id)).not.toBeNull();
    expect(findRoute({ ...linked, points: linked.points.filter(p => p.id !== door.id) }, gate.id, lab.id)).toBeNull();
  });
  it('joins overlapping road segments without skipping their shared portion', () => {
    const start = at('start', 'campus-gate', null, null, 0, 0), end = at('end', 'campus-gate', null, null, 3, 0);
    const roads = [{ id: 'a', name: 'A', coordinates: [[78, 10], [78.00002, 10]] as [number, number][] }, { id: 'b', name: 'B', coordinates: [[78.00001, 10], [78.00003, 10]] as [number, number][] }];
    expect(findRoute({ ...data, points: [start, end], roads, elements: [], edges: [] }, start.id, end.id)).not.toBeNull();
  });
  it('connects a small gap between road endpoints but not a larger gap or another floor', () => {
    const start = at('start', 'campus-gate', null, null, 0, 0), end = at('end', 'campus-gate', null, null, 4, 0);
    const roads = [{ id: 'a', name: 'A', coordinates: [[78,10], [78.00002,10]] as [number,number][] }, { id: 'b', name: 'B', coordinates: [[78.000035,10], [78.00004,10]] as [number,number][] }];
    expect(findRoute({ ...data, points: [start, end], roads, elements: [], edges: [] }, start.id, end.id)).not.toBeNull();
    const far = [roads[0], { ...roads[1], coordinates: [[78.00005,10], [78.00006,10]] as [number,number][] }];
    const farEnd = at('far', 'campus-gate', null, null, 6, 0);
    expect(findRoute({ ...data, points: [start, farEnd], roads: far, elements: [], edges: [] }, start.id, farEnd.id)).toBeNull();
  });
  it('allows matching floor connectors and excludes stairs from accessible routes', () => {
    const bottom = at('stairs bottom', 'stairs', 'ground', 'admin', 0, 0);
    const top = at('stairs top', 'stairs', 'upper', 'admin', 0, 0);
    const floors = { ...data, points: [bottom, top], roads: [], elements: [], edges: [{ id: 'stairs', from: bottom.id, to: top.id, accessible: true }] };
    expect(findRoute(floors, bottom.id, top.id)).not.toBeNull();
    expect(findRoute(floors, bottom.id, top.id, true)).toBeNull();
  });
});

describe('connecting entrances and room doors', () => {
  const pointAt = (id: string, kind: Point['kind'], floorId: string | null, x: number): Point => ({ id, kind, floorId, buildingId: 'admin', name: id, coordinates: [78 + x * 0.00001, 10], ...(kind === 'building-entrance' ? { entranceRole: 'main' as const } : {}) });
  const outside = pointAt('outside', 'building-entrance', null, 0);
  const inside = pointAt('inside', 'building-entrance', 'ground', 0.5);
  const door = pointAt('lab door', 'room-door', 'ground', 5);
  const data: Campus = { buildings: [], floors: [{ id: 'ground', buildingId: 'admin', name: 'Ground', level: 0 }], points: [outside, inside, door], edges: [], elements: [{ id: 'hall', name: 'Hall', kind: 'corridor', buildingId: 'admin', floorId: 'ground', coordinates: [inside.coordinates, door.coordinates] }] };
  it('routes directly to a room door through an unambiguous matching entrance pair', () => {
    expect(findRoute(data, outside.id, door.id)?.map(p => p.id)).toEqual(expect.arrayContaining([outside.id, inside.id, door.id]));
    expect(findRoute(data, outside.id, door.id, true)).toBeNull();
  });
  it('does not pair ambiguous entrances, and uses the outdoor doorway itself for a different role', () => {
    expect(findRoute({ ...data, points: [...data.points, { ...inside, id: 'duplicate' }] }, outside.id, door.id)).toBeNull();
    const differentRole = findRoute({ ...data, points: data.points.map(p => p.id === inside.id ? { ...p, entranceRole: 'side' } : p) }, outside.id, door.id);
    expect(differentRole?.map(p => p.id)).toContain('mirror:outside');
    expect(differentRole?.map(p => p.id)).not.toContain(inside.id);
    expect(findRoute({ ...data, floors: [{ ...data.floors[0], level: 1 }] }, outside.id, door.id)).toBeNull();
    expect(findRoute({ ...data, points: data.points.map(p => p.id === outside.id ? { ...p, coordinates: [78.001, 10] } : p) }, outside.id, door.id)).toBeNull();
  });
  it('preserves explicit connections when there are multiple entrances', () => {
    const other = { ...inside, id: 'other entrance' };
    expect(findRoute({ ...data, points: [...data.points, other], edges: [{ id: 'manual', from: outside.id, to: inside.id, accessible: true }] }, outside.id, door.id)).not.toBeNull();
  });
  it('does not automatically connect a room door outdoors', () => {
    expect(findRoute({ ...data, points: [outside, door], elements: [], edges: [{ id: 'bad', from: outside.id, to: door.id, accessible: true }] }, outside.id, door.id)).toBeNull();
  });
  it('routes after an old room destination is converted to a corridor-connected room door', () => {
    const old = { ...door, kind: 'destination' as const };
    expect(findRoute({ ...data, points: [outside, inside, old] }, outside.id, old.id)).toBeNull();
    expect(findRoute({ ...data, points: [outside, inside, { ...old, kind: 'room-door' }] }, outside.id, old.id)).not.toBeNull();
  });
});

describe('routes across buildings and floors', () => {
  const pts: Point[] = [
    point('room-a', 'room-door', 'a0', 'a', 0),
    point('inside-a', 'building-entrance', 'a0', 'a', 1),
    point('outside-a', 'building-entrance', null, 'a', 1),
    point('outside-b', 'building-entrance', null, 'b', 10),
    point('inside-b', 'building-entrance', 'b0', 'b', 10),
    point('stairs-b0', 'stairs', 'b0', 'b', 11),
    point('stairs-b1', 'stairs', 'b1', 'b', 11),
    point('lift-b0', 'elevator', 'b0', 'b', 12),
    point('lift-b1', 'elevator', 'b1', 'b', 12),
    point('room-b', 'room-door', 'b1', 'b', 13),
  ];
  const pairs = [['room-a','inside-a'], ['inside-a','outside-a'], ['outside-a','outside-b'], ['outside-b','inside-b'], ['inside-b','stairs-b0'], ['stairs-b0','stairs-b1'], ['stairs-b1','room-b'], ['inside-b','lift-b0'], ['lift-b0','lift-b1'], ['lift-b1','room-b']];
  const data: Campus = { buildings: [], floors: [], points: pts, edges: pairs.map(([from,to], i) => ({ id: String(i), from, to, accessible: true })) };

  it('routes through both entrances and a floor connector in either direction', () => {
    for (const [from, to] of [['room-a', 'room-b'], ['room-b', 'room-a']]) {
      const route = findRoute(data, from, to);
      expect(route?.map(p => p.id)).toEqual(expect.arrayContaining(['inside-a', 'outside-a', 'outside-b', 'inside-b']));
      expect(route?.some(p => p.id === 'stairs-b1' || p.id === 'lift-b1')).toBe(true);
    }
  });
  it('uses the lift rather than stairs when an accessible route is requested', () => {
    const route = findRoute(data, 'room-a', 'room-b', true);
    expect(route?.map(p => p.id)).toEqual(expect.arrayContaining(['lift-b0', 'lift-b1']));
    expect(route?.some(p => p.kind === 'stairs')).toBe(false);
    expect(findRoute({ ...data, edges: data.edges.filter(edge => edge.from !== 'lift-b0' || edge.to !== 'lift-b1') }, 'room-a', 'room-b', true)).toBeNull();
  });
  it('does not bridge a missing outdoor connection between buildings', () => {
    expect(findRoute({ ...data, edges: data.edges.filter(edge => edge.from !== 'outside-a' || edge.to !== 'outside-b') }, 'room-a', 'room-b')).toBeNull();
  });
});
