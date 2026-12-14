import { describe, expect, it } from 'vitest';
import { prepareCampusSave } from './save-campus';

describe('saving editor history', () => {
  it('marks optional fields as intentionally empty when undo returns to an older snapshot', () => {
    const source = { buildings: [{ id: 'a', name: 'Block', footprint: [[0, 0], [1, 0], [1, 1]] as [number, number][], height: 3 }], floors: [{ id: 'f', buildingId: 'a', name: 'Floor', level: 0 }], points: [], edges: [] };
    const result = prepareCampusSave(source);
    expect(result.buildings[0]).toMatchObject({ sections: [], model: null, skin: null, color: null });
    expect(result.floors[0]).toMatchObject({ plan: null, outline: null });
    expect(result.roads).toEqual([]); expect(source.buildings[0]).not.toHaveProperty('model');
  });
});
