import { expect, it } from 'vitest';
import { floorHeight } from './floor-elevation';

it('uses measured heights when present and estimates unmeasured floors', () => {
  const floor = { id:'f', buildingId:'b', name:'Floor', level:2 };
  expect(floorHeight(floor)).toBe(6);
  expect(floorHeight({ ...floor, elevation:0 })).toBe(0);
  expect(floorHeight({ ...floor, elevation:-2.5 })).toBe(-2.5);
  expect(floorHeight(undefined)).toBe(0);
});
