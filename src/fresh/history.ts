import { useCallback, useReducer, type SetStateAction } from 'react';

export type History<T> = { present: T; past: T[]; future: T[] };
export type HistoryAction<T> = { type: 'set'; value: SetStateAction<T> } | { type: 'reset'; value: T } | { type: 'undo' } | { type: 'redo' };
export function historyReducer<T>(state: History<T>, action: HistoryAction<T>): History<T> {
  if (action.type === 'reset') return { present: action.value, past: [], future: [] };
  if (action.type === 'set') {
    const next = typeof action.value === 'function' ? (action.value as (old: T) => T)(state.present) : action.value;
    return Object.is(next, state.present) ? state : { present: next, past: [...state.past.slice(-59), state.present], future: [] };
  }
  if (action.type === 'undo') return state.past.length ? { present: state.past[state.past.length - 1], past: state.past.slice(0, -1), future: [state.present, ...state.future] } : state;
  return state.future.length ? { present: state.future[0], past: [...state.past, state.present], future: state.future.slice(1) } : state;
}
export function useHistory<T>(initial: T) {
  const [history, dispatch] = useReducer(historyReducer<T>, { present: initial, past: [], future: [] });
  const set = useCallback((value: SetStateAction<T>) => dispatch({ type: 'set', value }), []);
  const reset = useCallback((value: T) => dispatch({ type: 'reset', value }), []);
  const undo = useCallback(() => dispatch({ type: 'undo' }), []);
  const redo = useCallback(() => dispatch({ type: 'redo' }), []);
  return { ...history, set, reset, undo, redo };
}
