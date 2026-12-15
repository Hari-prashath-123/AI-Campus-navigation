import type { Campus, Position } from './model';
import { verticalMirrors } from './vertical-mirrors';

export interface CorridorSnap { coordinates: Position; name: string; kind: 'corridor' | 'point'; distance: number }

// Only snap to a corridor or navigation point in the same building and floor.
// The two-metre limit matches the graph's existing point attachment threshold.
export function corridorSnap(data: Campus, buildingId: string, floorId: string, position: Position, limit = 2): CorridorSnap | null {
  if (!buildingId || !floorId) return null;
  const sx = Math.cos(position[1] * Math.PI / 180) * 111_195, sy = 111_195;
  let best: CorridorSnap | null = null;
  const consider = (coordinates: Position, name: string, kind: CorridorSnap['kind']) => {
    const metres = Math.hypot((position[0] - coordinates[0]) * sx, (position[1] - coordinates[1]) * sy);
    if (metres <= limit && (!best || metres < best.distance)) best = { coordinates, name, kind, distance: metres };
  };
  for (const point of [...data.points, ...verticalMirrors(data).points]) {
    if (point.buildingId === buildingId && point.floorId === floorId && ['building-entrance', 'room-door', 'waypoint', 'stairs', 'elevator', 'ramp'].includes(point.kind)) consider(point.coordinates, point.name, 'point');
  }
  for (const element of data.elements || []) {
    if (element.kind !== 'corridor' || element.buildingId !== buildingId || element.floorId !== floorId) continue;
    for (let i = 1; i < element.coordinates.length; i++) {
      const a = element.coordinates[i - 1], b = element.coordinates[i];
      const dx = (b[0] - a[0]) * sx, dy = (b[1] - a[1]) * sy;
      const length = dx * dx + dy * dy; if (!length) continue;
      const px = (position[0] - a[0]) * sx, py = (position[1] - a[1]) * sy;
      const t = Math.max(0, Math.min(1, (px * dx + py * dy) / length));
      consider([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], element.name, 'corridor');
    }
  }
  return best;
}
