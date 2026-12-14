import { expect, it } from 'vitest';
import { minimapRoute } from './minimap';
import type { Point } from './model';
it('only shows the route segment belonging to the selected floor or campus', () => {
  const p = (x:number, floorId:string|null):Point => ({ id:String(x), name:String(x), kind:'waypoint', buildingId:floorId ? 'b' : null, floorId, coordinates:[x,0] });
  const route = [p(0,null),p(1,null),p(2,'ground'),p(3,'ground'),p(4,'upper'),p(5,'upper')];
  expect(minimapRoute(route,'')).toEqual([[[0,0],[1,0]]]);
  expect(minimapRoute(route,'ground')).toEqual([[[2,0],[3,0]]]);
  expect(minimapRoute(route,'upper')).toEqual([[[4,0],[5,0]]]);
});
