import type { Campus, Position } from './model';

export function roadSnap(data: Campus, position: Position, limit = 2, includePoints = true): { coordinates: Position; name: string; kind: 'road' | 'point'; distance: number } | null {
  const sx = Math.cos(position[1] * Math.PI / 180) * 111_195, sy = 111_195;
  let best: { coordinates: Position; name: string; kind: 'road' | 'point'; distance: number } | null = null;
  const consider = (coordinates: Position, name: string, kind: 'road' | 'point') => {
    const distance = Math.hypot((position[0] - coordinates[0]) * sx, (position[1] - coordinates[1]) * sy);
    if (distance <= limit && (!best || distance < best.distance)) best = { coordinates, name, kind, distance };
  };
  if (includePoints) for (const point of data.points) if (!point.floorId && ['campus-gate', 'building-entrance', 'waypoint'].includes(point.kind)) consider(point.coordinates, point.name, 'point');
  for (const road of data.roads || []) for (let i = 1; i < road.coordinates.length; i++) {
    const a = road.coordinates[i - 1], b = road.coordinates[i], dx = (b[0] - a[0]) * sx, dy = (b[1] - a[1]) * sy, length = dx * dx + dy * dy;
    if (!length) continue;
    const t = Math.max(0, Math.min(1, ((position[0] - a[0]) * sx * dx + (position[1] - a[1]) * sy * dy) / length));
    consider([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], road.name, 'road');
  }
  return best;
}
