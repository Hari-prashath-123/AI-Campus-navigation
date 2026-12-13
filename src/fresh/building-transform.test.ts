import { describe, expect, it } from 'vitest';
import { transformBuilding } from './building-transform';
import type { Campus } from './model';

describe('building transforms', () => {
  it('moves only the selected building and its indoor and entrance geometry', () => {
    const data: Campus = {
      buildings: [{ id: 'a', name: 'A', height: 10, footprint: [[1,1],[2,1],[1,2]] }, { id: 'b', name: 'B', height: 10, footprint: [[5,5],[6,5],[5,6]] }],
      floors: [{ id: 'f', buildingId: 'a', name: 'Ground', level: 0, plan: { image: 'data:image/png;base64,AA==', corners: [[1,1],[2,1],[2,2],[1,2]] } }],
      points: [{ id: 'door', name: 'Door', kind: 'room-door', buildingId: 'a', floorId: 'f', coordinates: [1,1] }, { id: 'gate', name: 'Gate', kind: 'campus-gate', buildingId: null, floorId: null, coordinates: [0,0] }],
      elements: [{ id: 'room', name: 'Room', kind: 'room', buildingId: 'a', floorId: 'f', coordinates: [[1,1],[2,1],[1,2]] }], edges: [],
    };
    const moved = transformBuilding(data, 'a', ([x,y]) => [x+3,y+4]);
    expect(moved.buildings[0].footprint[0]).toEqual([4,5]);
    expect(moved.floors[0].plan?.corners[0]).toEqual([4,5]);
    expect(moved.points[0].coordinates).toEqual([4,5]);
    expect(moved.elements?.[0].coordinates[0]).toEqual([4,5]);
    expect(moved.points[1].coordinates).toEqual([0,0]);
    expect(moved.buildings[1]).toEqual(data.buildings[1]);
  });
});
