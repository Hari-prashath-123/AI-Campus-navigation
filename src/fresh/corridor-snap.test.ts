import { describe, expect, it } from 'vitest';
import { corridorSnap } from './corridor-snap';
import { findRoute, type Campus } from './model';

const campus: Campus = {
  buildings: [], floors: [], edges: [],
  points: [{ id: 'lift', kind: 'elevator', name: 'Lift', buildingId: 'b', floorId: 'f', coordinates: [78.00005, 10.00002] }, { id: 'start', kind: 'building-entrance', name: 'Entrance', buildingId: 'b', floorId: 'f', coordinates: [78, 10] }, { id: 'other', kind: 'stairs', name: 'Other floor', buildingId: 'b', floorId: 'other', coordinates: [78.00005, 10.00002] }],
  elements: [{ id: 'hall', buildingId: 'b', floorId: 'f', kind: 'corridor', name: 'Main hall', coordinates: [[78,10],[78.0001,10]] }],
};
describe('corridor branch snapping', () => {
  it('snaps to the middle of a corridor and a lift on the same floor', () => {
    const branch = corridorSnap(campus, 'b', 'f', [78.00005,10.000001]);
    expect(branch?.kind).toBe('corridor'); expect(branch?.name).toBe('Main hall'); expect(branch?.coordinates[1]).toBe(10);
    expect(corridorSnap(campus, 'b', 'f', [78.00005,10.000021])?.name).toBe('Lift');
    expect(corridorSnap(campus, 'b', 'different', [78.00005,10])).toBeNull();
  });
  it('routes from an existing corridor through a branch to a lift without manual edges', () => {
    const branchStart = corridorSnap(campus, 'b', 'f', [78.00005,10.000001])!.coordinates;
    const branchEnd = corridorSnap(campus, 'b', 'f', [78.00005,10.000021])!.coordinates;
    const updated: Campus = { ...campus, elements: [...campus.elements!, { id: 'branch', buildingId: 'b', floorId: 'f', kind: 'corridor', name: 'Main hall', coordinates: [branchStart, branchEnd] }] };
    expect(findRoute(updated, 'start', 'lift')?.map(p => p.id)).toEqual(expect.arrayContaining(['start','lift']));
    expect(findRoute({ ...campus }, 'start', 'lift')).toBeNull();
  });
});
