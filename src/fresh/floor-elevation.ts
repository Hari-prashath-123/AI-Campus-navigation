import type { Floor } from './model';

/** Elevations are relative to campus ground; absent measurements are estimates. */
export function floorHeight(floor: Floor | undefined): number {
  return floor ? floor.elevation ?? floor.level * 3 : 0;
}
