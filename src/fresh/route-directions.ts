import { distance, type Building, type Floor, type Point } from './model';

export function routeViews(route: Point[], buildings: Building[], floors: Floor[]): { floorId: string; buildingId: string; label: string }[] {
  const views: { floorId: string; buildingId: string; label: string }[] = [];
  for (const point of route) {
    const floorId = point.floorId || '', buildingId = floorId ? point.buildingId || '' : '';
    if (views.at(-1)?.floorId === floorId && views.at(-1)?.buildingId === buildingId) continue;
    const floor = floors.find(item => item.id === floorId), building = buildings.find(item => item.id === buildingId);
    views.push({ floorId, buildingId, label: floorId ? `${building?.name || 'Building'} · ${floor?.name || 'Floor'}` : 'Campus' });
  }
  return views;
}

/** Static instructions derived from the same ordered points used to draw the route. */
export function routeDirections(route: Point[], buildings: Building[], floors: Floor[]): string[] {
  if (!route.length) return [];
  const buildingName = (point: Point) => buildings.find(item => item.id === point.buildingId)?.name || 'building';
  const floorName = (point: Point) => floors.find(item => item.id === point.floorId)?.name || 'the selected floor';
  const directions = [`Start at ${route[0].name}`];
  let previousVector: [number, number] | null = null;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i];
    if (a.floorId !== b.floorId) {
      if (!a.floorId && b.floorId) directions.push(`Enter ${buildingName(b)} · ${floorName(b)}`);
      else if (a.floorId && !b.floorId) directions.push(`Exit ${buildingName(a)} to the campus`);
      else if (a.floorId && b.floorId) directions.push(`${a.kind === 'elevator' ? 'Take the lift' : a.kind === 'stairs' ? 'Take the stairs' : a.kind === 'ramp' ? 'Use the ramp' : 'Continue'} to ${floorName(b)}`);
      previousVector = null;
      continue;
    }
    if (distance(a.coordinates, b.coordinates) < 1) continue;
    const lat = (a.coordinates[1] + b.coordinates[1]) / 2 * Math.PI / 180;
    const vector: [number, number] = [(b.coordinates[0] - a.coordinates[0]) * Math.cos(lat), b.coordinates[1] - a.coordinates[1]];
    if (previousVector) {
      const cross = previousVector[0] * vector[1] - previousVector[1] * vector[0];
      const dot = previousVector[0] * vector[0] + previousVector[1] * vector[1];
      const angle = Math.atan2(cross, dot) * 180 / Math.PI;
      if (Math.abs(angle) >= 40) directions.push(Math.abs(angle) >= 150 ? 'Turn around' : angle > 0 ? 'Turn left' : 'Turn right');
    }
    previousVector = vector;
  }
  directions.push(`Arrive at ${route[route.length - 1].name}`);
  return directions;
}
