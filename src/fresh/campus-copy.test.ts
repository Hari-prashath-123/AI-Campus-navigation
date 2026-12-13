import { describe, expect, it } from 'vitest';
import { copySelectedCampus } from './campus-copy';
import type { Campus } from './model';

describe('copying selected buildings into a campus', () => {
  it('copies only selected buildings and remaps every linked record', () => {
    const data: Campus = {
      buildings: [{ id: 'a', name: 'A', height: 12, footprint: [[0,0],[1,0],[1,1]], sections: [{ id: 'section', name: 'Front', height: 12, floorCount: 4, geometry: { type: 'Polygon', coordinates: [[[0,0],[1,0],[1,1],[0,0]]] } }] }, { id: 'b', name: 'B', height: 8, footprint: [[2,0],[3,0],[3,1]] }],
      floors: [{ id: 'f', buildingId: 'a', name: 'Ground', level: 0 }],
      points: [{ id: 'p', buildingId: 'a', floorId: 'f', name: 'Door', kind: 'room-door', coordinates: [0,0] }, { id: 'q', buildingId: 'a', floorId: 'f', name: 'Hall', kind: 'waypoint', coordinates: [0,1] }],
      edges: [{ id: 'e', from: 'p', to: 'q', accessible: true }],
      elements: [{ id: 'room', buildingId: 'a', floorId: 'f', name: 'Lab', kind: 'room', coordinates: [[0,0],[1,0],[1,1]] }],
    };
    let n = 0; const copy = copySelectedCampus(data, ['a'], () => `copy-${++n}`);
    expect(copy.buildings).toHaveLength(1); expect(copy.buildings[0].id).not.toBe('a');
    expect(copy.buildings[0].sections?.[0].id).not.toBe('section');
    expect(copy.floors[0].buildingId).toBe(copy.buildings[0].id);
    expect(copy.elements?.[0].floorId).toBe(copy.floors[0].id);
    expect(copy.points[0].floorId).toBe(copy.floors[0].id);
    expect(copy.edges[0].from).toBe(copy.points[0].id);
    expect(copy.edges[0].to).toBe(copy.points[1].id);
  });
});
