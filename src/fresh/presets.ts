import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type { Building, CampusObject } from './model';

export const OBJECT_PRESETS = [
  { id:'tree', name:'Campus tree', width:4, depth:4, height:6 },
  { id:'bench', name:'Park bench', width:2, depth:.8, height:1 },
  { id:'lamp', name:'Street lamp', width:1, depth:1, height:5 },
  { id:'bollard', name:'Safety bollard', width:.4, depth:.4, height:1 },
] as const;
export const SKIN_PRESETS = [
  { id:'brick', name:'Red brick' }, { id:'windows', name:'Blue glass windows' }, { id:'concrete', name:'Concrete panels' },
] as const;

export function skinCanvas(id: typeof SKIN_PRESETS[number]['id']) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64; const ctx = c.getContext('2d'); if (!ctx) throw new Error('Canvas unavailable.');
  if (id === 'brick') { ctx.fillStyle = '#a97161'; ctx.fillRect(0,0,64,64); ctx.strokeStyle = '#e1c6b9'; ctx.lineWidth = 2; for (let y=0;y<=64;y+=16) { ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(64,y); ctx.stroke(); for (let x=(y/16%2)*16;x<=64;x+=32) { ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x,y+16); ctx.stroke(); } } }
  if (id === 'windows') { ctx.fillStyle = '#cad5dc'; ctx.fillRect(0,0,64,64); ctx.fillStyle = '#5d9ab4'; for(let x=3;x<64;x+=16) for(let y=3;y<64;y+=16) ctx.fillRect(x,y,11,11); }
  if (id === 'concrete') { ctx.fillStyle = '#b8c0c3'; ctx.fillRect(0,0,64,64); ctx.strokeStyle = '#8d999f'; ctx.lineWidth = 2; ctx.strokeRect(1,1,62,62); ctx.beginPath(); ctx.moveTo(32,0); ctx.lineTo(32,64); ctx.moveTo(0,32); ctx.lineTo(64,32); ctx.stroke(); }
  return c;
}

export async function presetGlb(id: string): Promise<Blob> {
  const root = new THREE.Group();
  const mesh = (geometry: THREE.BufferGeometry, color: number, x:number,y:number,z:number) => { const m = new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color,roughness:.85})); m.position.set(x,y,z); root.add(m); };
  if (id === 'tree') { mesh(new THREE.CylinderGeometry(.12,.18,1.1,8),0x79533c,0,.55,0); mesh(new THREE.ConeGeometry(.95,2.3,10),0x2d8d52,0,2,0); }
  else if (id === 'bench') { mesh(new THREE.BoxGeometry(1.7,.12,.55),0x9c6a42,0,.5,0); mesh(new THREE.BoxGeometry(1.7,.65,.1),0x9c6a42,0,.88,-.23); for(const x of [-.65,.65]) mesh(new THREE.BoxGeometry(.12,.5,.45),0x39485a,x,.25,0); }
  else if (id === 'lamp') { mesh(new THREE.CylinderGeometry(.07,.1,3.5,8),0x465769,0,1.75,0); mesh(new THREE.BoxGeometry(.7,.12,.18),0x465769,.3,3.45,0); mesh(new THREE.BoxGeometry(.4,.16,.3),0xffe8a1,.55,3.35,0); }
  else if (id === 'bollard') { mesh(new THREE.CylinderGeometry(.18,.22,1,10),0xe3b53b,0,.5,0); mesh(new THREE.CylinderGeometry(.185,.185,.16,10),0x263747,0,.7,0); }
  else throw new Error('Unknown object preset.');
  const output = await new GLTFExporter().parseAsync(root,{binary:true});
  root.traverse(obj => { if (obj instanceof THREE.Mesh) { obj.geometry.dispose(); (obj.material as THREE.Material).dispose(); } });
  if (!(output instanceof ArrayBuffer)) throw new Error('Could not generate the model.');
  return new Blob([output],{type:'model/gltf-binary'});
}
export async function blobData(blob: Blob): Promise<string> { return await new Promise((resolve,reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error('Could not read the preset.')); reader.readAsDataURL(blob); }); }
export function downloadBlob(blob: Blob, name:string) { const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href=url; a.download=name; a.click(); setTimeout(() => URL.revokeObjectURL(url),1000); }

export function objectAsBuilding(object: CampusObject): Building {
  const [lng,lat] = object.coordinates, x = object.width / (2*111195*Math.cos(lat*Math.PI/180)), y = object.depth/(2*111195);
  return { id:object.id, name:object.name, height:object.height, footprint:[[lng-x,lat-y],[lng+x,lat-y],[lng+x,lat+y],[lng-x,lat+y]], model:{data:object.model,rotation:object.rotation} };
}
