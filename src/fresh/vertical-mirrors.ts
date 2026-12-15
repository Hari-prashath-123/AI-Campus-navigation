import type { Campus, Edge, Point } from './model';

const near = (a:Point,b:Point) => Math.hypot((a.coordinates[0]-b.coordinates[0])*Math.cos(a.coordinates[1]*Math.PI/180)*111195,(a.coordinates[1]-b.coordinates[1])*111195) <= 2;

/** Inferred copies are views, not saved points. An explicit point at the same
 * position wins. A floor can stop a shaft there and on every higher level. */
export function verticalMirrors(data: Campus): { points: Point[]; edges: Edge[] } {
  const points: Point[] = [], edges: Edge[] = [], roots: Point[] = [];
  const byFloor = new Map(data.floors.map(f => [f.id, f]));
  const sources = data.points.filter(p => p.floorId && p.buildingId && (p.kind === 'stairs' || p.kind === 'elevator') && byFloor.has(p.floorId)).sort((a,b) => byFloor.get(a.floorId!)!.level - byFloor.get(b.floorId!)!.level);
  for (const source of sources) {
    if (roots.some(root => root.kind === source.kind && root.buildingId === source.buildingId && near(root, source) && !data.floors.some(f => f.buildingId === root.buildingId && f.level <= byFloor.get(source.floorId!)!.level && f.level > byFloor.get(root.floorId!)!.level && f.blockedVerticals?.includes(root.id)))) continue;
    roots.push(source);
    const sourceFloor = byFloor.get(source.floorId!)!;
    let previous = source;
    const above = data.floors.filter(f => f.buildingId === source.buildingId && f.level > sourceFloor.level).sort((a,b) => a.level-b.level);
    for (const floor of above) {
      if (floor.blockedVerticals?.includes(source.id)) break;
      const existing = sources.find(p => p.floorId === floor.id && p.kind === source.kind && near(p,source));
      const point = existing || { ...source, id:`vertical:${source.id}:${floor.id}`, floorId:floor.id, name:`${source.name} · ${floor.name}` };
      if (!existing) points.push(point);
      edges.push({ id:`vertical-edge:${source.id}:${floor.id}`, from:previous.id, to:point.id, accessible:false });
      previous = point;
    }
  }
  return { points, edges };
}

export function hideVertical(data: Campus, id: string): Campus {
  const match = /^vertical:([^:]+):([^:]+)$/.exec(id);
  if (!match || !verticalMirrors(data).points.some(p => p.id === id)) return data;
  const [, sourceId, floorId] = match;
  return { ...data, floors:data.floors.map(f => f.id === floorId ? { ...f, blockedVerticals:[...new Set([...(f.blockedVerticals || []), sourceId])] } : f) };
}

export function removePointOrHideVertical(data: Campus, id: string): Campus {
  if (id.startsWith('vertical:')) return hideVertical(data, id);
  const removed = data.points.find(p => p.id === id);
  let next = { ...data, points:data.points.filter(p => p.id !== id), edges:data.edges.filter(e => e.from !== id && e.to !== id), floors:data.floors.map(f => f.blockedVerticals?.includes(id) ? { ...f, blockedVerticals:f.blockedVerticals.filter(root => root !== id) } : f) };
  if (removed && removed.floorId && ['stairs','elevator'].includes(removed.kind)) for (const mirror of verticalMirrors(next).points.filter(p => p.floorId === removed.floorId && p.buildingId === removed.buildingId && p.kind === removed.kind && near(p,removed))) next = hideVertical(next, mirror.id);
  return next;
}
