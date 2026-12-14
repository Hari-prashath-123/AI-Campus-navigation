import type { Position } from './model';

function inside(point: number[], ring: number[][]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > point[1]) !== (b[1] > point[1]) && point[0] < (b[0] - a[0]) * (point[1] - a[1]) / (b[1] - a[1]) + a[0]) hit = !hit;
  }
  return hit;
}
function intersects(a: number[], b: number[], c: number[], d: number[]) {
  const cross = (p: number[], q: number[], r: number[]) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const ab = cross(a,b,c), ac = cross(a,b,d), cd = cross(c,d,a), ce = cross(c,d,b);
  const eps = 1e-16;
  const on = (p:number[], q:number[], r:number[]) => Math.abs(cross(p,q,r)) < eps && r[0] >= Math.min(p[0],q[0])-eps && r[0] <= Math.max(p[0],q[0])+eps && r[1] >= Math.min(p[1],q[1])-eps && r[1] <= Math.max(p[1],q[1])+eps;
  return (ab * ac < 0 && cd * ce < 0) || on(a,b,c) || on(a,b,d) || on(c,d,a) || on(c,d,b);
}
// Hide whole unverified features that touch the campus; do not cut footprints
// into misleading fragments. Polygons around a courtyard remain supported.
export function touchesCampus(geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon, boundary: Position[]): boolean {
  if (boundary.length < 3) return false;
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  return polygons.some(polygon => {
    if (!polygon.length) return false;
    if (polygon[0].some(p => inside(p, boundary))) return true;
    if (boundary.some(p => inside(p, polygon[0]) && !polygon.slice(1).some(hole => inside(p, hole)))) return true;
    return polygon.some(ring => ring.some((p, i) => i > 0 && boundary.some((q, j) => intersects(ring[i-1], p, q, boundary[(j+1)%boundary.length]))));
  });
}
