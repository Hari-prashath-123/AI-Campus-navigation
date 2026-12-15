import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { blobData } from './presets';

export interface OnlineAsset { id: string; name: string; preview: string }
type Download = { url: string; size: number; include?: Record<string, { url: string; size: number }> };
const api = 'https://api.polyhaven.com';

/** Search the provider's public model catalogue; no campus data is sent. */
async function searchOnlineAssets(query: string, type: 'models' | 'textures'): Promise<OnlineAsset[]> {
  const response = await fetch(`${api}/assets?t=${type}`);
  if (!response.ok) throw new Error('The online asset library is unavailable.');
  const records = await response.json() as Record<string, { name?: string }>;
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return Object.entries(records).filter(([id, asset]) => {
    const text = [id.replace(/[_-]/g, ' '), asset.name || ''].join(' ').toLocaleLowerCase();
    return words.every(word => text.includes(word));
  }).slice(0, 40).map(([id, asset]) => ({ id, name: asset.name || id.replace(/_/g, ' '), preview: `https://cdn.polyhaven.com/asset_img/thumbs/${encodeURIComponent(id)}.png` }));
}
export const searchOnlineModels = (query: string) => searchOnlineAssets(query, 'models');
export const searchOnlineSkins = (query: string) => searchOnlineAssets(query, 'textures');

function safeDownloadUrl(value: string): string {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.hostname !== 'dl.polyhaven.org') throw new Error('The asset contains an unsupported download address.');
  return url.href;
}

export async function downloadOnlineSkin(id: string): Promise<Blob> {
  if (!/^[a-z0-9_-]+$/i.test(id)) throw new Error('Invalid skin identifier.');
  const response = await fetch(`${api}/files/${encodeURIComponent(id)}`);
  if (!response.ok) throw new Error('Could not load the skin files.');
  const files = await response.json() as Record<string, Record<string, Record<string, Download>>>;
  const key = Object.keys(files).find(name => /(^diffuse$|(^|_)diff$)/i.test(name));
  const image = key ? files[key]?.['1k']?.jpg : undefined;
  if (!image?.url || image.size > 4_000_000) throw new Error('This skin does not have a supported 1K image.');
  const result = await fetch(safeDownloadUrl(image.url));
  if (!result.ok) throw new Error('Could not download the skin image.');
  const blob = await result.blob();
  if (blob.size > 4_000_000) throw new Error('This skin image is too large.');
  return blob;
}

/** Bundle the provider's glTF and dependencies into the editor's portable GLB format. */
export async function downloadOnlineModel(id: string): Promise<Blob> {
  if (!/^[a-z0-9_-]+$/i.test(id)) throw new Error('Invalid model identifier.');
  const response = await fetch(`${api}/files/${encodeURIComponent(id)}`);
  if (!response.ok) throw new Error('Could not load the model files.');
  const files = await response.json() as { gltf?: Record<string, { gltf?: Download }> };
  const asset = files.gltf?.['1k']?.gltf;
  if (!asset?.url) throw new Error('This asset has no supported 1K glTF model.');
  const includes = asset.include || {}, entries = Object.entries(includes);
  if (entries.length > 24 || asset.size + entries.reduce((sum, [, file]) => sum + file.size, 0) > 12_000_000) throw new Error('This model is too large to import.');
  const gltfResponse = await fetch(safeDownloadUrl(asset.url));
  if (!gltfResponse.ok) throw new Error('Could not download the model.');
  const gltf = await gltfResponse.json() as { buffers?: { uri?: string }[]; images?: { uri?: string }[] };
  const urls = new Map<string, string>();
  await Promise.all(entries.map(async ([path, file]) => {
    const part = await fetch(safeDownloadUrl(file.url));
    if (!part.ok) throw new Error('Could not download a model texture.');
    const blob = await part.blob();
    if (blob.size > 12_000_000) throw new Error('A model file is too large.');
    urls.set(path, await blobData(blob));
  }));
  for (const item of [...(gltf.buffers || []), ...(gltf.images || [])]) if (item.uri && !item.uri.startsWith('data:')) {
    const embedded = urls.get(decodeURIComponent(item.uri));
    if (!embedded) throw new Error('The model references an unavailable file.');
    item.uri = embedded;
  }
  const parsed = await new GLTFLoader().parseAsync(JSON.stringify(gltf), '');
  const output = await new GLTFExporter().parseAsync(parsed.scene, { binary: true, maxTextureSize: 512 });
  if (!(output instanceof ArrayBuffer) || output.byteLength > 2_000_000) throw new Error('The converted model exceeds the 2 MB campus limit.');
  return new Blob([output], { type: 'model/gltf-binary' });
}
