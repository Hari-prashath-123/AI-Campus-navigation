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
  if (data.vegetation !== undefined && (!Array.isArray(data.vegetation) || data.vegetation.length > 10000 || !data.vegetation.every(feature => feature?.type === 'Feature' && feature?.properties?.kind === 'green' && validGeometry(feature.geometry)))) throw new Error('Invalid vegetation data.');
  if (data.boundary != null && (!Array.isArray(data.boundary) || data.boundary.length < 3 || !data.boundary.every(position))) throw new Error('Invalid campus boundary.');
  const all = new Set();
  for (const record of [...data.buildings, ...data.floors, ...data.points, ...data.edges, ...(data.elements || []), ...(data.roads || [])]) {
    if (!record || !uuid.test(record.id) || all.has(record.id)) throw new Error('Each item must have a unique valid ID.');
    all.add(record.id);
  }
  const buildings = new Map(data.buildings.map(b => [b.id, b]));
  const floors = new Map(data.floors.map(f => [f.id, f]));
  const points = new Map(data.points.map(p => [p.id, p]));
  for (const b of data.buildings) if (!name(b.name) || !Number.isFinite(b.height) || b.height <= 0 || (b.floorCount != null && (!Number.isInteger(b.floorCount) || b.floorCount < 1 || b.floorCount > 200)) || !Array.isArray(b.footprint) || b.footprint.length < 3 || !b.footprint.every(position) || (b.geometry !== undefined && !validGeometry(b.geometry)) || (b.source !== undefined && (typeof b.source !== 'string' || b.source.length > 200)) || (b.reviewStatus !== undefined && !['draft', 'verified'].includes(b.reviewStatus)) || (b.heightEstimated !== undefined && typeof b.heightEstimated !== 'boolean') || (b.sourceDate != null && (typeof b.sourceDate !== 'string' || !Number.isFinite(Date.parse(b.sourceDate))))) throw new Error('Invalid building.');
  for (const b of data.buildings) {
    if (b.sections !== undefined && (!Array.isArray(b.sections) || b.sections.length > 100)) throw new Error('Invalid building sections.');
    for (const section of b.sections || []) {
      if (!section || !uuid.test(section.id) || all.has(section.id) || !name(section.name) || !Number.isFinite(section.height) || section.height <= 0 || section.height > 500 || (section.floorCount != null && (!Number.isInteger(section.floorCount) || section.floorCount < 1 || section.floorCount > 200)) || !validGeometry(section.geometry)) throw new Error('Invalid building section.');
      all.add(section.id);
    }
  }
  for (const f of data.floors) if (!name(f.name) || !buildings.has(f.buildingId) || !Number.isInteger(f.level) || (f.outline != null && !validGeometry(f.outline)) || (f.plan != null && (typeof f.plan.image !== 'string' || f.plan.image.length > 1400000 || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(f.plan.image) || !validCorners(f.plan.corners)))) throw new Error('Invalid floor or floor-plan reference.');
  for (const element of data.elements || []) {
    if (!name(element.name) || !['room', 'corridor', 'wall'].includes(element.kind) || !floors.has(element.floorId) || floors.get(element.floorId).buildingId !== element.buildingId || !Array.isArray(element.coordinates) || element.coordinates.length < (element.kind === 'room' ? 3 : 2) || !element.coordinates.every(position)) throw new Error('Invalid floor element or floor reference.');
  }
  for (const road of data.roads || []) if (!name(road.name) || !Array.isArray(road.coordinates) || road.coordinates.length < 2 || !road.coordinates.every(position) || (road.sourceId !== undefined && (typeof road.sourceId !== 'string' || road.sourceId.length > 250))) throw new Error('Invalid campus road.');
  for (const p of data.points) {
    if (!name(p.name) || !position(p.coordinates) || !kinds.has(p.kind)) throw new Error('Invalid navigation point.');
    if (p.buildingId && !buildings.has(p.buildingId)) throw new Error('Navigation point references an unknown building.');
    if (p.floorId && (!floors.has(p.floorId) || floors.get(p.floorId).buildingId !== p.buildingId)) throw new Error('Navigation point references the wrong floor or building.');
    if (['room-door', 'destination'].includes(p.kind) && !p.floorId) throw new Error('Room doors and destinations require a floor.');
    if (p.kind === 'campus-gate' && (p.floorId || p.buildingId)) throw new Error('A campus gate must be outdoors and not belong to a building.');
    if (p.entranceRole !== undefined && (!['main','side'].includes(p.entranceRole) || !['campus-gate','building-entrance'].includes(p.kind))) throw new Error('Invalid entrance role.');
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
