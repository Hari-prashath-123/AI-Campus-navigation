import { expect, it } from 'vitest';
import { stairView } from './stair-view';
import type { Point } from './model';
it('renders the saved number of stair flights on a floor', () => {
  const point: Point = { id:'s', name:'Stairs', kind:'stairs', floorId:'f', buildingId:'b', coordinates:[78,10], stairDesign:{ flights:3 } };
  const features = stairView([point]); expect(features).toHaveLength(18);
  expect(features[0].properties?.height).toBeLessThan(features[17].properties?.height);
});
