import { downloadFootprints, downloadGeoJSON } from './footprints.mjs';

const cellSize = 0.004;
const cache = new Map();
const pending = new Map();
const ttl = 10 * 60 * 1000;
const maxEntries = 64;

export function previewArea(lon, lat) {
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 179.99 || Math.abs(lat) > 89.99) throw new Error('Invalid map location.');
  const x = Math.round(lon / cellSize), y = Math.round(lat / cellSize);
  const centerLon = x * cellSize, centerLat = y * cellSize;
  return { key: `${x}:${y}`, bounds: [centerLon - cellSize, centerLat - cellSize, centerLon + cellSize, centerLat + cellSize] };
}

// Preview data is public, temporary and never added to the campus database.
// Deduplicate requests and limit concurrent source downloads for local use.
export async function nearbyFootprints(lon, lat) {
  const { key, bounds } = previewArea(lon, lat);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.time < ttl) return hit.value;
  if (pending.has(key)) return pending.get(key);
  if (pending.size >= 2) throw new Error('Another building lookup is in progress. Try again shortly.');
  const promise = downloadFootprints(bounds).then(value => {
    if (cache.size >= maxEntries) cache.delete(cache.keys().next().value);
    cache.set(key, { time: Date.now(), value });
    return value;
  }).finally(() => pending.delete(key));
  pending.set(key, promise);
  return promise;
}

export async function nearbyVegetation(lon, lat) {
  const { key, bounds } = previewArea(lon, lat);
  const cacheKey = `vegetation:${key}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.time < ttl) return hit.value;
  if (pending.has(cacheKey)) return pending.get(cacheKey);
  if (pending.size >= 2) throw new Error('Another map lookup is in progress. Try again shortly.');
  const promise = downloadGeoJSON(bounds, 'land_cover').then(data => {
    if (data?.type !== 'FeatureCollection' || !Array.isArray(data.features)) throw new Error('Invalid vegetation response.');
    const green = new Set(['forest', 'grass', 'mangrove', 'shrub', 'moss', 'crop']);
    const features = data.features.filter(f => green.has(f?.properties?.subtype) && ['Polygon', 'MultiPolygon'].includes(f.geometry?.type)).map(f => ({ type: 'Feature', properties: { kind: 'green', subtype: f.properties.subtype }, geometry: f.geometry }));
    const value = { features }; if (cache.size >= maxEntries) cache.delete(cache.keys().next().value); cache.set(cacheKey, { time: Date.now(), value }); return value;
  }).finally(() => pending.delete(cacheKey));
  pending.set(cacheKey, promise); return promise;
}
