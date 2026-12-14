import { expect, it } from 'vitest';
import { touchesCampus } from './campus-boundary';
import type { Position } from './model';
it('hides provider buildings inside or crossing the campus boundary', () => {
  const boundary: Position[] = [[0,0],[10,0],[10,10],[0,10]];
  const polygon = (points: number[][]): GeoJSON.Polygon => ({ type: 'Polygon', coordinates: [[...points,points[0]]] });
  expect(touchesCampus(polygon([[1,1],[2,1],[2,2],[1,2]]), boundary)).toBe(true);
  expect(touchesCampus(polygon([[9,2],[11,2],[11,3],[9,3]]), boundary)).toBe(true);
  expect(touchesCampus(polygon([[11,2],[12,2],[12,3],[11,3]]), boundary)).toBe(false);
});
