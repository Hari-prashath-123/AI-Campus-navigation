import { describe, expect, it } from 'vitest';
import { testGlb } from '../../server/glb-fixture.mjs';
import { parseModel } from './glb-layer';
import { validateGlbBytes } from './glb-validate.mjs';

describe('building GLB models', () => {
  it('loads a self-contained 3D model and measures its bounds', async () => {
    const parsed = await parseModel(testGlb());
    expect(parsed.size.toArray()).toEqual([2, 2, 2]);
  });
  it('rejects corrupt files and models referencing external resources', () => {
    expect(() => validateGlbBytes(new Uint8Array([1, 2, 3]))).toThrow();
    const document = JSON.stringify({ asset: { version: '2.0' }, meshes: [{}], buffers: [{ uri: 'https://example.com/file.bin' }] });
    const json = new TextEncoder().encode(document.padEnd(Math.ceil(document.length / 4) * 4));
    const bytes = new Uint8Array(20 + json.length), view = new DataView(bytes.buffer);
    view.setUint32(0, 0x46546c67, true); view.setUint32(4, 2, true); view.setUint32(8, bytes.length, true); view.setUint32(12, json.length, true); view.setUint32(16, 0x4e4f534a, true); bytes.set(json, 20);
    expect(() => validateGlbBytes(bytes)).toThrow(/self-contained/);
  });
});
