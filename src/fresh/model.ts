import { lineGraph } from './line-graph';
import { roomMarkers } from './room-geometry';
import { destinationLabel } from './room-destinations';
import { verticalMirrors } from './vertical-mirrors';

export type Position = [number, number];
export type NodeKind = 'waypoint' | 'campus-gate' | 'building-entrance' | 'room-door' | 'destination' | 'stairs' | 'elevator' | 'ramp';
export interface BuildingSection { id: string; name: string; geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon; height: number; floorCount: number | null }
export interface Building { id: string; name: string; footprint: Position[]; geometry?: GeoJSON.Polygon | GeoJSON.MultiPolygon; sections?: BuildingSection[]; height: number; floorCount?: number | null; source?: string; sourceDate?: string | null; heightEstimated?: boolean; reviewStatus?: 'draft' | 'verified'; skin?: 'glass' | 'brick' | 'concrete' | 'sand' | null; color?: string | null; skinPattern?: 'brick' | 'windows' | 'concrete' | null; faceSkins?: { face:string; image:string; source:string }[]; model?: { data: string; rotation: number } | null }
export interface CampusObject { id:string; name:string; coordinates:Position; width:number; depth:number; height:number; rotation:number; model:string; preset:string }
export interface Floor { id: string; buildingId: string; name: string; level: number; elevation?: number | null; outline?: GeoJSON.Polygon | GeoJSON.MultiPolygon | null; plan?: { image: string; corners: [Position, Position, Position, Position] } | null; blockedVerticals?: string[] }
export interface Point { id: string; name: string; coordinates: Position; floorId: string | null; buildingId: string | null; kind: NodeKind; entranceRole?: 'main' | 'side'; roomId?: string | null; stairDesign?: { flights: number } | null }
export interface Edge { id: string; from: string; to: string; accessible: boolean }
export interface CampusRoad { id: string; name: string; coordinates: Position[]; sourceId?: string; vehicleAllowed?: boolean }
export interface CampusArea { id: string; name: string; kind: 'parking' | 'garden' | 'playground'; coordinates: Position[]; buildingId?: string | null }
export interface RoomInteriorItem { id: string; kind: 'wall' | 'marker' | 'path'; name: string; coordinates: Position[] }
export interface FloorElement { id: string; buildingId: string; floorId: string; name: string; kind: 'room' | 'corridor' | 'wall'; coordinates: Position[]; interior?: RoomInteriorItem[] }
export interface Campus { buildings: Building[]; floors: Floor[]; points: Point[]; edges: Edge[]; roads?: CampusRoad[]; areas?: CampusArea[]; elements?: FloorElement[]; objects?: CampusObject[]; vegetation?: GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon>[]; boundary?: Position[] | null }
export const EMPTY_CAMPUS: Campus = { buildings: [], floors: [], points: [], edges: [] };
export const STORAGE_KEY = 'campus-navigation-v2';

export function removeFloorElements(data: Campus, ids: string[]): Campus {
  const removed = new Set(ids);
  return { ...data, elements: (data.elements || []).filter(item => !removed.has(item.id)), points: data.points.map(point => point.roomId && removed.has(point.roomId) ? { ...point, roomId: null } : point) };
}

export function removeBuilding(data: Campus, buildingId: string): Campus {
  const floorIds = new Set(data.floors.filter(floor => floor.buildingId === buildingId).map(floor => floor.id));
  const removedPoints = new Set(data.points.filter(point => point.buildingId === buildingId || (point.floorId && floorIds.has(point.floorId))).map(point => point.id));
  return { ...data, buildings: data.buildings.filter(building => building.id !== buildingId), floors: data.floors.filter(floor => floor.buildingId !== buildingId), points: data.points.filter(point => !removedPoints.has(point.id)), edges: data.edges.filter(edge => !removedPoints.has(edge.from) && !removedPoints.has(edge.to)), elements: (data.elements || []).filter(element => element.buildingId !== buildingId && !floorIds.has(element.floorId)), ...(data.areas ? { areas: data.areas.map(area => area.buildingId === buildingId ? { ...area, buildingId: null } : area) } : {}) };
}

