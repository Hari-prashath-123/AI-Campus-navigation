import { expect, it } from 'vitest';
import { findRoute, routeChoices, type Campus, type Point } from './model';
import { verticalMirrors, removePointOrHideVertical } from './vertical-mirrors';

const stair: Point = { id:'stair', name:'West stairs', kind:'stairs', floorId:'f0', buildingId:'b', coordinates:[78,10] };
const data: Campus = { buildings:[{id:'b',name:'Block',footprint:[[78,10],[78.001,10],[78,10.001]],height:12}], floors:[0,1,2].map(level => ({id:`f${level}`,buildingId:'b',name:`Floor ${level}`,level})), points:[stair],edges:[] };

it('shows existing lower stairs on higher floors and makes inferred floor transitions routable', () => {
  const graph = verticalMirrors(data);
  expect(graph.points.map(p => p.floorId)).toEqual(['f1','f2']);
  const destination = graph.points[1].id;
  expect(routeChoices(data).some(p => p.id === destination)).toBe(true);
  expect(findRoute(data, stair.id, destination)).not.toBeNull();
  expect(findRoute(data, stair.id, destination, true)).toBeNull();
});

it('hides the selected floor and above, and permits a new shaft at another location', () => {
  const first = verticalMirrors(data).points[0];
  const hidden = removePointOrHideVertical(data, first.id);
  expect(hidden.points).toEqual([stair]);
  expect(hidden.floors[1].blockedVerticals).toEqual(['stair']);
  expect(verticalMirrors(hidden).points).toHaveLength(0);
  const relocated = { ...hidden, points:[...hidden.points, { ...stair, id:'new', floorId:'f1', coordinates:[78.001,10] as [number,number] }] };
  expect(verticalMirrors(relocated).points.map(p => p.floorId)).toEqual(['f2']);
});

it('prefers a real point at the same position and deleting it stops the lower shaft', () => {
  const explicit = { ...stair, id:'upper', floorId:'f1' };
  const withUpper = { ...data, points:[stair, explicit] };
  expect(verticalMirrors(withUpper).points.map(p => p.floorId)).toEqual(['f2']);
  const removed = removePointOrHideVertical(withUpper, 'upper');
  expect(verticalMirrors(removed).points).toHaveLength(0);
});
