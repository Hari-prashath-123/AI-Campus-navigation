import { describe, it, expect } from 'vitest';
import { historyReducer } from './history';

describe('editor history', () => {
  it('undoes and redoes edits, clears redo after a new edit, and resets when switching campus', () => {
    let state = { present: 1, past: [] as number[], future: [] as number[] };
    state = historyReducer(state, { type: 'set', value: n => n + 1 });
    state = historyReducer(state, { type: 'set', value: 3 });
    state = historyReducer(state, { type: 'undo' }); expect(state.present).toBe(2);
    state = historyReducer(state, { type: 'redo' }); expect(state.present).toBe(3);
    state = historyReducer(state, { type: 'undo' });
    state = historyReducer(state, { type: 'set', value: 8 }); expect(state.future).toEqual([]);
    state = historyReducer(state, { type: 'reset', value: 10 }); expect(state).toEqual({ present: 10, past: [], future: [] });
  });
});
