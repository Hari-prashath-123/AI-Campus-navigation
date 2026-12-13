import { describe, expect, it } from 'vitest';
import { drawingPoints } from './drawing';

describe('drawing tools', () => {
  it('builds a rectangle from opposite corners and rejects a flat one', () => {
    expect(drawingPoints('rectangle', [[1, 2], [4, 5]])).toEqual([[1, 2], [4, 2], [4, 5], [1, 5]]);
    expect(drawingPoints('rectangle', [[1, 2], [1, 5]])).toEqual([]);
  });
  it('builds a curve from the start, control and end, preserving endpoints', () => {
    const points = drawingPoints('curve', [[0, 0], [1, 2], [2, 0]]);
    expect(points[0]).toEqual([0, 0]); expect(points[points.length - 1]).toEqual([2, 0]); expect(points[12]).toEqual([1, 1]);
    expect(drawingPoints('curve', [[0, 0], [1, 1]])).toEqual([]);
  });
});
