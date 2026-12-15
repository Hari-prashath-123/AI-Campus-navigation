import { validateGlbBytes, MAX_GLB_BYTES } from '../src/fresh/glb-validate.mjs';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const kinds = new Set(['waypoint', 'campus-gate', 'building-entrance', 'room-door', 'destination', 'stairs', 'elevator', 'ramp']);
const position = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;
const name = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 200;
const validCorners = corners => {
  if (!Array.isArray(corners) || corners.length !== 4 || !corners.every(position)) return false;
  const turns = corners.map((a, i) => { const b = corners[(i + 1) % 4], c = corners[(i + 2) % 4]; return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]); });
  return turns.every(t => t > 1e-16) || turns.every(t => t < -1e-16);
};
const validRing = ring => Array.isArray(ring) && ring.length >= 4 && ring.every(position) && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1];
const validGeometry = geometry => {
  if (!geometry || !['Polygon', 'MultiPolygon'].includes(geometry.type) || !Array.isArray(geometry.coordinates)) return false;
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  return polygons.length > 0 && polygons.every(p => Array.isArray(p) && p.length > 0 && p.every(validRing));
};
export function validateCampus(data) {
  if (!data || typeof data !== 'object' || !['buildings', 'floors', 'points', 'edges'].every(k => Array.isArray(data[k]) && data[k].length <= 10000)) throw new Error('Invalid campus data.');
  if (data.elements !== undefined && (!Array.isArray(data.elements) || data.elements.length > 10000)) throw new Error('Invalid floor elements.');
  if (data.roads !== undefined && (!Array.isArray(data.roads) || data.roads.length > 10000)) throw new Error('Invalid campus roads.');
  if (data.areas !== undefined && (!Array.isArray(data.areas) || data.areas.length > 10000)) throw new Error('Invalid campus areas.');
  if (data.objects !== undefined && (!Array.isArray(data.objects) || data.objects.length > 500)) throw new Error('Invalid campus objects.');
  if (data.vegetation !== undefined && (!Array.isArray(data.vegetation) || data.vegetation.length > 10000 || !data.vegetation.every(feature => feature?.type === 'Feature' && feature?.properties?.kind === 'green' && validGeometry(feature.geometry)))) throw new Error('Invalid vegetation data.');
  if (data.boundary != null && (!Array.isArray(data.boundary) || data.boundary.length < 3 || !data.boundary.every(position))) throw new Error('Invalid campus boundary.');
  const all = new Set();
  for (const record of [...data.buildings, ...data.floors, ...data.points, ...data.edges, ...(data.elements || []), ...(data.roads || []), ...(data.areas || []), ...(data.objects || [])]) {
    if (!record || !uuid.test(record.id) || all.has(record.id)) throw new Error('Each item must have a unique valid ID.');
    all.add(record.id);
  }
  const buildings = new Map(data.buildings.map(b => [b.id, b]));
  const floors = new Map(data.floors.map(f => [f.id, f]));
  const points = new Map(data.points.map(p => [p.id, p]));
  for (const b of data.buildings) if (!name(b.name) || !Number.isFinite(b.height) || b.height <= 0 || (b.floorCount != null && (!Number.isInteger(b.floorCount) || b.floorCount < 1 || b.floorCount > 200)) || !Array.isArray(b.footprint) || b.footprint.length < 3 || !b.footprint.every(position) || (b.geometry !== undefined && !validGeometry(b.geometry)) || (b.source !== undefined && (typeof b.source !== 'string' || b.source.length > 200)) || (b.reviewStatus !== undefined && !['draft', 'verified'].includes(b.reviewStatus)) || (b.heightEstimated !== undefined && typeof b.heightEstimated !== 'boolean') || (b.sourceDate != null && (typeof b.sourceDate !== 'string' || !Number.isFinite(Date.parse(b.sourceDate))))) throw new Error('Invalid building.');
  for (const b of data.buildings) {
    if (b.model != null) {
      if (typeof b.model.data !== 'string' || b.model.data.length > Math.ceil(MAX_GLB_BYTES / 3) * 4 + 32 || !/^data:model\/gltf-binary;base64,[A-Za-z0-9+/]+={0,2}$/.test(b.model.data) || !Number.isFinite(b.model.rotation) || Math.abs(b.model.rotation) > 180) throw new Error('Invalid building model.');
      const bytes = Buffer.from(b.model.data.slice(b.model.data.indexOf(',') + 1), 'base64');
      validateGlbBytes(bytes);
    }
    if (b.skin != null && !['glass', 'brick', 'concrete', 'sand'].includes(b.skin)) throw new Error('Invalid building appearance.');
    if (b.color != null && (typeof b.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(b.color))) throw new Error('Invalid building color.');
    if (b.skinPattern != null && !['brick','windows','concrete'].includes(b.skinPattern)) throw new Error('Invalid building material.');
    if (b.faceSkins !== undefined && (!Array.isArray(b.faceSkins) || b.faceSkins.length > 200 || new Set(b.faceSkins.map(s => s?.face)).size !== b.faceSkins.length || b.faceSkins.some(s => !s || typeof s.face !== 'string' || !/^(outline|[0-9a-f-]{36}):\d+:\d+:\d+$/i.test(s.face) || typeof s.source !== 'string' || s.source.length > 200 || typeof s.image !== 'string' || s.image.length > 200000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(s.image)))) throw new Error('Invalid building face skin.');
    if (b.sections !== undefined && (!Array.isArray(b.sections) || b.sections.length > 100)) throw new Error('Invalid building sections.');
    for (const section of b.sections || []) {
      if (!section || !uuid.test(section.id) || all.has(section.id) || !name(section.name) || !Number.isFinite(section.height) || section.height <= 0 || section.height > 500 || (section.floorCount != null && (!Number.isInteger(section.floorCount) || section.floorCount < 1 || section.floorCount > 200)) || !validGeometry(section.geometry)) throw new Error('Invalid building section.');
      all.add(section.id);
    }
  }
  for (const f of data.floors) if (!name(f.name) || !buildings.has(f.buildingId) || !Number.isInteger(f.level) || (f.outline != null && !validGeometry(f.outline)) || (f.plan != null && (typeof f.plan.image !== 'string' || f.plan.image.length > 1400000 || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(f.plan.image) || !validCorners(f.plan.corners)))) throw new Error('Invalid floor or floor-plan reference.');
  for (const f of data.floors) if (f.elevation != null && (!Number.isFinite(f.elevation) || f.elevation < -1000 || f.elevation > 1000)) throw new Error('Invalid floor elevation.');
  for (const f of data.floors) if (f.blockedVerticals !== undefined && (!Array.isArray(f.blockedVerticals) || f.blockedVerticals.length > 1000 || new Set(f.blockedVerticals).size !== f.blockedVerticals.length || f.blockedVerticals.some(id => { const p = points.get(id), lower = p?.floorId && floors.get(p.floorId); return !p || !['stairs','elevator'].includes(p.kind) || p.buildingId !== f.buildingId || !lower || lower.level >= f.level; }))) throw new Error('Invalid hidden stair or lift.');
  for (const element of data.elements || []) {
    if (!name(element.name) || !['room', 'corridor', 'wall'].includes(element.kind) || !floors.has(element.floorId) || floors.get(element.floorId).buildingId !== element.buildingId || !Array.isArray(element.coordinates) || element.coordinates.length < (element.kind === 'room' ? 3 : 2) || !element.coordinates.every(position)) throw new Error('Invalid floor element or floor reference.');
    if (element.interior !== undefined) {
      if (element.kind !== 'room' || !Array.isArray(element.interior) || element.interior.length > 2000) throw new Error('Invalid room interior.');
      for (const item of element.interior) {
        if (!item || !uuid.test(item.id) || all.has(item.id) || !name(item.name) || !['wall','marker','path'].includes(item.kind) || !Array.isArray(item.coordinates) || (item.kind === 'marker' ? item.coordinates.length !== 1 : item.coordinates.length < 2 || item.coordinates.length > 500) || !item.coordinates.every(p => Array.isArray(p) && p.length === 2 && p.every(n => Number.isFinite(n) && n >= 0 && n <= 1))) throw new Error('Invalid room interior item.');
        all.add(item.id);
      }
    }
  }
  for (const road of data.roads || []) if (!name(road.name) || !Array.isArray(road.coordinates) || road.coordinates.length < 2 || !road.coordinates.every(position) || (road.vehicleAllowed !== undefined && typeof road.vehicleAllowed !== 'boolean') || (road.sourceId !== undefined && (typeof road.sourceId !== 'string' || road.sourceId.length > 250))) throw new Error('Invalid campus road.');
  for (const area of data.areas || []) if (!name(area.name) || !['parking', 'garden', 'playground'].includes(area.kind) || !Array.isArray(area.coordinates) || area.coordinates.length < 3 || !area.coordinates.every(position) || (area.buildingId && !buildings.has(area.buildingId))) throw new Error('Invalid campus area.');
  for (const object of data.objects || []) {
    if (!name(object.name) || !position(object.coordinates) || !['width','depth','height'].every(key => Number.isFinite(object[key]) && object[key] >= 0.1 && object[key] <= 100) || !Number.isFinite(object.rotation) || Math.abs(object.rotation) > 180 || typeof object.preset !== 'string' || object.preset.length > 100 || typeof object.model !== 'string' || object.model.length > Math.ceil(MAX_GLB_BYTES / 3) * 4 + 32 || !/^data:model\/gltf-binary;base64,[A-Za-z0-9+/]+={0,2}$/.test(object.model)) throw new Error('Invalid campus 3D object.');
    validateGlbBytes(Buffer.from(object.model.slice(object.model.indexOf(',') + 1), 'base64'));
  }
  for (const p of data.points) {
    if (!name(p.name) || !position(p.coordinates) || !kinds.has(p.kind)) throw new Error('Invalid navigation point.');
    if (p.stairDesign != null && (p.kind !== 'stairs' || !Number.isInteger(p.stairDesign.flights) || p.stairDesign.flights < 1 || p.stairDesign.flights > 6)) throw new Error('Invalid stair design.');
    if (p.buildingId && !buildings.has(p.buildingId)) throw new Error('Navigation point references an unknown building.');
    if (p.floorId && (!floors.has(p.floorId) || floors.get(p.floorId).buildingId !== p.buildingId)) throw new Error('Navigation point references the wrong floor or building.');
    if (['room-door', 'destination'].includes(p.kind) && !p.floorId) throw new Error('Room doors and destinations require a floor.');
    if (p.kind === 'campus-gate' && (p.floorId || p.buildingId)) throw new Error('A campus gate must be outdoors and not belong to a building.');
    if (p.entranceRole !== undefined && (!['main','side'].includes(p.entranceRole) || !['campus-gate','building-entrance'].includes(p.kind))) throw new Error('Invalid entrance role.');
    if (p.roomId != null && (p.kind !== 'room-door' || !(data.elements || []).some(room => room.id === p.roomId && room.kind === 'room' && room.floorId === p.floorId && room.buildingId === p.buildingId))) throw new Error('A room door must reference a room on the same floor.');
  }
  const pairs = new Set();
  for (const edge of data.edges) {
    const a = points.get(edge.from), b = points.get(edge.to);
    if (!a || !b || a.id === b.id || typeof edge.accessible !== 'boolean') throw new Error('Invalid path connection.');
    const pair = [a.id, b.id].sort().join(':');
    if (pairs.has(pair)) throw new Error('Duplicate path connection.');
    pairs.add(pair);
    if (a.floorId !== b.floorId) {
      if (!a.buildingId || a.buildingId !== b.buildingId) throw new Error('A floor transition must stay in the same building.');
      if (!a.floorId || !b.floorId) {
        if (a.kind !== 'building-entrance' || b.kind !== 'building-entrance') throw new Error('Only a building entrance can connect outdoors to a floor.');
      } else if (a.kind !== b.kind || !['stairs', 'elevator', 'ramp'].includes(a.kind)) throw new Error('Floor transitions require matching stairs, lift, or ramp points.');
    }
  }
  return data;
}
