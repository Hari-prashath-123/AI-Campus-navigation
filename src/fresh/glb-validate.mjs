export const MAX_GLB_BYTES = 2_000_000;

// Accept self-contained GLB 2.0 files only; model loading must not fetch external URLs.
export function validateGlbBytes(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 20 || bytes.byteLength > MAX_GLB_BYTES) throw new Error('Choose a GLB file no larger than 2 MB.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2 || view.getUint32(8, true) !== bytes.length) throw new Error('The file is not a valid GLB 2.0 file.');
  const jsonLength = view.getUint32(12, true);
  if (view.getUint32(16, true) !== 0x4e4f534a || jsonLength > bytes.length - 20 || jsonLength % 4 !== 0) throw new Error('The GLB JSON section is invalid.');
  let document;
  try { document = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength)).trim()); } catch { throw new Error('The GLB JSON section is invalid.'); }
  if (!document || document.asset?.version !== '2.0' || !Array.isArray(document.meshes) || !document.meshes.length) throw new Error('The GLB must contain a glTF 2.0 mesh.');
  for (const resource of [...(Array.isArray(document.buffers) ? document.buffers : []), ...(Array.isArray(document.images) ? document.images : [])]) {
    if (resource?.uri !== undefined) throw new Error('Use a self-contained GLB with embedded resources; external and data URLs are not supported.');
  }
  const unsupported = new Set(['KHR_draco_mesh_compression','EXT_meshopt_compression','KHR_texture_basisu']);
  if (document.extensionsRequired !== undefined && !Array.isArray(document.extensionsRequired)) throw new Error('Invalid GLB extensions.');
  if ((document.extensionsRequired || []).some(name => unsupported.has(name))) throw new Error('Export the GLB without Draco, Meshopt or KTX2 compression.');
  let offset = 20 + jsonLength;
  while (offset < bytes.length) {
    if (offset + 8 > bytes.length) throw new Error('The GLB contains an incomplete chunk.');
    const length = view.getUint32(offset, true);
    if (length % 4 !== 0 || length > bytes.length - offset - 8) throw new Error('The GLB contains an incomplete chunk.');
    offset += length + 8;
  }
  return document;
}
