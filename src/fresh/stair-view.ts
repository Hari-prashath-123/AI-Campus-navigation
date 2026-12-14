import type { Point } from './model';

// Schematic stair flights, positioned at the saved navigation point. These do
// not claim to model surveyed tread dimensions or change the routing graph.
export function stairView(points: Point[]): GeoJSON.Feature[] {
  return points.filter(p => p.kind === 'stairs' && p.floorId).flatMap(point => {
    const flights = point.stairDesign?.flights || 1, dx = 1 / (111195 * Math.cos(point.coordinates[1] * Math.PI / 180)), dy = 1 / 111195;
    return Array.from({ length: flights * 6 }, (_, index) => {
      const flight = Math.floor(index / 6), tread = index % 6, y = flight % 2 ? 5 - tread : tread;
      const x0 = (flight - flights / 2) * 1.1, x1 = x0 + 1, y0 = (y - 3) * .45, y1 = y0 + .42;
      const [lng, lat] = point.coordinates;
      return { type: 'Feature' as const, properties: { height: (index + 1) * 2.4 / (flights * 6) }, geometry: { type: 'Polygon' as const, coordinates: [[[lng+x0*dx,lat+y0*dy],[lng+x1*dx,lat+y0*dy],[lng+x1*dx,lat+y1*dy],[lng+x0*dx,lat+y1*dy],[lng+x0*dx,lat+y0*dy]]] } };
    });
  });
}
