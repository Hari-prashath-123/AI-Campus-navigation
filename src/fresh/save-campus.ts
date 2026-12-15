import type { Campus } from './model';

// A history snapshot can predate the addition of an optional field. Explicit
// empty values distinguish undoing that addition from an outdated client.
export function prepareCampusSave(data: Campus): Campus {
  return { ...data,
    roads: (data.roads || []).map(r => ({ ...r, vehicleAllowed:r.vehicleAllowed === true })), areas: data.areas || [], objects: data.objects || [], vegetation: data.vegetation || [], elements: (data.elements || []).map(e => e.kind === 'room' ? { ...e, interior: e.interior || [] } : e),
    buildings: data.buildings.map(b => ({ ...b, sections: b.sections || [], model: b.model || null, skin: b.skin || null, color: b.color || null, skinPattern: b.skinPattern || null, faceSkins:b.faceSkins || [] })),
    floors: data.floors.map(f => ({ ...f, plan: f.plan || null, outline: f.outline || null, blockedVerticals: f.blockedVerticals || [], elevation:f.elevation ?? null })),
    points: data.points.map(p => p.kind === 'room-door' ? { ...p, roomId: p.roomId || null } : p.kind === 'stairs' ? { ...p, stairDesign: p.stairDesign || null } : p),
  };
}
