import type { FloorElement, Point, Position } from './model';

export function roomPosition(room: FloorElement, [x, y]: Position): Position {
  const xs = room.coordinates.map(p => p[0]), ys = room.coordinates.map(p => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  return [minX + x * (maxX - minX), maxY - y * (maxY - minY)];
}

export function roomMarkers(rooms: FloorElement[]): Point[] {
  return rooms.filter(room => room.kind === 'room').flatMap(room => (room.interior || []).filter(item => item.kind === 'marker').map(item => ({ id: `room-marker:${item.id}`, kind: 'waypoint' as const, name: item.name, buildingId: room.buildingId, floorId: room.floorId, roomId: room.id, coordinates: roomPosition(room, item.coordinates[0]) })));
}
