import type { Campus, Position } from './model';

export type Affine = (position: Position) => Position;

export function mapGeometry<T extends GeoJSON.Polygon | GeoJSON.MultiPolygon>(geometry: T, transform: Affine): T {
  const ring = (r: number[][]) => r.map(p => transform([p[0], p[1]]));
  return (geometry.type === 'Polygon'
    ? { ...geometry, coordinates: geometry.coordinates.map(ring) }
    : { ...geometry, coordinates: geometry.coordinates.map(polygon => polygon.map(ring)) }) as T;
}

// Transform the building and all spatial records owned by it together. Outdoor
// roads and other buildings are deliberately outside this transform.
export function transformBuilding(data: Campus, buildingId: string, transform: Affine): Campus {
  return {
    ...data,
    buildings: data.buildings.map(b => b.id !== buildingId ? b : {
      ...b, footprint: b.footprint.map(transform),
      ...(b.geometry ? { geometry: mapGeometry(b.geometry, transform) } : {}),
      ...(b.sections ? { sections: b.sections.map(s => ({ ...s, geometry: mapGeometry(s.geometry, transform) })) } : {}),
      reviewStatus: 'draft',
    }),
    floors: data.floors.map(f => f.buildingId !== buildingId ? f : {
      ...f,
      ...(f.outline ? { outline: mapGeometry(f.outline, transform) } : {}),
      ...(f.plan ? { plan: { ...f.plan, corners: f.plan.corners.map(transform) as [Position, Position, Position, Position] } } : {}),
    }),
    points: data.points.map(p => p.buildingId === buildingId ? { ...p, coordinates: transform(p.coordinates) } : p),
    elements: data.elements?.map(e => e.buildingId === buildingId ? { ...e, coordinates: e.coordinates.map(transform) } : e),
  };
}

export function buildingBounds(geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon): [number, number, number, number] {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  const points = polygons.flatMap(polygon => polygon.flatMap(ring => ring));
  return points.reduce<[number, number, number, number]>((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
}
