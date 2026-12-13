import { describe, expect, it } from 'vitest';
import { clearLegacyStorage } from './legacy-cleanup';

describe('legacy browser cleanup', () => {
  it('removes only retired campus application keys', () => {
    const data = new Map([['omnicampus_campuses', 'old'], ['editor-shapes-site--', 'old'], ['campus-navigation-v2', 'old'], ['unrelated', 'keep']]);
    const storage = {
      get length() { return data.size; },
      key: (i: number) => [...data.keys()][i] ?? null,
      removeItem: (key: string) => { data.delete(key); },
    } as Storage;
    expect(clearLegacyStorage(storage)).toBe(3);
    expect([...data.entries()]).toEqual([['unrelated', 'keep']]);
  });
});
