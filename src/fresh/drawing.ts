import type { Position } from './model';

export type DrawingMode = 'pencil' | 'line' | 'curve' | 'rectangle';

/** Choose the drawing entity independently of the stroke style. */
export function drawingTool(stage: string, tool: string, hasFloor: boolean, mode: DrawingMode): 'boundary' | 'building' | 'area' | 'room' | 'wall' | 'corridor' | 'road' | 'redraw-road' {
  if (stage === 'boundary') return 'boundary';
  if (stage === 'buildings') return 'building';
  if (stage === 'grounds') return 'area';
  if (hasFloor) {
    if (mode === 'rectangle') return 'room';
    if (tool === 'room' || tool === 'wall' || tool === 'corridor') return tool;
    return 'corridor';
  }
  return tool === 'redraw-road' ? 'redraw-road' : 'road';
}

export function drawingPoints(mode: DrawingMode, points: Position[]): Position[] {
  if (mode === 'pencil') return points;
  if (mode === 'line') return points;
  if (mode === 'rectangle') {
    if (points.length < 2) return [];
    const [a, b] = points;
    if (a[0] === b[0] || a[1] === b[1]) return [];
    return [a, [b[0], a[1]], b, [a[0], b[1]]];
  }
  if (points.length < 3) return [];
  const [a, control, b] = points;
  return Array.from({ length: 25 }, (_, i) => { const t = i / 24, s = 1 - t; return [s * s * a[0] + 2 * s * t * control[0] + t * t * b[0], s * s * a[1] + 2 * s * t * control[1] + t * t * b[1]] as Position; });
}
