import type { Campus } from './model';

// IDs are global in PostgreSQL, so copies must receive new IDs while retaining
// the references between buildings, floors, features, points and edges.
export function copySelectedCampus(data: Campus, selected: string[], makeId: () => string): Campus {
  const chosen = new Set(selected);
  const buildingIds = new Map(data.buildings.filter(b => chosen.has(b.id)).map(b => [b.id, makeId()]));
  const floors = data.floors.filter(f => buildingIds.has(f.buildingId));
  const floorIds = new Map(floors.map(f => [f.id, makeId()]));
  const points = data.points.filter(p => p.buildingId && buildingIds.has(p.buildingId) && (!p.floorId || floorIds.has(p.floorId)));
  const pointIds = new Map(points.map(p => [p.id, makeId()]));
  return {
    boundary: null,
    ...(data.roads ? { roads: data.roads.map(road => ({ ...road, id: makeId() })) } : {}),
    ...(data.vegetation ? { vegetation: data.vegetation } : {}),
    buildings: data.buildings.filter(b => buildingIds.has(b.id)).map(b => ({ ...b, id: buildingIds.get(b.id)!, ...(b.sections ? { sections: b.sections.map(section => ({ ...section, id: makeId() })) } : {}) })),
    floors: floors.map(f => ({ ...f, id: floorIds.get(f.id)!, buildingId: buildingIds.get(f.buildingId)! })),
    elements: (data.elements || []).filter(e => floorIds.has(e.floorId)).map(e => ({ ...e, id: makeId(), floorId: floorIds.get(e.floorId)!, buildingId: buildingIds.get(e.buildingId)! })),
    points: points.map(p => ({ ...p, id: pointIds.get(p.id)!, buildingId: buildingIds.get(p.buildingId!)!, floorId: p.floorId ? floorIds.get(p.floorId)! : null })),
    edges: data.edges.filter(e => pointIds.has(e.from) && pointIds.has(e.to)).map(e => ({ ...e, id: makeId(), from: pointIds.get(e.from)!, to: pointIds.get(e.to)! })),
  };
}
