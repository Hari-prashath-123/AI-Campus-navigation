import { expect, it } from 'vitest';
import { floorCutaway } from './floor-cutaway';
it('creates wall strips for the selected floor without filling the interior', () => {
  const outline: GeoJSON.Polygon = { type:'Polygon', coordinates:[[[78,10],[78.0001,10],[78.0001,10.0001],[78,10.0001],[78,10]]] };
  const walls = floorCutaway(outline,[{ id:'w', kind:'wall', name:'Wall', buildingId:'b', floorId:'f', coordinates:[[78.00002,10.00002],[78.00008,10.00002]] }]);
  expect(walls).toHaveLength(5);
  expect(walls.every(wall => wall.geometry?.type === 'Polygon')).toBe(true);
});
