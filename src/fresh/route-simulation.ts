import { distance, type Point, type Position } from './model';

/** A schematic route tour; floor transitions receive a short visible duration. */
export function simulationLegs(route: Point[]) {
  return route.slice(1).map((point, index) => {
    const from = route[index];
    const metres = from.floorId !== point.floorId ? Math.max(3, distance(from.coordinates, point.coordinates)) : distance(from.coordinates, point.coordinates);
    return { from, to: point, metres };
  });
}

/** Approach a heading over time using the shortest arc across north. */
export function smoothHeading(current: number, target: number, elapsedMs: number): number {
  const delta = (((target - current) % 360) + 540) % 360 - 180;
  return current + delta * (1 - Math.exp(-Math.max(0, elapsedMs) / 400));
}

export function simulationPosition(route: Point[], fraction: number): { coordinates: Position; floorId: string | null; buildingId: string | null; bearing: number | null } | null {
  if (!route.length) return null;
  const legs = simulationLegs(route), total = legs.reduce((sum, leg) => sum + leg.metres, 0);
  if (!legs.length || total === 0) return { coordinates: route[0].coordinates, floorId: route[0].floorId, buildingId: route[0].buildingId, bearing: 0 };
  let remaining = Math.max(0, Math.min(1, fraction)) * total;
  for (const leg of legs) {
    if (remaining <= leg.metres || leg === legs[legs.length - 1]) {
      const t = leg.metres ? Math.min(1, remaining / leg.metres) : 1;
      const a = leg.from.coordinates, b = leg.to.coordinates;
      const point = leg.from.floorId !== leg.to.floorId && t >= .5 ? leg.to : leg.from;
      return { coordinates: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], floorId: point.floorId, buildingId: point.buildingId, bearing: distance(a, b) < .05 ? null : Math.atan2((b[0] - a[0]) * Math.cos(a[1] * Math.PI / 180), b[1] - a[1]) * 180 / Math.PI };
    }
    remaining -= leg.metres;
  }
  return null;
}
