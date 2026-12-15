import { expect, it } from 'vitest';
import { simulationLegs, simulationPosition, smoothHeading } from './route-simulation';
import type { Point } from './model';

const point = (id:string, coordinates:[number,number], floorId:string|null = null): Point => ({ id, coordinates, floorId, buildingId:floorId ? 'block' : null, kind:'waypoint', name:id });

it('interpolates along the route and clamps its endpoints', () => {
  const route = [point('a',[78,10]),point('b',[78.001,10])];
  expect(simulationPosition(route,-1)?.coordinates).toEqual([78,10]);
  expect(simulationPosition(route,.5)?.coordinates[0]).toBeCloseTo(78.0005, 6);
  expect(simulationPosition(route,2)?.coordinates).toEqual([78.001,10]);
});

it('keeps a visible transition between floors at the same location', () => {
  const route = [point('a',[78,10],'f0'),point('b',[78,10],'f1')];
  expect(simulationLegs(route)[0].metres).toBe(3);
  expect(simulationPosition(route,.25)?.floorId).toBe('f0');
  expect(simulationPosition(route,.75)?.floorId).toBe('f1');
  expect(simulationPosition(route,.75)?.bearing).toBeNull();
  expect(simulationPosition([],0)).toBeNull();
});

it('turns gradually along the short path across north', () => {
  const next = smoothHeading(179, -179, 100);
  expect(next).toBeGreaterThan(179);
  expect(next).toBeLessThan(181);
  expect(smoothHeading(20, 100, 0)).toBe(20);
  expect(smoothHeading(900, -179, 100)).toBeGreaterThan(900);
});
