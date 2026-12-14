import { distance, type Campus, type Point } from './model';

// A mirrored doorway is a view and routing node, not another saved entrance.
// Existing indoor entrances and explicitly connected doors take precedence.
export function mirroredEntrances(data: Campus): { outside: Point; inside: Point }[] {
  const result: { outside: Point; inside: Point }[] = [];
  for (const outside of data.points) {
    if (outside.kind !== 'building-entrance' || outside.floorId || !outside.buildingId) continue;
    const ground = data.floors.filter(floor => floor.buildingId === outside.buildingId && floor.level === 0);
    if (ground.length !== 1) continue;
    const linked = data.edges.some(edge => {
      const otherId = edge.from === outside.id ? edge.to : edge.to === outside.id ? edge.from : '';
      return data.points.some(point => point.id === otherId && point.kind === 'building-entrance' && point.buildingId === outside.buildingId && point.floorId);
    });
    const existing = data.points.some(point => point.kind === 'building-entrance' && point.buildingId === outside.buildingId && point.floorId === ground[0].id && (!outside.entranceRole || !point.entranceRole || outside.entranceRole === point.entranceRole) && distance(point.coordinates, outside.coordinates) <= 2);
    if (linked || existing) continue;
    result.push({ outside, inside: { ...outside, id: `mirror:${outside.id}`, floorId: ground[0].id } });
  }
  return result;
}
