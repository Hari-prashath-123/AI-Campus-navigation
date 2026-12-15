import { expect, it } from 'vitest';
import { findRouteOptions, type Campus, type Point } from './model';

const point = (id:string, x:number, floorId:string|null = null):Point => ({ id, name:id, kind:floorId ? 'room-door':'campus-gate', floorId, buildingId:floorId ? 'b':null, coordinates:[78+x*.00001,10] });

it('routes cars only along roads explicitly marked for vehicles and never indoors', () => {
  const campus:Campus={ buildings:[], floors:[], points:[point('a',0),point('b',10),point('room',10,'floor')], edges:[], roads:[{id:'r',name:'Road',coordinates:[[78,10],[78.0001,10]]}] };
  expect(findRouteOptions(campus,['a','b'])).not.toHaveLength(0);
  expect(findRouteOptions(campus,['a','b'],false,'car')).toHaveLength(0);
  const verified={...campus,roads:[{...campus.roads![0],vehicleAllowed:true}]};
  expect(findRouteOptions(verified,['a','b'],false,'car')).not.toHaveLength(0);
  expect(findRouteOptions(verified,['a','room'],false,'car')).toHaveLength(0);
});
