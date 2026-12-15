import type { Campus } from './model';

// IDs are global in PostgreSQL, so copies must receive new IDs while retaining
// the references between buildings, floors, features, points and edges.
export function copySelectedCampus(data: Campus, selected: string[], makeId: () => string): Campus {
  const chosen = new Set(selected);
  const buildingIds = new Map(data.buildings.filter(b => chosen.has(b.id)).map(b => [b.id, makeId()]));
  const sectionIds = new Map(data.buildings.filter(b => chosen.has(b.id)).flatMap(b => (b.sections || []).map(section => [section.id, makeId()] as const)));
  const floors = data.floors.filter(f => buildingIds.has(f.buildingId));
  const floorIds = new Map(floors.map(f => [f.id, makeId()]));
  const points = data.points.filter(p => p.buildingId && buildingIds.has(p.buildingId) && (!p.floorId || floorIds.has(p.floorId)));
  const pointIds = new Map(points.map(p => [p.id, makeId()]));
  const elements = (data.elements || []).filter(e => floorIds.has(e.floorId));
  const elementIds = new Map(elements.map(e => [e.id, makeId()]));
  return {
    boundary: null,
    ...(data.roads ? { roads: data.roads.map(road => ({ ...road, id: makeId() })) } : {}),
    ...(data.areas ? { areas: data.areas.filter(area => !area.buildingId || buildingIds.has(area.buildingId)).map(area => ({ ...area, id: makeId(), ...(area.buildingId ? { buildingId: buildingIds.get(area.buildingId)! } : {}) })) } : {}),
    ...(data.vegetation ? { vegetation: data.vegetation } : {}),
    buildings: data.buildings.filter(b => buildingIds.has(b.id)).map(b => ({ ...b, id: buildingIds.get(b.id)!, ...(b.sections ? { sections: b.sections.map(section => ({ ...section, id: sectionIds.get(section.id)! })) } : {}), ...(b.faceSkins ? { faceSkins:b.faceSkins.map(s => { const [section,...rest]=s.face.split(':'); return { ...s, face:[section === 'outline' ? section : sectionIds.get(section) || section,...rest].join(':') }; }) } : {}) })),
    floors: floors.map(f => ({ ...f, id: floorIds.get(f.id)!, buildingId: buildingIds.get(f.buildingId)!, ...(f.blockedVerticals ? { blockedVerticals:f.blockedVerticals.flatMap(id => pointIds.has(id) ? [pointIds.get(id)!] : []) } : {}) })),
    elements: elements.map(e => ({ ...e, id: elementIds.get(e.id)!, floorId: floorIds.get(e.floorId)!, buildingId: buildingIds.get(e.buildingId)!, ...(e.interior ? { interior: e.interior.map(item => ({ ...item, id: makeId() })) } : {}) })),
    points: points.map(p => ({ ...p, id: pointIds.get(p.id)!, buildingId: buildingIds.get(p.buildingId!)!, floorId: p.floorId ? floorIds.get(p.floorId)! : null, ...(p.roomId ? { roomId: elementIds.get(p.roomId) || null } : {}) })),
    edges: data.edges.filter(e => pointIds.has(e.from) && pointIds.has(e.to)).map(e => ({ ...e, id: makeId(), from: pointIds.get(e.from)!, to: pointIds.get(e.to)! })),
  };
}
