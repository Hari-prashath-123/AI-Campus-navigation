import type { Building, Position } from './model';

export interface BuildingFace { id:string; label:string; a:Position; b:Position; height:number }

/** Stable while the corresponding outline is unchanged. Ring zero is exterior;
 * other rings describe courtyard walls. */
export function buildingFaces(building: Building): BuildingFace[] {
  const geometries = building.sections?.length ? building.sections.map(s => ({ id:s.id, name:s.name, geometry:s.geometry, height:s.height })) : [{ id:'outline', name:building.name, geometry:building.geometry || {type:'Polygon' as const,coordinates:[[...building.footprint, building.footprint[0]]]}, height:building.height }];
  return geometries.flatMap(section => {
    const polygons = section.geometry.type === 'Polygon' ? [section.geometry.coordinates] : section.geometry.coordinates;
    return polygons.flatMap((polygon, pi) => polygon.flatMap((ring, ri) => ring.slice(1).flatMap((end, i) => {
      const start = ring[i];
      if (start[0] === end[0] && start[1] === end[1]) return [];
      return [{ id:`${section.id}:${pi}:${ri}:${i}`, label:`${section.name} · ${ri ? `courtyard ${ri}` : 'outside'} · wall ${i + 1}`, a:[start[0],start[1]] as Position, b:[end[0],end[1]] as Position, height:section.height }];
    })));
  });
}
