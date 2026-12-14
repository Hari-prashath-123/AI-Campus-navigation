import type { Campus, FloorElement, Point, Position } from './model';

function contains(position: Position, polygon: Position[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    if ((a[1] > position[1]) !== (b[1] > position[1]) && position[0] < (b[0] - a[0]) * (position[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
function distanceToBoundary(position: Position, polygon: Position[]): number {
  const sx = Math.cos(position[1] * Math.PI / 180) * 111_195, sy = 111_195;
  let best = Infinity;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i], b = polygon[(i + 1) % polygon.length];
    const dx = (b[0] - a[0]) * sx, dy = (b[1] - a[1]) * sy;
    const px = (position[0] - a[0]) * sx, py = (position[1] - a[1]) * sy;
    const length = dx * dx + dy * dy; if (!length) continue;
    const t = Math.max(0, Math.min(1, (px * dx + py * dy) / length));
    best = Math.min(best, Math.hypot(px - t * dx, py - t * dy));
  }
  return best;
}
export function roomForDoor(data: Campus, door: Point): FloorElement | undefined {
  if (door.kind !== 'room-door') return undefined;
  const rooms = (data.elements || []).filter(item => item.kind === 'room' && item.floorId === door.floorId && item.buildingId === door.buildingId);
  if (door.roomId) return rooms.find(room => room.id === door.roomId);
  // Infer only if a single room touches the door. Ambiguous doors stay labelled
  // by their own name until an administrator selects the correct room.
  const candidates = rooms.filter(room => contains(door.coordinates, room.coordinates) || distanceToBoundary(door.coordinates, room.coordinates) <= 2);
  return candidates.length === 1 ? candidates[0] : undefined;
}
export function destinationLabel(data: Campus, point: Point): string {
  return roomForDoor(data, point)?.name || point.name;
}
