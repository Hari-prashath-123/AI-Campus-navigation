import { expect, it } from 'vitest';
import { findRouteOptions, routeChoices, type Campus, type Point } from './model';

it('finds sorted distinct routes through a stop and respects accessible paths', () => {
  const point = (id: string, x: number, y: number, kind: Point['kind'] = 'waypoint'): Point => ({ id, name:id, coordinates:[x,y], floorId:null, buildingId:null, kind });
  const points = [point('a',0,0),point('b',.0001,0),point('c',.0001,.0001),point('d',.0002,0),point('s',.0003,0)];
  const edge = (from: string, to: string, accessible = true) => ({ id: `${from}-${to}`, from, to, accessible });
  const data: Campus = { buildings:[], floors:[], points, edges:[edge('a','b'),edge('b','d'),edge('a','c',false),edge('c','d',false),edge('d','s')] };
  const routes = findRouteOptions(data,['a','d','s']);
  expect(routes).toHaveLength(2);
  expect(routes[0].map(p => p.id)).toEqual(['a','b','d','s']);
  expect(routes[1].map(p => p.id)).toEqual(['a','c','d','s']);
  expect(findRouteOptions(data,['a','d','s'],true)).toHaveLength(1);
  expect(findRouteOptions(data,['a','a'])).toEqual([]);
});

it('shows one area choice and routes to its closest reachable access point', () => {
  const p = (id:string, name:string, x:number): Point => ({ id, name, coordinates:[x,0], floorId:null, buildingId:null, kind:'waypoint' });
  const data: Campus = { buildings:[], floors:[], points:[p('start','Gate',0),p('near','Playground',.0001),p('far','Playground',.0003),p('isolated','Playground',.00001)], edges:[{id:'one',from:'start',to:'near',accessible:true},{id:'two',from:'start',to:'far',accessible:true}], areas:[{id:'field',name:'Playground',kind:'playground',coordinates:[[0,0],[1,0],[1,1]]}] };
  expect(routeChoices(data).filter(p => p.label === 'Playground')).toEqual([{ id:'area:field',label:'Playground' }]);
  expect(findRouteOptions(data,['start','area:field'])[0].map(point => point.id)).toEqual(['start','near']);
  expect(findRouteOptions(data,['area:field','start'])[0].map(point => point.id)).toEqual(['near','start']);
});
