import { afterAll, expect, test } from 'vitest';
import { randomUUID } from 'node:crypto';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { pool } from './db.mjs';
import { findRoute, type Campus } from '../src/fresh/model';

const campusId = `route-test-${randomUUID()}`;
const token = randomUUID();
let server: ChildProcess | undefined;
const stop = async () => { const child = server; server = undefined; if (child && child.exitCode === null) await new Promise<void>(resolve => { child.once('exit', () => resolve()); child.kill(); }); };
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const port = await new Promise<number>((resolve, reject) => { const socket = createServer(); socket.on('error', reject); socket.listen(0, '127.0.0.1', () => { const address = socket.address(); if (!address || typeof address === 'string') return reject(new Error('No test port')); socket.close(() => resolve(address.port)); }); });
const url = `http://127.0.0.1:${port}/api/campus`;
async function launch() {
  server = spawn(process.execPath, ['server/server.mjs'], { env: { ...process.env, PORT: String(port), WAYFINDER_CAMPUS_ID: campusId, WAYFINDER_ADMIN_TOKEN: token }, stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(url)).ok) return; } catch { /* wait for API */ } await delay(100); }
  throw new Error('Test API did not start');
}
afterAll(async () => { await stop(); await pool.query('DELETE FROM wayfinder.campuses WHERE id=$1', [campusId]); await pool.end(); }, 30_000);

test('saved roads and corridors route through an entrance after an API restart', async () => {
  const [building, floor, gate, outdoor, indoor, door, destination, road, corridor, lift, branch, room, marker, roomPath] = Array.from({ length: 14 }, () => randomUUID());
  const point = (id: string, name: string, kind: Campus['points'][number]['kind'], x: number, y: number, onFloor: boolean) => ({ id, name, kind, coordinates: [78 + x * 0.00001, 10 + y * 0.00001] as [number, number], floorId: onFloor ? floor : null, buildingId: id === gate ? null : building });
  const points = [point(gate, 'Gate', 'campus-gate', 0, 0, false), point(outdoor, 'Entrance outside', 'building-entrance', 2, 2, false), point(indoor, 'Entrance inside', 'building-entrance', 0, 0, true), point(door, 'Door', 'room-door', 2, 2, true), point(destination, 'Lab', 'destination', 2, 2, true), point(lift, 'Lift', 'elevator', 4, 0.5, true)];
  const roomDoor = { ...points[3], roomId: room };
  points[3] = roomDoor;
  const data: Campus = {
    buildings: [{ id: building, name: 'Block', footprint: [[78,10],[78.001,10],[78.001,10.001]], height: 12 }],
    floors: [{ id: floor, buildingId: building, name: 'Ground', level: 0 }], points,
    roads: [{ id: road, name: 'Road', vehicleAllowed:true, coordinates: [points[0].coordinates, [78, 10.00002], points[1].coordinates] }],
    elements: [{ id: corridor, buildingId: building, floorId: floor, name: 'Hall', kind: 'corridor', coordinates: [points[2].coordinates, [78, 10.00002], points[3].coordinates] }, { id: branch, buildingId: building, floorId: floor, name: 'Hall', kind: 'corridor', coordinates: [[78, 10.00001], points[5].coordinates] }, { id: room, buildingId: building, floorId: floor, name:'Lab room', kind:'room', coordinates:[[78.00001,10.00001],[78.00007,10.00001],[78.00007,10.00007],[78.00001,10.00007]], interior:[{ id:roomPath, name:'Room route', kind:'path', coordinates:[[0.1666667,0.8333333],[0.8,0.5]] }, { id:marker, name:'Staff desk', kind:'marker', coordinates:[[0.8,0.5]] }] }],
    edges: [{ id: randomUUID(), from: outdoor, to: indoor, accessible: true }, { id: randomUUID(), from: door, to: destination, accessible: true }],
  };
  await launch();
  const save = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token }, body: JSON.stringify({ revision: 0, data }) });
  expect(save.status, JSON.stringify(await save.clone().json())).toBe(200);
  await stop(); await launch();
  const reloaded = await (await fetch(url)).json();
  const route = findRoute(reloaded.data, gate, destination);
  expect(route?.map(p => p.id)).toEqual(expect.arrayContaining([gate, outdoor, indoor, door, destination]));
  expect(route?.some(p => p.floorId === null && p.id.startsWith('line:'))).toBe(true);
  expect(route?.some(p => p.floorId === floor && p.id.startsWith('line:'))).toBe(true);
  expect(findRoute(reloaded.data, indoor, lift)?.map(p => p.id)).toEqual(expect.arrayContaining([indoor, lift]));
  expect(findRoute(reloaded.data, gate, outdoor, false, 'car')?.map(p => p.id)).toEqual(expect.arrayContaining([gate, outdoor]));
  expect(findRoute(reloaded.data, gate, destination, false, 'car')).toBeNull();
  expect(findRoute(reloaded.data, gate, `room-marker:${marker}`)?.map(p => p.id)).toEqual(expect.arrayContaining([gate, outdoor, indoor, door, `room-marker:${marker}`]));
  expect(findRoute({ ...reloaded.data, roads: [] }, gate, destination)).toBeNull();
}, 30000);
