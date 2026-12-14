import { expect, it } from 'vitest';
import { routeDirections, routeViews } from './route-directions';
import type { Point } from './model';

it('uses route bends and floor transitions in order', () => {
  const point = (name: string, coordinates: [number,number], floorId: string | null, kind: Point['kind'] = 'waypoint'): Point => ({ id: name, name, coordinates, floorId, buildingId: floorId ? 'b' : null, kind });
  const route = [point('Gate',[78,10],null), point('north',[78,10.0001],null), point('east',[78.0001,10.0001],null), point('entrance',[78.0001,10.0001],'g','building-entrance'), point('lift',[78.0002,10.0001],'g','elevator'), point('lift upper',[78.0002,10.0001],'f','elevator'), point('Office',[78.0003,10.0001],'f','room-door')];
  expect(routeDirections(route, [{ id:'b', name:'Admin Block', footprint:[], height:10 }], [{ id:'g', buildingId:'b', name:'Ground floor', level:0 },{ id:'f', buildingId:'b', name:'First floor', level:1 }])).toEqual(['Start at Gate','Turn right','Enter Admin Block · Ground floor','Take the lift to First floor','Arrive at Office']);
  expect(routeViews(route, [{ id:'b', name:'Admin Block', footprint:[], height:10 }], [{ id:'g', buildingId:'b', name:'Ground floor', level:0 },{ id:'f', buildingId:'b', name:'First floor', level:1 }]).map(v => v.label)).toEqual(['Campus','Admin Block · Ground floor','Admin Block · First floor']);
});
