import { useMemo } from 'react';
import type { Campus, Point, Position } from './model';

export function minimapRoute(route: Point[] | null, floorId: string): [Position, Position][] {
  return (route || []).slice(1).flatMap((point, i) => { const before = route![i]; return (before.floorId || '') === floorId && (point.floorId || '') === floorId ? [[before.coordinates, point.coordinates] as [Position, Position]] : []; });
}

export function Minimap({ data, floorId, buildingId, route }: { data: Campus; floorId: string; buildingId: string; route: Point[] | null }) {
  const { shapes, paths, segments, project, name } = useMemo(() => {
    const roomShapes = (data.elements || []).filter(e => e.floorId === floorId && e.kind === 'room');
    const floor = data.floors.find(f => f.id === floorId);
    const building = data.buildings.find(b => b.id === buildingId);
    const polygons = (geometry?: GeoJSON.Polygon | GeoJSON.MultiPolygon, fallback: Position[] = []): Position[][][] => geometry ? (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates).map(poly => poly.map(ring => ring.map(p => [p[0],p[1]] as Position))) : fallback.length ? [[fallback]] : [];
    const outline = floor?.outline ? polygons(floor.outline) : polygons(building?.geometry, building?.footprint);
    const shapes = floorId ? [...outline, ...roomShapes.map(e => [e.coordinates])] : data.buildings.flatMap(b => polygons(b.geometry, b.footprint));
    const paths = floorId ? (data.elements || []).filter(e => e.floorId === floorId && e.kind === 'corridor').map(e => e.coordinates) : (data.roads || []).map(r => r.coordinates);
    const segments = minimapRoute(route, floorId);
    const points = [...(floorId ? [] : data.boundary || []), ...shapes.flat(2), ...paths.flat(), ...segments.flat()];
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const width = (maxX-minX) * Math.cos((minY+maxY)/2*Math.PI/180), height = maxY-minY;
    const scale = Math.min(200 / (width || 1), 140 / (height || 1));
    const project = ([x,y]: Position): Position => [110 + (x-(minX+maxX)/2)*Math.cos((minY+maxY)/2*Math.PI/180)*scale, 80 - (y-(minY+maxY)/2)*scale];
    return { shapes, paths, segments, project, name: floor ? `${building?.name || 'Building'} · ${floor.name}` : 'Campus overview' };
  }, [data, floorId, buildingId, route]);
  const svgPoints = (points: Position[]) => points.map(p => project(p).join(',')).join(' ');
  return <div className="fresh-minimap" aria-label={`${name} minimap`}><div>{name}</div><svg viewBox="0 0 220 160" role="img" aria-label="Overview showing the current map and route">{shapes.filter(shape => shape[0]?.length >= 3).map((shape,i) => <path key={i} d={shape.map(ring => `M ${ring.map(p => project(p).join(' ')).join(' L ')} Z`).join(' ')} fillRule="evenodd" fill={floorId && i > 0 ? '#8fc9b8' : '#a8b7c8'} stroke="#8294a8" strokeWidth="1" />)}{paths.map((path,i) => <polyline key={i} points={svgPoints(path)} fill="none" stroke="#dce5ed" strokeWidth="4" strokeLinecap="round" />)}{segments.map((segment,i) => <polyline key={i} points={svgPoints(segment)} fill="none" stroke="#f1468b" strokeWidth="3" strokeLinecap="round" />)}</svg></div>;
}
