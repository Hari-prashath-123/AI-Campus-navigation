import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { pool } from './db.mjs';
import { clipRoadSegments } from './roads.mjs';
import { testGlb } from './glb-fixture.mjs';

const campusId = `integration-test-${randomUUID()}`;
const token = randomUUID();
const reservePort = () => new Promise((resolve, reject) => {
  const server = net.createServer();
  server.on('error', reject);
  server.listen(0, '127.0.0.1', () => { const port = server.address().port; server.close(() => resolve(port)); });
});
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function launch(port) {
  const child = spawn(process.execPath, ['server/server.mjs'], {
    env: { ...process.env, PORT: String(port), WAYFINDER_CAMPUS_ID: campusId, WAYFINDER_ADMIN_TOKEN: token },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) throw new Error(`API exited during startup: ${output}`);
    try { const res = await fetch(`http://127.0.0.1:${port}/api/campus`); if (res.ok) return child; } catch {}
    await delay(100);
  }
  child.kill();
  throw new Error(`API did not start: ${output}`);
}
const stop = child => new Promise(resolve => {
  if (!child || child.exitCode !== null) return resolve();
  child.once('exit', resolve);
  child.kill();
});

test('empty database, protected save, reload, and API restart', async () => {
  const port = await reservePort();
  const url = `http://127.0.0.1:${port}/api/campus`;
  const building = randomUUID(), floor = randomUUID(), secondBuilding = randomUUID(), secondFloor = randomUUID(), upperFloor = randomUUID(), entranceOutside = randomUUID(), entranceInside = randomUUID(), door = randomUUID(), edge = randomUUID(), roomId = randomUUID(), stairId = randomUUID();
  const data = {
    boundary: [[78.69, 10.89], [78.71, 10.89], [78.71, 10.91], [78.69, 10.91]],
    buildings: [{ id: building, name: 'Test building', footprint: [[78.7, 10.9], [78.701, 10.9], [78.701, 10.901]], height: 12, floorCount: 3, source: 'manual', sourceDate: '2026-01-01T00:00:00.000Z', heightEstimated: true, reviewStatus: 'draft', sections: [{ id: randomUUID(), name: 'Front', height: 12, floorCount: 4, geometry: { type: 'Polygon', coordinates: [[[78.7,10.9],[78.701,10.9],[78.701,10.901],[78.7,10.9]]] } }, { id: randomUUID(), name: 'Back', height: 15, floorCount: 5, geometry: { type: 'Polygon', coordinates: [[[78.701,10.9],[78.702,10.9],[78.702,10.901],[78.701,10.9]]] } }] }, { id: secondBuilding, name: 'Second block', footprint: [[78.71, 10.9], [78.711, 10.9], [78.711, 10.901]], height: 9, floorCount: null, source: 'manual', sourceDate: null, heightEstimated: true, reviewStatus: 'draft' }],
    floors: [{ id: floor, buildingId: building, name: 'Ground', level: 0, plan: { image: 'data:image/png;base64,iVBORw0KGgo=', corners: [[78.7,10.904], [78.704,10.904], [78.704,10.9], [78.7,10.9]] } }, { id: upperFloor, buildingId: building, name: 'First floor', level: 1, blockedVerticals: [stairId], outline: { type: 'Polygon', coordinates: [[[78.7,10.9],[78.701,10.9],[78.701,10.901],[78.7,10.9]]] } }, { id: secondFloor, buildingId: secondBuilding, name: 'Other ground', level: 0 }],
    points: [
      { id: entranceOutside, buildingId: building, floorId: null, name: 'Entrance outside', kind: 'building-entrance', entranceRole: 'main', coordinates: [78.7002, 10.9002] },
      { id: entranceInside, buildingId: building, floorId: floor, name: 'Entrance inside', kind: 'building-entrance', coordinates: [78.7002, 10.9002] },
      { id: door, buildingId: building, floorId: floor, name: 'Room door', kind: 'room-door', roomId, coordinates: [78.7003, 10.9003] },
      { id: stairId, buildingId: building, floorId: floor, name: 'Divided stairs', kind: 'stairs', stairDesign: { flights: 3 }, coordinates: [78.7004, 10.9004] },
      { id: randomUUID(), buildingId: null, floorId: null, name: 'Side gate', kind: 'campus-gate', entranceRole: 'side', coordinates: [78.7,10.9] },
    ],
    edges: [{ id: edge, from: entranceOutside, to: entranceInside, accessible: true }],
    roads: [{ id: randomUUID(), name: 'Main road', sourceId: 'provider-road:1', vehicleAllowed:true, coordinates: [[78.7,10.9],[78.701,10.9],[78.701,10.901]] }],
    areas: [{ id: randomUUID(), name: 'Parking', kind: 'parking', buildingId: building, coordinates: [[78.69,10.89],[78.695,10.89],[78.695,10.895]] }],
    vegetation: [{ type: 'Feature', properties: { kind: 'green', subtype: 'grass' }, geometry: { type: 'Polygon', coordinates: [[[78.69,10.89],[78.695,10.89],[78.695,10.895],[78.69,10.89]]] } }],
    elements: [
      { id: roomId, buildingId: building, floorId: floor, name: 'Mechanical Lab', kind: 'room', coordinates: [[78.7001,10.9001], [78.7004,10.9001], [78.7004,10.9004], [78.7001,10.9004]], interior: [{ id: randomUUID(), name: 'HOD cabin', kind: 'marker', coordinates: [[0.3,0.4]] }, { id: randomUUID(), name: 'Partition', kind: 'wall', coordinates: [[0.2,0.2],[0.7,0.2]] }, { id: randomUUID(), name: 'Room path', kind: 'path', coordinates: [[0.1,0.4],[0.3,0.4]] }] },
      { id: randomUUID(), buildingId: building, floorId: floor, name: 'Corridor', kind: 'corridor', coordinates: [[78.7001,10.9005], [78.7004,10.9005]] },
      { id: randomUUID(), buildingId: building, floorId: floor, name: 'Wall', kind: 'wall', coordinates: [[78.7001,10.9006], [78.7004,10.9006]] },
      { id: randomUUID(), buildingId: building, floorId: upperFloor, name: 'Upper room', kind: 'room', coordinates: [[78.7002,10.9002], [78.7003,10.9002], [78.7003,10.9003]] },
      { id: randomUUID(), buildingId: secondBuilding, floorId: secondFloor, name: 'Other room', kind: 'room', coordinates: [[78.7101,10.9001], [78.7104,10.9001], [78.7104,10.9004]] },
    ],
  };
  data.floors[1].elevation = 4.2;
  let child, createdCampus, importedCampus;
  try {
    const clipped = await clipRoadSegments(pool, [{ sourceId: 'test-road', name: 'Road', geometry: { type: 'LineString', coordinates: [[78.68, 10.9], [78.72, 10.9]] } }], data.boundary);
    assert.equal(clipped.length, 1);
    assert.match(clipped[0].sourceId, /^test-road:/);
    assert.deepEqual(clipped[0].coordinates, [[78.69, 10.9], [78.71, 10.9]]);
    child = await launch(port);
    const created = await fetch(`http://127.0.0.1:${port}/api/campuses`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token }, body: JSON.stringify({ name: 'Isolated named campus' }) });
    assert.equal(created.status, 201); createdCampus = (await created.json()).id;
    const listed = await (await fetch(`http://127.0.0.1:${port}/api/campuses`)).json();
    assert.ok(listed.campuses.some(item => item.id === createdCampus && item.name === 'Isolated named campus'));
    const geometryEndpoint = `http://127.0.0.1:${port}/api/geometry`;
    data.buildings[0].skin = 'glass';
    data.buildings[0].color = '#527fa1';
    data.buildings[0].skinPattern = 'brick';
    data.buildings[0].faceSkins = [{ face:`${data.buildings[0].sections[0].id}:0:0:0`, source:'Poly Haven: brick_4', image:'data:image/jpeg;base64,/9j/2Q==' }];
    data.buildings[0].model = { data: `data:model/gltf-binary;base64,${testGlb().toString('base64')}`, rotation: 45 };
    data.objects = [{ id:randomUUID(), name:'Tree', preset:'tree', coordinates:[78.7,10.9], width:4, depth:4, height:6, rotation:30, model:`data:model/gltf-binary;base64,${testGlb().toString('base64')}` }];
    const polygon = coordinates => ({ type: 'Polygon', coordinates: [coordinates] });
    const a = polygon([[78,10],[78.01,10],[78.01,10.01],[78,10.01],[78,10]]);
    const b = polygon([[78.02,10],[78.03,10],[78.03,10.01],[78.02,10.01],[78.02,10]]);
    const cutArea = polygon([[78.002,10.002],[78.004,10.002],[78.004,10.004],[78.002,10.004],[78.002,10.002]]);
    const operate = (operation, geometries) => fetch(geometryEndpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token }, body: JSON.stringify({ operation, geometries }) });
    const merged = await operate('union', [a,b]); assert.equal(merged.status, 200); assert.equal((await merged.json()).geometry.type, 'MultiPolygon');
    const cut = await operate('difference', [a,cutArea]); assert.equal(cut.status, 200); assert.equal((await cut.json()).geometry.coordinates.length, 2);
    const bridge = polygon([[78.009,10.004],[78.021,10.004],[78.021,10.006],[78.009,10.006],[78.009,10.004]]);
    const separate = { type: 'MultiPolygon', coordinates: [a.coordinates, b.coordinates] };
    const joined = await operate('union', [separate, bridge]); assert.equal(joined.status, 200); assert.equal((await joined.json()).geometry.type, 'Polygon');
    const bridgeOnly = await operate('difference', [bridge, separate]); assert.equal(bridgeOnly.status, 200); assert.equal((await bridgeOnly.json()).geometry.type, 'Polygon');
    const initial = await (await fetch(url)).json();
    assert.deepEqual(initial, { revision: 0, data: { boundary: null, buildings: [], floors: [], points: [], edges: [], elements: [] } });
    const write = (revision, adminToken = token) => fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': adminToken }, body: JSON.stringify({ revision, data }) });
    assert.equal((await write(0, 'wrong-token')).status, 401);
    const saved = await write(0);
    assert.equal(saved.status, 200, JSON.stringify(await saved.clone().json()));
    assert.equal((await saved.json()).revision, 1);
    assert.equal((await write(0)).status, 409);
    const staleFloor = structuredClone(data); delete staleFloor.floors[1].outline;
    const stale = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token }, body: JSON.stringify({ revision: 1, data: staleFloor }) });
    assert.equal(stale.status, 409); assert.match((await stale.json()).error, /floor layouts/i);
    const staleVertical = structuredClone(data); delete staleVertical.floors[1].blockedVerticals;
    const staleVerticalSave = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token }, body: JSON.stringify({ revision: 1, data: staleVertical }) });
    assert.equal(staleVerticalSave.status, 409); assert.match((await staleVerticalSave.json()).error, /hidden stairs and lifts/i);
    const staleElevation = structuredClone(data); delete staleElevation.floors[1].elevation;
    const staleElevationSave = await fetch(url, { method:'PUT', headers:{ 'Content-Type':'application/json', 'X-Admin-Token':token }, body:JSON.stringify({ revision:1, data:staleElevation }) });
    assert.equal(staleElevationSave.status,409); assert.match((await staleElevationSave.json()).error,/floor elevations/i);
    const staleInterior = structuredClone(data); delete staleInterior.elements[0].interior;
    const staleRoom = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token }, body: JSON.stringify({ revision: 1, data: staleInterior }) });
    assert.equal(staleRoom.status, 409); assert.match((await staleRoom.json()).error, /room interiors/i);
    const staleColor = structuredClone(data); delete staleColor.buildings[0].color;
    const staleAppearance = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token }, body: JSON.stringify({ revision: 1, data: staleColor }) });
    assert.equal(staleAppearance.status, 409); assert.match((await staleAppearance.json()).error, /building colours/i);
    const staleObjects = structuredClone(data); delete staleObjects.objects;
    const staleObjectSave = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token }, body: JSON.stringify({ revision: 1, data: staleObjects }) });
    assert.equal(staleObjectSave.status, 409); assert.match((await staleObjectSave.json()).error, /3D objects/i);
    const staleRoads = structuredClone(data); delete staleRoads.roads[0].vehicleAllowed;
    const staleRoadSave = await fetch(url,{method:'PUT',headers:{'Content-Type':'application/json','X-Admin-Token':token},body:JSON.stringify({revision:1,data:staleRoads})});
    assert.equal(staleRoadSave.status,409); assert.match((await staleRoadSave.json()).error,/vehicle road settings/i);
    const stalePattern = structuredClone(data); delete stalePattern.buildings[0].skinPattern;
    const stalePatternSave = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token }, body: JSON.stringify({ revision: 1, data: stalePattern }) });
    assert.equal(stalePatternSave.status, 409); assert.match((await stalePatternSave.json()).error, /building materials/i);
    const staleFaces = structuredClone(data); delete staleFaces.buildings[0].faceSkins;
    const staleFaceSave = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token }, body: JSON.stringify({ revision: 1, data: staleFaces }) });
    assert.equal(staleFaceSave.status, 409); assert.match((await staleFaceSave.json()).error, /face skins/i);
    const staleModel = structuredClone(data); delete staleModel.buildings[0].model;
    const staleModelSave = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token }, body: JSON.stringify({ revision: 1, data: staleModel }) });
    assert.equal(staleModelSave.status, 409); assert.match((await staleModelSave.json()).error, /building models/i);
    const invalid = { ...data, boundary: [[78.69, 10.89], [78.71, 10.91], [78.71, 10.89], [78.69, 10.91]] };
    const invalidSave = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token }, body: JSON.stringify({ revision: 1, data: invalid }) });
    assert.equal(invalidSave.status, 400);
    assert.match((await invalidSave.json()).error, /boundary/i);
    const reloaded = await (await fetch(url)).json();
    assert.equal(reloaded.revision, 1);
    assert.deepEqual(reloaded.data.boundary, data.boundary);
    assert.deepEqual(reloaded.data.vegetation, data.vegetation);
    assert.deepEqual(reloaded.data.areas, data.areas);
    assert.deepEqual(reloaded.data.objects, data.objects);
    const transferUrl = `http://127.0.0.1:${port}/api/campus-import`;
    const transfer = { format: 'wayfinder-campus', version: 1, name: 'Restored campus', data: reloaded.data };
    const importRequest = body => fetch(transferUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token }, body: JSON.stringify(body) });
    assert.equal((await importRequest({ ...transfer, version: 999 })).status, 400);
    const imported = await importRequest(transfer); assert.equal(imported.status, 201, JSON.stringify(await imported.clone().json())); importedCampus = (await imported.json()).id;
    const restored = (await (await fetch(`${url}?id=${importedCampus}`)).json()).data;
    assert.deepEqual(restored.boundary, data.boundary);
    assert.deepEqual(restored.vegetation, data.vegetation);
    assert.equal(restored.objects[0].name, 'Tree'); assert.notEqual(restored.objects[0].id, data.objects[0].id); assert.equal(restored.objects[0].model, data.objects[0].model);
    const restoredBuilding = restored.buildings.find(b => b.name === 'Test building');
    assert.notEqual(restoredBuilding.id, building); assert.deepEqual(restoredBuilding.model, data.buildings[0].model);
    assert.equal(restoredBuilding.faceSkins[0].face, `${restoredBuilding.sections.find(s => s.name === 'Front').id}:0:0:0`);
    const restoredFloor = restored.floors.find(f => f.name === 'Ground'); assert.equal(restoredFloor.buildingId, restoredBuilding.id); assert.deepEqual(restoredFloor.plan, data.floors[0].plan);
    const restoredRoom = restored.elements.find(e => e.name === 'Mechanical Lab'); assert.equal(restoredRoom.floorId, restoredFloor.id); assert.equal(restoredRoom.interior.length, 3);
    const restoredDoor = restored.points.find(p => p.name === 'Room door'); assert.equal(restoredDoor.roomId, restoredRoom.id);
    assert.deepEqual(restored.points.find(p => p.name === 'Divided stairs').stairDesign, { flights: 3 });
    assert.deepEqual(restored.floors.find(f => f.name === 'First floor').blockedVerticals, [restored.points.find(p => p.name === 'Divided stairs').id]);
    assert.equal(restored.floors.find(f => f.name === 'First floor').elevation,4.2);
    const restoredOutside = restored.points.find(p => p.name === 'Entrance outside'), restoredInside = restored.points.find(p => p.name === 'Entrance inside');
    assert.ok(restored.edges.some(e => e.from === restoredOutside.id && e.to === restoredInside.id));
    assert.equal(restored.roads.length, data.roads.length); assert.equal(restored.roads[0].vehicleAllowed,true); assert.equal(restored.areas[0].buildingId, restoredBuilding.id);
    for (const key of ['buildings', 'floors', 'points', 'edges', 'elements', 'roads']) {
      const byId = list => [...list].sort((a, b) => a.id.localeCompare(b.id));
      assert.deepEqual(byId(reloaded.data[key]), byId(data[key]));
    }
    const outer = [[78.7, 10.9], [78.704, 10.9], [78.704, 10.904], [78.7, 10.904], [78.7, 10.9]];
    const hole = [[78.701, 10.901], [78.701, 10.902], [78.702, 10.902], [78.702, 10.901], [78.701, 10.901]];
    const other = [[78.705, 10.9], [78.706, 10.9], [78.706, 10.901], [78.705, 10.901], [78.705, 10.9]];
    data.buildings[0] = { ...data.buildings[0], name: 'Reviewed building', height: 18, floorCount: 4, footprint: outer.slice(0, -1), geometry: { type: 'MultiPolygon', coordinates: [[outer, hole], [other]] }, reviewStatus: 'verified', heightEstimated: false };
    const edited = await write(1);
    assert.equal(edited.status, 200, JSON.stringify(await edited.clone().json()));
    assert.equal((await edited.json()).revision, 2);
    await stop(child); child = null;
    child = await launch(port);
    const restarted = await (await fetch(url)).json();
    assert.equal(restarted.revision, 2);
    assert.deepEqual(restarted.data.buildings.find(b => b.id === building), data.buildings[0]);
    assert.deepEqual(restarted.data.floors.find(f => f.id === floor).plan, data.floors[0].plan);
    assert.deepEqual(restarted.data.floors.find(f => f.id === upperFloor).outline, data.floors[1].outline);
    assert.deepEqual(restarted.data.elements.sort((a,b) => a.id.localeCompare(b.id)), data.elements.sort((a,b) => a.id.localeCompare(b.id)));
    assert.deepEqual(restarted.data.vegetation, data.vegetation);
    assert.deepEqual(restarted.data.areas, data.areas);
    assert.deepEqual(restarted.data.objects, data.objects);
    assert.deepEqual(restarted.data.roads, data.roads);
    assert.equal(restarted.data.edges[0].id, edge);
    const modified = structuredClone(restarted.data);
    modified.boundary = null;
    modified.points.find(point => point.kind === 'campus-gate').name = 'Renamed side gate';
    modified.points.find(point => point.id === entranceOutside).name = 'Renamed entrance';
    modified.buildings = modified.buildings.filter(item => item.id !== secondBuilding);
    modified.floors = modified.floors.filter(item => item.buildingId !== secondBuilding);
    modified.elements = modified.elements.filter(item => item.buildingId !== secondBuilding);
    const updated = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token }, body: JSON.stringify({ revision: 2, data: modified }) });
    assert.equal(updated.status, 200, JSON.stringify(await updated.clone().json()));
    const final = await (await fetch(url)).json();
    assert.equal(final.data.boundary, null);
    assert.equal(final.data.buildings.some(item => item.id === secondBuilding), false);
    assert.equal(final.data.points.find(point => point.kind === 'campus-gate').name, 'Renamed side gate');
    assert.equal(final.data.points.find(point => point.id === entranceOutside).name, 'Renamed entrance');
  } finally {
    await stop(child);
    if (createdCampus) await pool.query('DELETE FROM wayfinder.campuses WHERE id=$1', [createdCampus]);
    if (importedCampus) await pool.query('DELETE FROM wayfinder.campuses WHERE id=$1', [importedCampus]);
    // Delete only the random, isolated campus created by this test.
    await pool.query('DELETE FROM wayfinder.campuses WHERE id=$1', [campusId]);
    await pool.end();
  }
});
