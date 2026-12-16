import http from 'node:http';
import { timingSafeEqual, randomUUID } from 'node:crypto';
import { pool } from './db.mjs';
import { validateCampus } from './validation.mjs';
import { downloadFootprints, downloadGeoJSON, parseRoadSegments, validateBounds } from './footprints.mjs';
import { clipRoadSegments } from './roads.mjs';
import { nearbyFootprints, nearbyVegetation, previewArea } from './preview.mjs';
import { remapCampus } from './campus-transfer.mjs';

const port = Number(process.env.PORT || 3001);
const adminToken = process.env.WAYFINDER_ADMIN_TOKEN || '';
const defaultCampusId = process.env.WAYFINDER_CAMPUS_ID || 'default';
const send = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };
function authorized(req) {
  const provided = req.headers['x-admin-token'];
  if (!adminToken || typeof provided !== 'string') return false;
  const a = Buffer.from(provided), b = Buffer.from(adminToken);
  return a.length === b.length && timingSafeEqual(a, b);
}
async function readBody(req) {
  let body = ''; const decoder = new TextDecoder();
  for await (const chunk of req) {
    body += decoder.decode(chunk, { stream: true });
    if (body.length > 10_000_000) throw new Error('Request is too large.');
  }
  body += decoder.decode();
  if (body.length > 10_000_000) throw new Error('Request is too large.');
  return JSON.parse(body);
}
async function readCampus(client, campusId) {
  const { rows: campus } = await client.query('SELECT revision, vegetation, areas, objects, ST_AsGeoJSON(boundary)::json AS boundary FROM wayfinder.campuses WHERE id=$1', [campusId]);
  if (!campus.length) return { revision: 0, data: { boundary: null, buildings: [], floors: [], points: [], edges: [], elements: [] } };
  const buildings = await client.query('SELECT id, name, height, floor_count AS "floorCount", source, source_date AS "sourceDate", height_estimated AS "heightEstimated", review_status AS "reviewStatus", skin, color, skin_pattern AS "skinPattern", face_skins AS "faceSkins", model, ST_AsGeoJSON(footprint)::json AS geometry FROM wayfinder.buildings WHERE campus_id=$1', [campusId]);
  const sections = await client.query('SELECT id, building_id AS "buildingId", name, height, floor_count AS "floorCount", ST_AsGeoJSON(footprint)::json AS geometry FROM wayfinder.building_sections WHERE campus_id=$1', [campusId]);
  const floors = await client.query('SELECT id, building_id AS "buildingId", name, level, elevation, plan, blocked_verticals AS "blockedVerticals", ST_AsGeoJSON(outline)::json AS outline FROM wayfinder.floors WHERE campus_id=$1', [campusId]);
  const points = await client.query('SELECT id, building_id AS "buildingId", floor_id AS "floorId", name, kind, entrance_role AS "entranceRole", room_id AS "roomId", stair_design AS "stairDesign", ST_X(location) AS x, ST_Y(location) AS y FROM wayfinder.points WHERE campus_id=$1', [campusId]);
  const roads = await client.query('SELECT id,name,source_id AS "sourceId",vehicle_allowed AS "vehicleAllowed",ST_AsGeoJSON(geometry)::json AS geometry FROM wayfinder.campus_roads WHERE campus_id=$1', [campusId]);
  const edges = await client.query('SELECT id, source_id AS "from", target_id AS "to", accessible FROM wayfinder.edges WHERE campus_id=$1', [campusId]);
  const elements = await client.query('SELECT id, building_id AS "buildingId", floor_id AS "floorId", name, kind, interior, ST_AsGeoJSON(geometry)::json AS geometry FROM wayfinder.floor_elements WHERE campus_id=$1', [campusId]);
  return { revision: Number(campus[0].revision), data: {
    boundary: campus[0].boundary ? campus[0].boundary.coordinates[0].slice(0, -1) : null,
    ...(campus[0].vegetation.length ? { vegetation: campus[0].vegetation } : {}),
    ...(campus[0].areas.length ? { areas: campus[0].areas } : {}),
    ...(campus[0].objects.length ? { objects: campus[0].objects } : {}),
    buildings: buildings.rows.map(({ geometry, skin, color, skinPattern, faceSkins, model, ...b }) => { const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates; const parts = sections.rows.filter(s => s.buildingId === b.id).map(({ buildingId: _buildingId, ...section }) => section); return { ...b, ...(skin ? { skin } : {}), ...(color ? { color } : {}), ...(skinPattern ? { skinPattern } : {}), ...(faceSkins.length ? { faceSkins } : {}), ...(model ? { model } : {}), footprint: polygons[0][0].slice(0, -1), ...(geometry.type === 'MultiPolygon' || polygons[0].length > 1 ? { geometry } : {}), ...(parts.length ? { sections: parts } : {}) }; }),
    floors: floors.rows.map(({ plan, outline, elevation, blockedVerticals, ...floor }) => ({ ...floor, ...(plan ? { plan } : {}), ...(outline ? { outline } : {}), ...(elevation != null ? { elevation } : {}), ...(blockedVerticals.length ? { blockedVerticals } : {}) })),
    points: points.rows.map(({ x, y, entranceRole, roomId, stairDesign, ...p }) => ({ ...p, ...(entranceRole ? { entranceRole } : {}), ...(roomId ? { roomId } : {}), ...(stairDesign ? { stairDesign } : {}), coordinates: [x, y] })),
    ...(roads.rows.length ? { roads: roads.rows.map(({ geometry, sourceId, vehicleAllowed, ...road }) => ({ ...road, ...(sourceId ? { sourceId } : {}), ...(vehicleAllowed ? { vehicleAllowed } : {}), coordinates: geometry.coordinates })) } : {}),
    edges: edges.rows,
    elements: elements.rows.map(({ geometry, interior, ...element }) => ({ ...element, ...(interior ? { interior } : {}), coordinates: element.kind === 'room' ? geometry.coordinates[0].slice(0, -1) : geometry.coordinates })),
  } };
}
const server = http.createServer(async (req, res) => {
  const requestUrl = new URL(req.url || '/', 'http://localhost');
  if (requestUrl.pathname === '/api/campuses' && ['GET', 'POST'].includes(req.method)) {
    if (req.method === 'POST' && !authorized(req)) return send(res, 401, { error: 'A valid administrator token is required.' });
    try {
      if (req.method === 'GET') { const result = await pool.query('SELECT id, name FROM wayfinder.campuses ORDER BY name, id'); return send(res, 200, { campuses: result.rows }); }
      const body = await readBody(req); const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (!name || name.length > 200) return send(res, 400, { error: 'Enter a campus name of up to 200 characters.' });
      const result = await pool.query('INSERT INTO wayfinder.campuses(id,name) VALUES($1,$2) RETURNING id,name', [randomUUID(), name]);
      return send(res, 201, result.rows[0]);
    } catch { return send(res, 500, { error: 'Could not load or create campuses.' }); }
  }
  if (requestUrl.pathname === '/api/footprint-preview' && req.method === 'GET') {
    const lonText = requestUrl.searchParams.get('lon'), latText = requestUrl.searchParams.get('lat');
    if (lonText === null || latText === null || lonText.trim() === '' || latText.trim() === '') return send(res, 400, { error: 'Map location is required.' });
    const longitude = Number(lonText), latitude = Number(latText);
    try { previewArea(longitude, latitude); }
    catch (error) { return send(res, 400, { error: error.message || 'Invalid map location.' }); }
    try { return send(res, 200, await nearbyFootprints(longitude, latitude)); }
    catch (error) { return send(res, 503, { error: error.message || 'Building preview unavailable.' }); }
  }
  if (requestUrl.pathname === '/api/vegetation-preview' && req.method === 'GET') {
    const lon = requestUrl.searchParams.get('lon'), lat = requestUrl.searchParams.get('lat');
    if (!lon?.trim() || !lat?.trim()) return send(res, 400, { error: 'Map location is required.' });
    try {
      const longitude = Number(lon), latitude = Number(lat);
      const { features } = await nearbyVegetation(longitude, latitude);
      if (!features.length) return send(res, 200, { features: [] });
      const bounds = previewArea(longitude, latitude).bounds;
      const clipped = await pool.query(`WITH input AS (SELECT value->'properties' AS properties, ST_SetSRID(ST_GeomFromGeoJSON((value->'geometry')::text),4326) AS geom FROM jsonb_array_elements($1::jsonb)), clipped AS (SELECT properties, ST_CollectionExtract(ST_SimplifyPreserveTopology(ST_Intersection(ST_MakeValid(geom), ST_MakeEnvelope($2,$3,$4,$5,4326)), 0.00001),3) AS geom FROM input) SELECT properties, ST_AsGeoJSON(geom)::json AS geometry FROM clipped WHERE NOT ST_IsEmpty(geom) AND ST_IsValid(geom)`, [JSON.stringify(features), ...bounds]);
      return send(res, 200, { features: clipped.rows.map(row => ({ type: 'Feature', properties: row.properties, geometry: row.geometry })) });
    }
    catch (error) { return send(res, 400, { error: error.message || 'Vegetation unavailable.' }); }
  }
  if (requestUrl.pathname === '/api/geometry' && req.method === 'POST') {
    if (!authorized(req)) return send(res, 401, { error: 'A valid administrator token is required.' });
    try {
      const body = await readBody(req);
      if (!['union', 'difference'].includes(body.operation) || !Array.isArray(body.geometries) || body.geometries.length < 2 || body.geometries.length > 50 || (body.operation === 'difference' && body.geometries.length !== 2) || !body.geometries.every(g => g && ['Polygon', 'MultiPolygon'].includes(g.type) && Array.isArray(g.coordinates))) return send(res, 400, { error: 'Select valid building shapes.' });
      const result = await pool.query(`WITH input AS (SELECT ord, ST_SetSRID(ST_GeomFromGeoJSON(value::text),4326) AS geom FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY AS item(value,ord)), result AS (SELECT CASE WHEN $2='union' THEN ST_UnaryUnion(ST_Collect(geom)) ELSE ST_Difference((array_agg(geom ORDER BY ord))[1], (array_agg(geom ORDER BY ord))[2]) END AS geom, bool_and(ST_IsValid(geom) AND NOT ST_IsEmpty(geom)) AS inputs_valid FROM input) SELECT inputs_valid, ST_IsValid(geom) AS valid, ST_IsEmpty(geom) AS empty, GeometryType(geom) AS kind, ST_AsGeoJSON(geom)::json AS geometry FROM result`, [JSON.stringify(body.geometries), body.operation]);
      const r = result.rows[0];
      if (!r.inputs_valid || !r.valid || r.empty || !['POLYGON', 'MULTIPOLYGON'].includes(r.kind)) return send(res, 400, { error: 'The operation would produce an empty or invalid footprint. Adjust the shapes and try again.' });
      return send(res, 200, { geometry: r.geometry });
    } catch { return send(res, 400, { error: 'Could not process the footprints. Check that their outlines do not cross themselves.' }); }
  }
  if (requestUrl.pathname === '/api/roads/lookup' && req.method === 'POST') {
    if (!authorized(req)) return send(res, 401, { error: 'A valid administrator token is required.' });
    try {
      const body = await readBody(req);
      const boundary = body.boundary;
      if (!Array.isArray(boundary) || boundary.length < 3 || boundary.length > 10000 || !boundary.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))) return send(res, 400, { error: 'Draw a valid campus boundary first.' });
      const xs = boundary.map(p => p[0]), ys = boundary.map(p => p[1]);
      const bounds = validateBounds([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
      const segments = parseRoadSegments(await downloadGeoJSON(bounds, 'segment'));
      if (!segments.length) return send(res, 200, { roads: [] });
      return send(res, 200, { roads: await clipRoadSegments(pool, segments, boundary) });
    } catch (error) { return send(res, 400, { error: error.message || 'Could not load roads for this boundary.' }); }
  }
  if (req.url === '/api/footprints' && req.method === 'POST') {
    if (!authorized(req)) return send(res, 401, { error: 'A valid administrator token is required.' });
    try {
      const body = await readBody(req);
      validateBounds(body.bounds);
      const result = await downloadFootprints(body.bounds);
      return send(res, 200, result);
    } catch (error) { return send(res, 400, { error: error.message || 'Footprint lookup failed.' }); }
  }
  const importing = requestUrl.pathname === '/api/campus-import' && req.method === 'POST';
  if (requestUrl.pathname !== '/api/campus' && !importing) return send(res, 404, { error: 'Not found.' });
  const campusId = importing ? randomUUID() : requestUrl.searchParams.get('id') || defaultCampusId;
  if (!/^[A-Za-z0-9-]{1,100}$/.test(campusId)) return send(res, 400, { error: 'Invalid campus.' });
  if (req.method !== 'GET' && req.method !== 'PUT' && !importing) return send(res, 405, { error: 'Method not allowed.' });
  if ((req.method === 'PUT' || importing) && !authorized(req)) return send(res, 401, { error: 'A valid administrator token is required.' });
  let body;
  if (req.method === 'PUT' || importing) {
    try { body = await readBody(req); if (importing) { if (body.format !== 'wayfinder-campus' || body.version !== 1 || typeof body.name !== 'string' || !body.name.trim() || body.name.length > 200) throw new Error('Not a supported Wayfinder campus file.'); validateCampus(body.data); body = { revision: 0, name: body.name.trim(), data: remapCampus(body.data) }; } validateCampus(body.data); if (!Number.isSafeInteger(body.revision) || body.revision < 0) throw new Error('Invalid revision.'); }
    catch (error) { return send(res, 400, { error: error.message || 'Invalid request.' }); }
  }
  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
    if (req.method === 'GET') {
      const result = await readCampus(client, campusId);
      await client.query('COMMIT');
      return send(res, 200, result);
    }
    await client.query('INSERT INTO wayfinder.campuses(id,name) VALUES($1,$2) ON CONFLICT (id) DO NOTHING', [campusId, importing ? body.name : 'Campus']);
    const current = await client.query('SELECT revision FROM wayfinder.campuses WHERE id=$1 FOR UPDATE', [campusId]);
    if (Number(current.rows[0].revision) !== body.revision) { await client.query('ROLLBACK'); return send(res, 409, { error: 'The campus was changed elsewhere. Reload before saving.' }); }
    const roomCount = await client.query('SELECT count(*)::int AS count FROM wayfinder.rooms WHERE campus_id=$1', [campusId]);
    if (roomCount.rows[0].count > 0) { await client.query('ROLLBACK'); return send(res, 409, { error: 'This editor cannot yet safely save campuses with room records.' }); }
    if (!Array.isArray(body.data.elements)) { const existing = await client.query('SELECT count(*)::int AS count FROM wayfinder.floor_elements WHERE campus_id=$1', [campusId]); if (existing.rows[0].count) { await client.query('ROLLBACK'); return send(res, 409, { error: 'Reload the editor before saving to protect existing floor plans.' }); } }
    const existingInteriors = await client.query('SELECT id FROM wayfinder.floor_elements WHERE campus_id=$1 AND interior IS NOT NULL', [campusId]);
    if (existingInteriors.rows.some(row => { const element = (body.data.elements || []).find(item => item.id === row.id); return element && !Object.hasOwn(element, 'interior'); })) { await client.query('ROLLBACK'); return send(res, 409, { error: 'Reload the editor before saving to protect room interiors.' }); }
    const existingSections = await client.query('SELECT DISTINCT building_id FROM wayfinder.building_sections WHERE campus_id=$1', [campusId]);
    if (existingSections.rows.some(row => { const b = body.data.buildings.find(item => item.id === row.building_id); return b && !Array.isArray(b.sections); })) { await client.query('ROLLBACK'); return send(res, 409, { error: 'Reload the editor before saving to protect building sections.' }); }
    const existingFloorData = await client.query('SELECT id, plan IS NOT NULL AS has_plan, outline IS NOT NULL AS has_outline FROM wayfinder.floors WHERE campus_id=$1 AND (plan IS NOT NULL OR outline IS NOT NULL)', [campusId]);
    if (existingFloorData.rows.some(row => { const f = body.data.floors.find(item => item.id === row.id); return f && ((row.has_plan && !Object.hasOwn(f, 'plan')) || (row.has_outline && !Object.hasOwn(f, 'outline'))); })) { await client.query('ROLLBACK'); return send(res, 409, { error: 'Reload the editor before saving to protect floor layouts.' }); }
    const blockedFloors = await client.query("SELECT id FROM wayfinder.floors WHERE campus_id=$1 AND blocked_verticals <> '[]'::jsonb", [campusId]);
    if (blockedFloors.rows.some(row => { const f = body.data.floors.find(item => item.id === row.id); return f && !Object.hasOwn(f, 'blockedVerticals'); })) { await client.query('ROLLBACK'); return send(res, 409, { error: 'Reload the editor before saving to protect hidden stairs and lifts.' }); }
    const elevatedFloors = await client.query('SELECT id FROM wayfinder.floors WHERE campus_id=$1 AND elevation IS NOT NULL', [campusId]);
    if (elevatedFloors.rows.some(row => { const f=body.data.floors.find(item => item.id === row.id); return f && !Object.hasOwn(f,'elevation'); })) { await client.query('ROLLBACK'); return send(res,409,{error:'Reload the editor before saving to protect floor elevations.'}); }
    if (!Array.isArray(body.data.vegetation)) { const existing = await client.query('SELECT jsonb_array_length(vegetation) AS count FROM wayfinder.campuses WHERE id=$1', [campusId]); if (existing.rows[0].count) { await client.query('ROLLBACK'); return send(res, 409, { error: 'Reload the editor before saving to protect campus vegetation.' }); } }
    if (!Array.isArray(body.data.roads)) { const existing = await client.query('SELECT count(*)::int AS count FROM wayfinder.campus_roads WHERE campus_id=$1', [campusId]); if (existing.rows[0].count) { await client.query('ROLLBACK'); return send(res, 409, { error: 'Reload the editor before saving to protect campus roads.' }); } }
    const vehicleRoads = await client.query('SELECT id FROM wayfinder.campus_roads WHERE campus_id=$1 AND vehicle_allowed', [campusId]);
    if (vehicleRoads.rows.some(row => { const road=body.data.roads?.find(item => item.id === row.id); return road && !Object.hasOwn(road,'vehicleAllowed'); })) { await client.query('ROLLBACK'); return send(res,409,{error:'Reload the editor before saving to protect vehicle road settings.'}); }
    if (!Array.isArray(body.data.areas)) { const existing = await client.query('SELECT jsonb_array_length(areas) AS count FROM wayfinder.campuses WHERE id=$1', [campusId]); if (existing.rows[0].count) { await client.query('ROLLBACK'); return send(res, 409, { error: 'Reload the editor before saving to protect campus areas.' }); } }
    if (!Array.isArray(body.data.objects)) { const existing = await client.query('SELECT jsonb_array_length(objects) AS count FROM wayfinder.campuses WHERE id=$1', [campusId]); if (existing.rows[0].count) { await client.query('ROLLBACK'); return send(res, 409, { error: 'Reload the editor before saving to protect 3D objects.' }); } }
    const existingPatterns = await client.query('SELECT id FROM wayfinder.buildings WHERE campus_id=$1 AND skin_pattern IS NOT NULL', [campusId]);
    if (existingPatterns.rows.some(row => { const b = body.data.buildings.find(item => item.id === row.id); return b && !Object.hasOwn(b, 'skinPattern'); })) { await client.query('ROLLBACK'); return send(res, 409, { error: 'Reload the editor before saving to protect building materials.' }); }
    const existingFaces = await client.query("SELECT id FROM wayfinder.buildings WHERE campus_id=$1 AND face_skins <> '[]'::jsonb", [campusId]);
    if (existingFaces.rows.some(row => { const b = body.data.buildings.find(item => item.id === row.id); return b && !Object.hasOwn(b, 'faceSkins'); })) { await client.query('ROLLBACK'); return send(res, 409, { error: 'Reload the editor before saving to protect building face skins.' }); }
    const existingSkins = await client.query('SELECT id FROM wayfinder.buildings WHERE campus_id=$1 AND skin IS NOT NULL', [campusId]);
    if (existingSkins.rows.some(row => { const b = body.data.buildings.find(item => item.id === row.id); return b && !Object.hasOwn(b, 'skin'); })) { await client.query('ROLLBACK'); return send(res, 409, { error: 'Reload the editor before saving to protect building appearances.' }); }
    const existingColors = await client.query('SELECT id FROM wayfinder.buildings WHERE campus_id=$1 AND color IS NOT NULL', [campusId]);
    if (existingColors.rows.some(row => { const b = body.data.buildings.find(item => item.id === row.id); return b && !Object.hasOwn(b, 'color'); })) { await client.query('ROLLBACK'); return send(res, 409, { error: 'Reload the editor before saving to protect building colours.' }); }
    const existingModels = await client.query('SELECT id FROM wayfinder.buildings WHERE campus_id=$1 AND model IS NOT NULL', [campusId]);
    if (existingModels.rows.some(row => { const b = body.data.buildings.find(item => item.id === row.id); return b && !Object.hasOwn(b, 'model'); })) { await client.query('ROLLBACK'); return send(res, 409, { error: 'Reload the editor before saving to protect building models.' }); }
    const existingEntrances = await client.query('SELECT id FROM wayfinder.points WHERE campus_id=$1 AND entrance_role IS NOT NULL', [campusId]);
    if (existingEntrances.rows.some(row => { const p = body.data.points.find(item => item.id === row.id); return p && !Object.hasOwn(p, 'entranceRole'); })) { await client.query('ROLLBACK'); return send(res, 409, { error: 'Reload the editor before saving to protect entrance types.' }); }
    const existingDoors = await client.query('SELECT id FROM wayfinder.points WHERE campus_id=$1 AND room_id IS NOT NULL', [campusId]);
    if (existingDoors.rows.some(row => { const p = body.data.points.find(item => item.id === row.id); return p && !Object.hasOwn(p, 'roomId'); })) { await client.query('ROLLBACK'); return send(res, 409, { error: 'Reload the editor before saving to protect room-door links.' }); }
    const existingStairs = await client.query('SELECT id FROM wayfinder.points WHERE campus_id=$1 AND stair_design IS NOT NULL', [campusId]);
    if (existingStairs.rows.some(row => { const p = body.data.points.find(item => item.id === row.id); return p && !Object.hasOwn(p, 'stairDesign'); })) { await client.query('ROLLBACK'); return send(res, 409, { error: 'Reload the editor before saving to protect stair designs.' }); }
    // The complete workspace is saved as one revision, atomically. Foreign-key
    // cascades only affect this new application's campus, never legacy tables.
    await client.query('DELETE FROM wayfinder.edges WHERE campus_id=$1', [campusId]);
    await client.query('DELETE FROM wayfinder.campus_roads WHERE campus_id=$1', [campusId]);
    await client.query('DELETE FROM wayfinder.points WHERE campus_id=$1', [campusId]);
    await client.query('DELETE FROM wayfinder.floor_elements WHERE campus_id=$1', [campusId]);
    await client.query('DELETE FROM wayfinder.rooms WHERE campus_id=$1', [campusId]);
    await client.query('DELETE FROM wayfinder.floors WHERE campus_id=$1', [campusId]);
    await client.query('DELETE FROM wayfinder.buildings WHERE campus_id=$1', [campusId]);
    for (const b of body.data.buildings) await client.query('INSERT INTO wayfinder.buildings(id,campus_id,name,height,footprint,source,review_status,source_date,height_estimated,floor_count,skin,color,model,skin_pattern,face_skins) VALUES($1,$2,$3,$4,ST_SetSRID(ST_GeomFromGeoJSON($5),4326),$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15::jsonb)', [b.id, campusId, b.name, b.height, JSON.stringify(b.geometry || { type: 'Polygon', coordinates: [[...b.footprint, b.footprint[0]]] }), b.source || 'manual', b.reviewStatus || 'draft', b.sourceDate || null, b.heightEstimated ?? true, b.floorCount ?? null, b.skin || null, b.color || null, b.model ? JSON.stringify(b.model) : null, b.skinPattern || null, JSON.stringify(b.faceSkins || [])]);
    for (const b of body.data.buildings) for (const section of b.sections || []) await client.query('INSERT INTO wayfinder.building_sections(id,campus_id,building_id,name,height,floor_count,footprint) VALUES($1,$2,$3,$4,$5,$6,ST_SetSRID(ST_GeomFromGeoJSON($7),4326))', [section.id, campusId, b.id, section.name, section.height, section.floorCount ?? null, JSON.stringify(section.geometry)]);
    for (const f of body.data.floors) await client.query('INSERT INTO wayfinder.floors(id,campus_id,building_id,name,level,plan,outline,blocked_verticals,elevation) VALUES($1,$2,$3,$4,$5,$6,CASE WHEN $7::text IS NULL THEN NULL ELSE ST_SetSRID(ST_GeomFromGeoJSON($7),4326) END,$8::jsonb,$9)', [f.id, campusId, f.buildingId, f.name, f.level, f.plan ? JSON.stringify(f.plan) : null, f.outline ? JSON.stringify(f.outline) : null, JSON.stringify(f.blockedVerticals || []), f.elevation ?? null]);
    for (const e of body.data.elements || []) await client.query('INSERT INTO wayfinder.floor_elements(id,campus_id,building_id,floor_id,name,kind,geometry,interior) VALUES($1,$2,$3,$4,$5,$6,ST_SetSRID(ST_GeomFromGeoJSON($7),4326),$8)', [e.id, campusId, e.buildingId, e.floorId, e.name, e.kind, JSON.stringify(e.kind === 'room' ? { type: 'Polygon', coordinates: [[...e.coordinates, e.coordinates[0]]] } : { type: 'LineString', coordinates: e.coordinates }), e.interior ? JSON.stringify(e.interior) : null]);
    for (const p of body.data.points) await client.query('INSERT INTO wayfinder.points(id,campus_id,building_id,floor_id,name,kind,location,entrance_role,room_id,stair_design) VALUES($1,$2,$3,$4,$5,$6,ST_SetSRID(ST_MakePoint($7,$8),4326),$9,$10,$11::jsonb)', [p.id, campusId, p.buildingId || null, p.floorId || null, p.name, p.kind, ...p.coordinates, p.entranceRole || null, p.roomId || null, p.stairDesign ? JSON.stringify(p.stairDesign) : null]);
    for (const road of body.data.roads || []) await client.query('INSERT INTO wayfinder.campus_roads(id,campus_id,name,geometry,source_id,vehicle_allowed) VALUES($1,$2,$3,ST_SetSRID(ST_GeomFromGeoJSON($4),4326),$5,$6)', [road.id, campusId, road.name, JSON.stringify({ type: 'LineString', coordinates: road.coordinates }), road.sourceId || null, road.vehicleAllowed === true]);
    for (const e of body.data.edges) await client.query('INSERT INTO wayfinder.edges(id,campus_id,source_id,target_id,accessible) VALUES($1,$2,$3,$4,$5)', [e.id, campusId, e.from, e.to, e.accessible]);
    const boundary = body.data.boundary ? JSON.stringify({ type: 'Polygon', coordinates: [[...body.data.boundary, body.data.boundary[0]]] }) : null;
    if (boundary) {
      const geometry = await client.query('SELECT ST_IsValid(ST_SetSRID(ST_GeomFromGeoJSON($1),4326)) AS valid', [boundary]);
      if (!geometry.rows[0].valid) { const invalid = new Error('Campus boundary crosses itself or is not a valid polygon. Redraw it before saving.'); invalid.code = 'INVALID_BOUNDARY'; throw invalid; }
    }
    for (const area of body.data.areas || []) {
      const check = await client.query('SELECT ST_IsValid(ST_SetSRID(ST_GeomFromGeoJSON($1),4326)) AS valid', [JSON.stringify({ type: 'Polygon', coordinates: [[...area.coordinates, area.coordinates[0]]] })]);
      if (!check.rows[0].valid) { const invalid = new Error(`The ${area.name} area crosses itself. Redraw it before saving.`); invalid.code = 'INVALID_BOUNDARY'; throw invalid; }
    }
    const updated = await client.query('UPDATE wayfinder.campuses SET revision=revision+1, boundary=CASE WHEN $2::text IS NULL THEN NULL ELSE ST_SetSRID(ST_GeomFromGeoJSON($2),4326) END, vegetation=$3::jsonb, areas=$4::jsonb, objects=$5::jsonb WHERE id=$1 RETURNING revision', [campusId, boundary, JSON.stringify(body.data.vegetation || []), JSON.stringify(body.data.areas || []), JSON.stringify(body.data.objects || [])]);
    await client.query('COMMIT');
    return send(res, importing ? 201 : 200, { ...(importing ? { id: campusId, name: body.name } : {}), revision: Number(updated.rows[0].revision) });
  } catch (error) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    console.error('Database request failed:', error.message);
    if (error.code === 'INVALID_BOUNDARY') return send(res, 400, { error: error.message });
    if (error.code === '23514') return send(res, 400, { error: 'A building footprint or property is invalid. Check its outline and height.' });
    return send(res, 500, { error: 'Database operation failed. Check server logs and database setup.' });
  } finally { client?.release(); }
});
server.listen(port, '127.0.0.1', () => console.log(`Wayfinder API listening on http://127.0.0.1:${port}`));