export function distance(a: Position, b: Position): number {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function connectionError(a: Point, b: Point): string | null {
  if (a.id === b.id) return 'Choose two different points.';
  if (a.floorId === b.floorId) return null;
  if (a.buildingId !== b.buildingId || !a.buildingId) return 'Floor transitions must belong to the same building.';
  if (a.floorId && b.floorId) return a.kind === b.kind && ['stairs', 'elevator', 'ramp'].includes(a.kind) ? null : 'Floor-to-floor connections require matching stairs, lift, or ramp points.';
  if (a.kind !== 'building-entrance' || b.kind !== 'building-entrance') return 'Only matching building entrance points can connect outdoors to a floor.';
  return null;
}

function shortestRoute(points: Map<string, Point>, edges: Edge[], start: string, end: string, accessibleOnly: boolean, excluded = ''): Point[] | null {
  if (!points.has(start) || !points.has(end)) return null;
  const adjacency = new Map<string, Edge[]>();
  for (const edge of edges) { for (const endpoint of [edge.from,edge.to]) { const list = adjacency.get(endpoint); if (list) list.push(edge); else adjacency.set(endpoint,[edge]); } }
  const costs = new Map<string, number>([[start, 0]]);
  const previous = new Map<string, string>();
  const pending = new Set<string>([start]);
  while (pending.size) {
    const current = [...pending].reduce((a, b) => (costs.get(a) ?? Infinity) <= (costs.get(b) ?? Infinity) ? a : b);
    pending.delete(current);
    if (current === end) break;
    for (const edge of adjacency.get(current) || []) {
      if (excluded && edgeKey(edge.from, edge.to) === excluded) continue;
      if (accessibleOnly && !edge.accessible) continue;
      const next = edge.from === current ? edge.to : edge.to === current ? edge.from : null;
      if (!next) continue;
      const from = points.get(current), to = points.get(next);
      if (!from || !to || connectionError(from, to) || (accessibleOnly && (from.kind === 'stairs' || to.kind === 'stairs'))) continue;
      const nextCost = (costs.get(current) ?? Infinity) + distance(from.coordinates, to.coordinates);
      if (nextCost < (costs.get(next) ?? Infinity)) { costs.set(next, nextCost); previous.set(next, current); pending.add(next); }
    }
  }
  if (!costs.has(end)) return null;
  const result: Point[] = [];
  for (let id: string | undefined = end; id; id = previous.get(id)) result.unshift(points.get(id)!);
  return result;
}
const edgeKey = (a: string, b: string) => JSON.stringify([a,b].sort());
export function findRoute(data: Campus, start: string, end: string, accessibleOnly = false, mode: 'walk' | 'car' = 'walk'): Point[] | null {
  const graphData = mode === 'car' ? { ...data, roads:(data.roads || []).filter(r => r.vehicleAllowed), points:data.points.filter(p => !p.floorId), floors:[], elements:[], edges:[] } : data;
  const derived = lineGraph(graphData, mode === 'car');
  return shortestRoute(new Map([...graphData.points, ...derived.points].map(p => [p.id, p])), [...graphData.edges, ...derived.edges], start, end, accessibleOnly);
}

/** Find distinct alternatives through stops, sorted by walking distance. */
export function findRouteOptions(data: Campus, stops: string[], accessibleOnly = false, mode: 'walk' | 'car' = 'walk'): Point[][] {
  if (stops.length < 2 || stops.some((point, i) => i > 0 && point === stops[i - 1])) return [];
  const graphData = mode === 'car' ? { ...data, roads:(data.roads || []).filter(r => r.vehicleAllowed), points:data.points.filter(p => !p.floorId), floors:[], elements:[], edges:[] } : data;
  const derived = lineGraph(graphData, mode === 'car'), points = new Map([...graphData.points, ...derived.points].map(p => [p.id, p])), edges = [...graphData.edges, ...derived.edges];
  const choices = stops.map(value => {
    if (!value.startsWith('area:')) return [value];
    const area = data.areas?.find(item => item.id === value.slice(5));
    return area ? data.points.filter(p => p.kind === 'waypoint' && !p.floorId && p.name.trim().toLocaleLowerCase() === area.name.trim().toLocaleLowerCase()).map(p => p.id) : [];
  });
  if (choices.some(group => !group.length)) return [];
  const length = (path: Point[]) => path.slice(1).reduce((sum, p, i) => sum + distance(path[i].coordinates, p.coordinates), 0);
  const route = (excluded = '') => {
    let current = new Map(choices[0].filter(id => points.has(id)).map(id => [id, { path: [points.get(id)!], cost: 0 }]));
    for (let i = 1; i < choices.length; i++) {
      const next = new Map<string, { path: Point[]; cost: number }>();
      for (const target of choices[i]) for (const [origin, previous] of current) {
        if (origin === target) continue;
        const leg = shortestRoute(points, edges, origin, target, accessibleOnly, excluded);
        if (!leg) continue;
        const cost = previous.cost + length(leg);
        if (!next.has(target) || cost < next.get(target)!.cost) next.set(target, { path: [...previous.path, ...leg.slice(1)], cost });
      }
      current = next; if (!current.size) return null;
    }
    return [...current.values()].sort((a,b) => a.cost-b.cost)[0]?.path || null;
  };
  const first = route(); if (!first) return [];
  const candidates = [first], seen = new Set([first.map(p => p.id).join('|')]);
  const pairs = first.slice(1).map((p, i) => edgeKey(first[i].id, p.id));
  // Limit the number of searches for large maps while sampling the full path.
  const samples = [...new Set(pairs.filter((_, i) => pairs.length <= 36 || i % Math.ceil(pairs.length / 36) === 0))];
  for (const key of samples) { const alternative = route(key); if (!alternative) continue; const signature = alternative.map(p => p.id).join('|'); if (!seen.has(signature)) { seen.add(signature); candidates.push(alternative); } }
  return candidates.sort((a,b) => length(a) - length(b)).slice(0,3);
}

/** Combine named outdoor area waypoints without merging other identically named places. */
export function routeChoices(data: Campus): { id: string; label: string }[] {
  const areas = data.areas || [], areaIds = new Set<string>();
  const options = [...data.points, ...verticalMirrors(data).points, ...roomMarkers(data.elements || [])].flatMap(point => {
    const area = point.kind === 'waypoint' && !point.floorId ? areas.find(a => a.name.trim().toLocaleLowerCase() === point.name.trim().toLocaleLowerCase()) : undefined;
    if (area) { if (areaIds.has(area.id)) return []; areaIds.add(area.id); return [{ id:`area:${area.id}`, label:area.name }]; }
    return [{ id:point.id, label:destinationLabel(data, point) }];
  });
  return options;
}

/** Explain common route failures without inventing connections. */
export function routeFailureMessage(data: Campus, start: string, end: string, accessibleOnly = false): string {
  const available = [...data.points, ...verticalMirrors(data).points, ...roomMarkers(data.elements || [])];
  const startPoint = available.find(point => point.id === start);
  const endPoint = available.find(point => point.id === end);
  if (!startPoint || !endPoint) return 'Choose a starting point and destination that still exist on this campus.';
  if (accessibleOnly && findRoute(data, start, end, false)) return 'A route exists, but its paths have not all been verified as accessible. Add verified accessible connections in the editor or turn off Accessible paths only.';
  const graph = lineGraph(data);
  const points = new Map([...data.points, ...graph.points].map(point => [point.id, point]));
  const edges = [...data.edges, ...graph.edges];
  const connected = (id: string) => edges.some(edge => {
    if (edge.from !== id && edge.to !== id) return false;
    const a = points.get(edge.from), b = points.get(edge.to);
    return !!a && !!b && !connectionError(a, b) && (!accessibleOnly || (edge.accessible && a.kind !== 'stairs' && b.kind !== 'stairs'));
  });
  const hint = (point: Point) => point.id.startsWith('room-marker:') ? 'a path inside its room' : point.floorId ? 'a corridor on its floor' : 'a campus road';
  if (!connected(start)) return `Starting point “${startPoint.name}” is not connected to ${hint(startPoint)}. Place it within 2 m of the line or connect it in the editor.`;
  if (!connected(end)) return `Destination “${endPoint.name}” is not connected to ${hint(endPoint)}. Place it within 2 m of the line or connect it in the editor.`;
  return 'The starting point and destination are on separate path networks. Check road and corridor branches, building entrances, and connections between floors.';
}
