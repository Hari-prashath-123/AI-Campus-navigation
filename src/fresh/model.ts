import { lineGraph } from './line-graph';

export type Position = [number, number];
export type NodeKind = 'waypoint' | 'campus-gate' | 'building-entrance' | 'room-door' | 'destination' | 'stairs' | 'elevator' | 'ramp';
export interface BuildingSection { id: string; name: string; geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon; height: number; floorCount: number | null }
export interface Building { id: string; name: string; footprint: Position[]; geometry?: GeoJSON.Polygon | GeoJSON.MultiPolygon; sections?: BuildingSection[]; height: number; floorCount?: number | null; source?: string; sourceDate?: string | null; heightEstimated?: boolean; reviewStatus?: 'draft' | 'verified' }
export interface Floor { id: string; buildingId: string; name: string; level: number; outline?: GeoJSON.Polygon | GeoJSON.MultiPolygon | null; plan?: { image: string; corners: [Position, Position, Position, Position] } | null }
export interface Point { id: string; name: string; coordinates: Position; floorId: string | null; buildingId: string | null; kind: NodeKind; entranceRole?: 'main' | 'side' }
export interface Edge { id: string; from: string; to: string; accessible: boolean }
export interface CampusRoad { id: string; name: string; coordinates: Position[]; sourceId?: string }
export interface FloorElement { id: string; buildingId: string; floorId: string; name: string; kind: 'room' | 'corridor' | 'wall'; coordinates: Position[] }
export interface Campus { buildings: Building[]; floors: Floor[]; points: Point[]; edges: Edge[]; roads?: CampusRoad[]; elements?: FloorElement[]; vegetation?: GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon>[]; boundary?: Position[] | null }
export const EMPTY_CAMPUS: Campus = { buildings: [], floors: [], points: [], edges: [] };
export const STORAGE_KEY = 'campus-navigation-v2';

export function removeBuilding(data: Campus, buildingId: string): Campus {
  const floorIds = new Set(data.floors.filter(floor => floor.buildingId === buildingId).map(floor => floor.id));
  const removedPoints = new Set(data.points.filter(point => point.buildingId === buildingId || (point.floorId && floorIds.has(point.floorId))).map(point => point.id));
  return { ...data, buildings: data.buildings.filter(building => building.id !== buildingId), floors: data.floors.filter(floor => floor.buildingId !== buildingId), points: data.points.filter(point => !removedPoints.has(point.id)), edges: data.edges.filter(edge => !removedPoints.has(edge.from) && !removedPoints.has(edge.to)), elements: (data.elements || []).filter(element => element.buildingId !== buildingId && !floorIds.has(element.floorId)) };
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

export function findRoute(data: Campus, start: string, end: string, accessibleOnly = false): Point[] | null {
  const derived = lineGraph(data);
  const points = new Map([...data.points, ...derived.points].map(p => [p.id, p]));
  const edges = [...data.edges, ...derived.edges];
  if (!points.has(start) || !points.has(end)) return null;
  const costs = new Map<string, number>([[start, 0]]);
  const previous = new Map<string, string>();
  const pending = new Set<string>([start]);
  while (pending.size) {
    const current = [...pending].reduce((a, b) => (costs.get(a) ?? Infinity) <= (costs.get(b) ?? Infinity) ? a : b);
    pending.delete(current);
    if (current === end) break;
    for (const edge of edges) {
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
