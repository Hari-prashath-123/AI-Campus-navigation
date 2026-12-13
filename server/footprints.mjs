import { spawn } from 'node:child_process';

export function validateBounds(bounds) {
  if (!Array.isArray(bounds) || bounds.length !== 4 || !bounds.every(Number.isFinite)) throw new Error('Draw a valid campus boundary first.');
  const [west, south, east, north] = bounds;
  if (west < -180 || east > 180 || south < -90 || north > 90 || east <= west || north <= south || east - west > 0.05 || north - south > 0.05) throw new Error('The search area must be a valid campus-sized boundary.');
  return bounds;
}

export function parseFootprints(json) {
  if (!json || json.type !== 'FeatureCollection' || !Array.isArray(json.features)) throw new Error('The footprint provider returned invalid data.');
  let skipped = 0;
  const candidates = [];
  for (const feature of json.features) {
    const geometry = feature?.geometry;
    if (!['Polygon', 'MultiPolygon'].includes(geometry?.type) || !Array.isArray(geometry.coordinates)) { skipped++; continue; }
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    const validRing = ring => Array.isArray(ring) && ring.length >= 4 && ring.every(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1];
    if (!polygons.length || !polygons.every(poly => Array.isArray(poly) && poly.length && poly.every(validRing))) { skipped++; continue; }
    const normalized = polygons.map(poly => poly.map(ring => ring.map(p => [p[0], p[1]])));
    const ring = normalized[0][0];
    const props = feature.properties || {};
    const suppliedHeight = Number(props.height);
    const height = suppliedHeight > 0 && suppliedHeight <= 500 ? suppliedHeight : 12;
    const candidate = { sourceId: String(props.id || feature.id || ''), name: props.names?.primary || props.name || 'Unnamed building', height, heightEstimated: !(suppliedHeight > 0 && suppliedHeight <= 500), footprint: ring.slice(0, -1) };
    if (geometry.type === 'MultiPolygon' || normalized[0].length > 1) candidate.geometry = { type: geometry.type, coordinates: geometry.type === 'Polygon' ? normalized[0] : normalized };
    candidates.push(candidate);
  }
  return { candidates, skipped };
}

export function downloadGeoJSON(bounds, type) {
  validateBounds(bounds);
  if (!['building', 'land_cover', 'segment'].includes(type)) throw new Error('Unsupported map data type.');
  const python = process.env.OVERTURE_PYTHON || 'python';
  const env = { ...process.env };
  if (process.env.OVERTURE_PYTHONPATH) env.PYTHONPATH = process.env.OVERTURE_PYTHONPATH;
  return new Promise((resolve, reject) => {
    const child = spawn(python, ['-m', 'overturemaps', 'download', `--bbox=${bounds.join(',')}`, '-f', 'geojson', `--type=${type}`], { env, windowsHide: true });
    let stdout = '', stderr = '', ended = false;
    const finish = (err, value) => { if (ended) return; ended = true; clearTimeout(timer); err ? reject(err) : resolve(value); };
    const timer = setTimeout(() => { child.kill(); finish(new Error('Footprint lookup timed out. Try again or draw buildings manually.')); }, 90_000);
    child.on('error', () => finish(new Error('Footprint client unavailable. Install the Overture client or draw buildings manually.')));
    child.stdout.on('data', data => { stdout += data; if (stdout.length > 20_000_000) { child.kill(); finish(new Error('Footprint result is too large. Use a smaller campus boundary.')); } });
    child.stderr.on('data', data => { if (stderr.length < 2000) stderr += data; });
    child.on('close', code => {
      if (code !== 0) return finish(new Error('Footprint lookup failed. Check the Overture client and internet connection.'));
      try { finish(null, JSON.parse(stdout)); } catch { finish(new Error('Could not read the map provider response.')); }
    });
  });
}

export async function downloadFootprints(bounds) { return parseFootprints(await downloadGeoJSON(bounds, 'building')); }

export function parseRoadSegments(json) {
  if (!json || json.type !== 'FeatureCollection' || !Array.isArray(json.features)) throw new Error('Invalid road data.');
  return json.features.flatMap(feature => {
    const properties = feature?.properties || {};
    const coords = feature?.geometry?.coordinates;
    if (!(properties.id || feature.id) || properties.subtype !== 'road' || feature.geometry?.type !== 'LineString' || !Array.isArray(coords) || coords.length < 2 || !coords.every(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))) return [];
    return [{ sourceId: String(properties.id || feature.id || ''), name: String(properties.names?.primary || 'Mapped road').slice(0, 200), geometry: { type: 'LineString', coordinates: coords.map(p => [p[0], p[1]]) } }];
  });
}
