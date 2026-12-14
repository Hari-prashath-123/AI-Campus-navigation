import { expect, it } from 'vitest';
import { findRoute, type Campus } from './model';
import { roomMarkers } from './room-geometry';

it('routes through the assigned door and room path branches, without joining another room', () => {
  const room = { id:'room', kind:'room' as const, name:'Lab', buildingId:'building', floorId:'floor', coordinates:[[78,10],[78.0001,10],[78.0001,10.0001],[78,10.0001]] as [number,number][], interior:[
    { id:'main', kind:'path' as const, name:'Main path', coordinates:[[0.05,0.5],[0.8,0.5]] as [number,number][] },
    { id:'branch', kind:'path' as const, name:'Branch', coordinates:[[0.5,0.5],[0.5,0.8]] as [number,number][] },
    { id:'desk', kind:'marker' as const, name:'Staff desk', coordinates:[[0.5,0.8]] as [number,number][] },
  ] };
  const other = { ...room, id:'other', name:'Other room', interior:[{ id:'other-desk', kind:'marker' as const, name:'Other desk', coordinates:[[0.5,0.8]] as [number,number][] }] };
  const data: Campus = { buildings:[], floors:[], points:[{ id:'door', name:'Lab door', kind:'room-door', buildingId:'building', floorId:'floor', roomId:'room', coordinates:[78.000005,10.00005] }], edges:[], elements:[room,other] };
  expect(roomMarkers(data.elements!).map(p => p.name)).toEqual(['Staff desk','Other desk']);
  expect(findRoute(data,'door','room-marker:desk')?.map(p => p.id)).toEqual(expect.arrayContaining(['door','room-marker:desk']));
  expect(findRoute(data,'door','room-marker:other-desk')).toBeNull();
  expect(findRoute({ ...data, elements:[{ ...room, interior:room.interior.filter(item => item.id !== 'branch') },other] },'door','room-marker:desk')).toBeNull();
});
