// A small, self-contained three-dimensional fixture used by integration tests.
export function testGlb() {
  const vertices = new Float32Array([-1,0,-1, 1,0,-1, 1,2,-1, -1,2,-1, -1,0,1, 1,0,1, 1,2,1, -1,2,1]);
  const indices = new Uint16Array([0,1,2,0,2,3, 4,6,5,4,7,6, 0,4,5,0,5,1, 3,2,6,3,6,7, 1,5,6,1,6,2, 0,3,7,0,7,4]);
  const binary = Buffer.concat([Buffer.from(vertices.buffer), Buffer.from(indices.buffer)]);
  const doc = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }], buffers: [{ byteLength: binary.length }], bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: vertices.byteLength }, { buffer: 0, byteOffset: vertices.byteLength, byteLength: indices.byteLength }], accessors: [{ bufferView: 0, componentType: 5126, count: 8, type: 'VEC3', min: [-1,0,-1], max: [1,2,1] }, { bufferView: 1, componentType: 5123, count: indices.length, type: 'SCALAR' }] };
  const json = Buffer.from(JSON.stringify(doc)); const padded = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 0x20)]);
  const header = Buffer.alloc(20); header.write('glTF'); header.writeUInt32LE(2,4); header.writeUInt32LE(20 + padded.length + 8 + binary.length,8); header.writeUInt32LE(padded.length,12); header.write('JSON',16);
  const binHeader = Buffer.alloc(8); binHeader.writeUInt32LE(binary.length,0); binHeader.write('BIN\0',4);
  return Buffer.concat([header,padded,binHeader,binary]);
}
