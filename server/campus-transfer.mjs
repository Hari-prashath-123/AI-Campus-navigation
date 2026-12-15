import { randomUUID } from 'node:crypto';

// All record IDs are database-wide, so importing must remap every reference.
export function remapCampus(source, makeId = randomUUID) {
  const ids = new Map();
  const allocate = item => { if (!ids.has(item.id)) ids.set(item.id, makeId()); };
  for (const item of [...source.buildings, ...source.floors, ...source.points, ...source.edges, ...(source.elements || []), ...(source.roads || []), ...(source.areas || []), ...(source.objects || [])]) allocate(item);
  for (const building of source.buildings) for (const section of building.sections || []) allocate(section);
  for (const element of source.elements || []) for (const item of element.interior || []) allocate(item);
  const ref = id => id == null ? id : ids.get(id);
  return { ...source,
    buildings: source.buildings.map(b => ({ ...b, id: ref(b.id), ...(b.sections ? { sections: b.sections.map(s => ({ ...s, id: ref(s.id) })) } : {}), ...(b.faceSkins ? { faceSkins:b.faceSkins.map(s => { const [section,...rest]=s.face.split(':'); return { ...s, face:[section === 'outline' ? section : ref(section),...rest].join(':') }; }) } : {}) })),
    floors: source.floors.map(f => ({ ...f, id: ref(f.id), buildingId: ref(f.buildingId), ...(f.blockedVerticals ? { blockedVerticals:f.blockedVerticals.map(ref) } : {}) })),
    points: source.points.map(p => ({ ...p, id: ref(p.id), buildingId: ref(p.buildingId), floorId: ref(p.floorId), ...(p.roomId ? { roomId: ref(p.roomId) } : {}) })),
    edges: source.edges.map(e => ({ ...e, id: ref(e.id), from: ref(e.from), to: ref(e.to) })),
    ...(source.elements ? { elements: source.elements.map(e => ({ ...e, id: ref(e.id), buildingId: ref(e.buildingId), floorId: ref(e.floorId), ...(e.interior ? { interior: e.interior.map(item => ({ ...item, id: ref(item.id) })) } : {}) })) } : {}),
    ...(source.roads ? { roads: source.roads.map(r => ({ ...r, id: ref(r.id) })) } : {}),
    ...(source.areas ? { areas: source.areas.map(a => ({ ...a, id: ref(a.id), ...(a.buildingId ? { buildingId: ref(a.buildingId) } : {}) })) } : {}),
    ...(source.objects ? { objects: source.objects.map(o => ({ ...o, id: ref(o.id) })) } : {}),
  };
}
