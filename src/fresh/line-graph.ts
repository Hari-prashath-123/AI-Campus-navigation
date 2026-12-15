import type { Campus, Edge, Point, Position } from './model';
import { mirroredEntrances } from './entrance-mirrors';
import { roomMarkers, roomPosition } from './room-geometry';
import { roomForDoor } from './room-destinations';
import { verticalMirrors } from './vertical-mirrors';

// Geometry remains the source of truth. These nodes are transient and are rebuilt
// for each route, so editing or erasing a line cannot leave old graph edges behind.
type Cut = { t: number; id: string };
type Segment = { a: Position; b: Position; floorId: string | null; buildingId: string | null; roomId: string | null; name: string; lineId: string; first: boolean; last: boolean; cuts: Cut[] };
const METRES = 111_195;
const key = (p: Position, floor: string | null) => `${floor || 'outdoor'}:${p[0].toFixed(8)}:${p[1].toFixed(8)}`;
const interpolate = (a: Position, b: Position, t: number): Position => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const cross = (ax: number, ay: number, bx: number, by: number) => ax * by - ay * bx;

export function lineGraph(data: Campus, carOnly = false): { points: Point[]; edges: Edge[] } {
  const segments: Segment[] = [];
  const addLine = (coordinates: Position[], floorId: string | null, buildingId: string | null, name: string, lineId: string, roomId: string | null = null) => {
    for (let i = 1; i < coordinates.length; i++) {
      const a = coordinates[i - 1], b = coordinates[i];
      if (a[0] === b[0] && a[1] === b[1]) continue;
      segments.push({ a, b, floorId, buildingId, roomId, name, lineId, first: i === 1, last: i === coordinates.length - 1, cuts: [] });
    }
  };
  for (const road of data.roads || []) addLine(road.coordinates, null, null, road.name, road.id);
  for (const element of data.elements || []) if (element.kind === 'corridor') addLine(element.coordinates, element.floorId, element.buildingId, element.name, element.id);
  for (const room of data.elements || []) if (room.kind === 'room') for (const item of room.interior || []) if (item.kind === 'path') addLine(item.coordinates.map(position => roomPosition(room, position)), room.floorId, room.buildingId, item.name, item.id, room.id);
  if (segments.length > 3000) throw new Error('This map has more than 3,000 road and corridor segments. Simplify the drawn lines before calculating a route.');
  const points = new Map<string, Point>();
  const edges: Edge[] = [];
  const mirrors = mirroredEntrances(data);
  const vertical = verticalMirrors(data);
  const markers = roomMarkers(data.elements || []);
  for (const marker of markers) points.set(marker.id, marker);
  for (const point of vertical.points) points.set(point.id, point);
  edges.push(...vertical.edges);
  for (const pair of mirrors) { points.set(pair.inside.id, pair.inside); edges.push({ id: `mirror-edge:${pair.outside.id}`, from: pair.outside.id, to: pair.inside.id, accessible: false }); }
  const cut = (s: Segment, t: number, position: Position) => {
    const id = `line:${key(position, s.floorId)}:${s.roomId || 'public'}`;
    if (!points.has(id)) points.set(id, { id, name: s.name, kind: 'waypoint', coordinates: position, floorId: s.floorId, buildingId: s.buildingId });
    s.cuts.push({ t: Math.max(0, Math.min(1, t)), id });
    return id;
  };
  for (const s of segments) { cut(s, 0, s.a); cut(s, 1, s.b); }
  // Connect actual line intersections on the same map level, never across floors.
  for (let i = 0; i < segments.length; i++) for (let j = i + 1; j < segments.length; j++) {
    const x = segments[i], y = segments[j];
    if (x.floorId !== y.floorId || x.buildingId !== y.buildingId || x.roomId !== y.roomId) continue;
    if (Math.max(x.a[0], x.b[0]) < Math.min(y.a[0], y.b[0]) || Math.max(y.a[0], y.b[0]) < Math.min(x.a[0], x.b[0]) || Math.max(x.a[1], x.b[1]) < Math.min(y.a[1], y.b[1]) || Math.max(y.a[1], y.b[1]) < Math.min(x.a[1], x.b[1])) continue;
    const rx = x.b[0] - x.a[0], ry = x.b[1] - x.a[1], sx = y.b[0] - y.a[0], sy = y.b[1] - y.a[1];
    const denominator = cross(rx, ry, sx, sy);
    const qx = y.a[0] - x.a[0], qy = y.a[1] - x.a[1];
    if (Math.abs(denominator) < 1e-20) {
      // Collinear lines need cuts at each overlapping endpoint as well.
      if (Math.abs(cross(qx, qy, rx, ry)) > 1e-20) continue;
      const rr = rx * rx + ry * ry, ss = sx * sx + sy * sy;
      for (const position of [y.a, y.b]) {
        const t = ((position[0] - x.a[0]) * rx + (position[1] - x.a[1]) * ry) / rr;
        if (t >= 0 && t <= 1) { cut(x, t, position); cut(y, position === y.a ? 0 : 1, position); }
      }
      for (const position of [x.a, x.b]) {
        const u = ((position[0] - y.a[0]) * sx + (position[1] - y.a[1]) * sy) / ss;
        if (u >= 0 && u <= 1) { cut(y, u, position); cut(x, position === x.a ? 0 : 1, position); }
      }
      continue;
    }
    const t = cross(qx, qy, sx, sy) / denominator, u = cross(qx, qy, rx, ry) / denominator;
    if (t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9) { const position = interpolate(x.a, x.b, Math.max(0, Math.min(1, t))); cut(x, t, position); cut(y, u, position); }
  }
  // Close small gaps between separately drawn line endpoints and another line.
  // Never join different floors or two interior positions merely by proximity.
  let gapId = 0;
  for (const s of segments) for (const position of [s.first ? s.a : null, s.last ? s.b : null]) {
    if (!position) continue;
    const lonScale = Math.cos(position[1] * Math.PI / 180) * METRES;
    let best: { segment: Segment; t: number; metres: number; position: Position } | null = null;
    for (const target of segments) {
      if (target.lineId === s.lineId || target.floorId !== s.floorId || target.buildingId !== s.buildingId || target.roomId !== s.roomId) continue;
      const dx = (target.b[0] - target.a[0]) * lonScale, dy = (target.b[1] - target.a[1]) * METRES;
      const px = (position[0] - target.a[0]) * lonScale, py = (position[1] - target.a[1]) * METRES;
      const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy)));
      const metres = Math.hypot(px - t * dx, py - t * dy);
      if (metres <= 2 && (!best || metres < best.metres)) best = { segment: target, t, metres, position: interpolate(target.a, target.b, t) };
    }
    if (best) {
      const from = cut(s, position === s.a ? 0 : 1, position), to = cut(best.segment, best.t, best.position);
      if (from !== to) edges.push({ id: `gap:${gapId++}`, from, to, accessible: false });
    }
  }
  // A unique, labelled outdoor/ground-floor pair at the same physical doorway
  // can be connected without an extra click. Never infer a choice among multiple
  // entrances; existing explicit links take precedence.
  const entranceGroups = new Map<string, { outside: Point[]; inside: Point[] }>();
  const floors = new Map(data.floors.map(floor => [floor.id, floor]));
  const explicitEntrancePoints = new Set(data.edges.flatMap(edge => {
    const a = data.points.find(point => point.id === edge.from), b = data.points.find(point => point.id === edge.to);
    return a && b && a.kind === 'building-entrance' && b.kind === 'building-entrance' && a.floorId !== b.floorId ? [a.id, b.id] : [];
  }));
  for (const point of data.points) {
    if (point.kind !== 'building-entrance' || !point.buildingId || !point.entranceRole || explicitEntrancePoints.has(point.id)) continue;
    if (point.floorId && (floors.get(point.floorId)?.buildingId !== point.buildingId || floors.get(point.floorId)?.level !== 0)) continue;
    const groupId = `${point.buildingId}:${point.entranceRole}`;
    const group = entranceGroups.get(groupId) || { outside: [], inside: [] };
    (point.floorId ? group.inside : group.outside).push(point); entranceGroups.set(groupId, group);
  }
  for (const group of entranceGroups.values()) {
    if (group.outside.length !== 1 || group.inside.length !== 1) continue;
    const a = group.outside[0], b = group.inside[0];
    const metres = Math.hypot((a.coordinates[0] - b.coordinates[0]) * Math.cos(a.coordinates[1] * Math.PI / 180) * METRES, (a.coordinates[1] - b.coordinates[1]) * METRES);
    if (metres <= 2) edges.push({ id: `entrance-anchor:${a.id}:${b.id}`, from: a.id, to: b.id, accessible: false });
  }
  // Join a declared point only to the nearest line in its own view. A short
  // connector accommodates mouse placement but never jumps across a floor.
  for (const p of [...data.points, ...mirrors.map(pair => pair.inside), ...vertical.points, ...markers]) {
    // A room destination must be explicitly connected through its door; proximity
    // to a corridor alone does not prove that a wall can be crossed.
    if (p.kind === 'destination') {
      // A destination placed at a room door may join that door, but never a
      // corridor or another building's entrance merely because it is nearby.
      let nearest: { point: Point; metres: number } | null = null;
      for (const door of data.points) {
        if (door.kind !== 'room-door' || door.floorId !== p.floorId || door.buildingId !== p.buildingId) continue;
        const metres = Math.hypot((door.coordinates[0] - p.coordinates[0]) * Math.cos(p.coordinates[1] * Math.PI / 180) * METRES, (door.coordinates[1] - p.coordinates[1]) * METRES);
        if (metres <= 1 && (!nearest || metres < nearest.metres)) nearest = { point: door, metres };
      }
      if (nearest) edges.push({ id: `door-anchor:${p.id}`, from: p.id, to: nearest.point.id, accessible: false });
      continue;
    }
    // Outdoor-area access points are attached to their nearest road even when
    // the point is outside the normal two-metre placement tolerance. The
    // inferred straight connector is not verified accessible.
    const areaAccess = !p.floorId && p.kind === 'waypoint' && (data.areas || []).some(area => area.name.trim().toLocaleLowerCase() === p.name.trim().toLocaleLowerCase());
    const pointRoom = p.kind === 'room-door' ? roomForDoor(data, p)?.id || null : p.id.startsWith('room-marker:') ? p.roomId || null : null;
    const bestByScope = new Map<string, { segment: Segment; t: number; position: Position; metres: number }>();
    const lonScale = Math.cos(p.coordinates[1] * Math.PI / 180) * METRES;
    for (const s of segments) {
      if (p.floorId !== s.floorId || (p.floorId && p.buildingId !== s.buildingId)) continue;
      if (s.roomId && s.roomId !== pointRoom) continue;
      if (!s.roomId && p.id.startsWith('room-marker:')) continue;
      const dx = (s.b[0] - s.a[0]) * lonScale, dy = (s.b[1] - s.a[1]) * METRES;
      const px = (p.coordinates[0] - s.a[0]) * lonScale, py = (p.coordinates[1] - s.a[1]) * METRES;
      const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy)));
      const metres = Math.hypot(px - t * dx, py - t * dy);
      const scope = s.roomId || 'public', best = bestByScope.get(scope);
      if (((areaAccess && !carOnly) || metres <= 2) && (!best || metres < best.metres)) bestByScope.set(scope, { segment: s, t, position: interpolate(s.a, s.b, t), metres });
    }
    for (const [scope, best] of bestByScope) edges.push({ id: `anchor:${p.id}:${scope}`, from: p.id, to: cut(best.segment, best.t, best.position), accessible: false });
  }
  let next = 0;
  for (const s of segments) {
    s.cuts.sort((a, b) => a.t - b.t);
    for (let i = 1; i < s.cuts.length; i++) {
      const a = s.cuts[i - 1], b = s.cuts[i];
      if (a.id !== b.id) edges.push({ id: `line-edge:${next++}`, from: a.id, to: b.id, accessible: false });
    }
  }
  return { points: [...points.values()], edges };
}
