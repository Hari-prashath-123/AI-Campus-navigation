import type { FloorElement, Position } from './model';
import { roomPosition } from './room-geometry';

/** Build thin wall strips from the selected floor's mapped boundaries and walls. */
export function floorCutaway(outline: GeoJSON.Polygon | GeoJSON.MultiPolygon, elements: FloorElement[]): GeoJSON.Feature[] {
  const polygons = outline.type === 'Polygon' ? [outline.coordinates] : outline.coordinates;
  const lines: Position[][] = polygons.flatMap(polygon => polygon.map(ring => ring.map(point => [point[0], point[1]] as Position)));
  for (const element of elements) {
    if (element.kind === 'wall') lines.push(element.coordinates);
    if (element.kind === 'room') {
      if (element.coordinates.length >= 3) lines.push([...element.coordinates, element.coordinates[0]]);
      for (const item of element.interior || []) if (item.kind === 'wall') lines.push(item.coordinates.map(point => roomPosition(element, point)));
    }
  }
  return lineStrips(lines, .075);
}

export function lineStrips(lines: Position[][], halfWidth: number): GeoJSON.Feature[] {
  return lines.flatMap(line => line.slice(1).flatMap((b, i) => {
    const a = line[i], lat = (a[1] + b[1]) / 2 * Math.PI / 180;
    const sx = 111195 * Math.cos(lat), sy = 111195, dx = (b[0] - a[0]) * sx, dy = (b[1] - a[1]) * sy, length = Math.hypot(dx,dy);
    if (length < 0.01 || Math.abs(sx) < 1e-6) return [];
    const ox = -dy / length * halfWidth / sx, oy = dx / length * halfWidth / sy;
    const ring = [[a[0]+ox,a[1]+oy],[b[0]+ox,b[1]+oy],[b[0]-ox,b[1]-oy],[a[0]-ox,a[1]-oy],[a[0]+ox,a[1]+oy]];
    return [{ type: 'Feature' as const, properties: {}, geometry: { type: 'Polygon' as const, coordinates: [ring] } }];
  }));
}
