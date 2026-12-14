import { expect, it } from 'vitest';
import { destinationLabel, roomForDoor } from './room-destinations';
import type { Campus, Point } from './model';

it('uses the room name for its door, including explicit choices when rooms overlap', () => {
  const room = { id: 'room', name: 'Mechanical Lab', kind: 'room' as const, buildingId: 'b', floorId: 'f', coordinates: [[78,10],[78.001,10],[78.001,10.001],[78,10.001]] as [number,number][] };
  const door: Point = { id: 'door', name: 'Door 1', kind: 'room-door', buildingId: 'b', floorId: 'f', coordinates: [78,10.0005] };
  const data: Campus = { buildings: [], floors: [], points: [door], edges: [], elements: [room] };
  expect(destinationLabel(data, door)).toBe('Mechanical Lab');
  const other = { ...room, id: 'other', name: 'Other room' };
  expect(destinationLabel({ ...data, elements: [room, other] }, door)).toBe('Door 1');
  expect(roomForDoor({ ...data, elements: [room, other] }, { ...door, roomId: 'other' })?.name).toBe('Other room');
  expect(roomForDoor({ ...data, elements: [room] }, { ...door, floorId: 'another' })).toBeUndefined();
});
