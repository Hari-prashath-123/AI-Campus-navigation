import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MercatorCoordinate, type CustomLayerInterface, type CustomRenderMethodInput, type Map } from 'maplibre-gl';
import { buildingBounds } from './building-transform';
import type { Building } from './model';
import { validateGlbBytes } from './glb-validate.mjs';

export async function parseModel(bytes: Uint8Array) {
  validateGlbBytes(bytes);
  const copy = new Uint8Array(bytes);
  const gltf = await new GLTFLoader().parseAsync(copy.buffer, '');
  const box = new THREE.Box3().setFromObject(gltf.scene);
  const size = box.getSize(new THREE.Vector3());
  if (![size.x, size.y, size.z].every(n => Number.isFinite(n) && n > 0.00001)) throw new Error('The model must have measurable width, height and depth.');
  return { scene: gltf.scene, box, size };
}

type Entry = { data: string; building: Building; scene?: THREE.Scene; root?: THREE.Group; size?: THREE.Vector3 };
export class BuildingModels implements CustomLayerInterface {
  id = 'building-models'; type = 'custom' as const; renderingMode = '3d' as const;
  private map?: Map; private renderer?: THREE.WebGLRenderer; private camera = new THREE.Camera();
  private entries = new globalThis.Map<string, Entry>();
  constructor(private onLoaded: (ids: string[]) => void) {}
  onAdd(map: Map, gl: WebGL2RenderingContext) { this.map = map; this.renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true }); this.renderer.autoClear = false; }
  update(buildings: Building[]) {
    const wanted = new Set(buildings.filter(b => b.model).map(b => b.id));
    for (const [id, entry] of this.entries) if (!wanted.has(id)) { this.dispose(entry); this.entries.delete(id); }
    for (const building of buildings) {
      if (!building.model) continue;
      const existing = this.entries.get(building.id);
      if (existing?.data === building.model.data) { existing.building = building; continue; }
      if (existing) this.dispose(existing);
      const entry: Entry = { data: building.model.data, building }; this.entries.set(building.id, entry);
      const binary = atob(entry.data.slice(entry.data.indexOf(',') + 1));
      const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
      parseModel(bytes).then(({ scene: model, box, size }) => {
        if (this.entries.get(building.id) !== entry) return;
        const center = box.getCenter(new THREE.Vector3());
        model.position.sub(new THREE.Vector3(center.x, box.min.y, center.z));
        const root = new THREE.Group(); root.add(model);
        const scene = new THREE.Scene(); scene.add(root); scene.add(new THREE.AmbientLight(0xffffff, 2));
        const light = new THREE.DirectionalLight(0xffffff, 2); light.position.set(1, 3, 2); scene.add(light);
        Object.assign(entry, { scene, root, size }); this.notify(); this.map?.triggerRepaint();
      }).catch(error => { console.error('Could not display building model:', error); this.notify(); });
    }
    this.notify(); this.map?.triggerRepaint();
  }
  private notify() { this.onLoaded([...this.entries].filter(([, e]) => e.scene).map(([id]) => id)); }
  render(_gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    if (!this.renderer) return;
    for (const { building, scene, root, size } of this.entries.values()) {
      if (!scene || !root || !size || !building.model) continue;
      const bounds = buildingBounds(building.geometry || { type: 'Polygon', coordinates: [[...building.footprint, building.footprint[0]]] });
      const lon = (bounds[0] + bounds[2]) / 2, lat = (bounds[1] + bounds[3]) / 2;
      const coord = MercatorCoordinate.fromLngLat([lon, lat], 0), scale = coord.meterInMercatorCoordinateUnits();
      root.scale.set((bounds[2] - bounds[0]) * 111195 * Math.cos(lat * Math.PI / 180) / size.x, (building.sections?.length ? Math.max(...building.sections.map(s => s.height)) : building.height) / size.y, (bounds[3] - bounds[1]) * 111195 / size.z);
      const local = new THREE.Matrix4().makeTranslation(coord.x, coord.y, coord.z).scale(new THREE.Vector3(scale, -scale, scale)).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)).multiply(new THREE.Matrix4().makeRotationY(building.model.rotation * Math.PI / 180));
      this.camera.projectionMatrix = new THREE.Matrix4().fromArray(args.defaultProjectionData.mainMatrix).multiply(local);
      this.renderer.resetState(); this.renderer.render(scene, this.camera);
    }
  }
  private dispose(entry: Entry) { entry.scene?.traverse(object => { if (object instanceof THREE.Mesh) { object.geometry.dispose(); const materials = Array.isArray(object.material) ? object.material : [object.material]; materials.forEach(material => { Object.values(material).forEach(value => { if (value instanceof THREE.Texture) value.dispose(); }); material.dispose(); }); } }); }
  onRemove() { for (const entry of this.entries.values()) this.dispose(entry); this.entries.clear(); this.renderer?.dispose(); this.renderer = undefined; this.map = undefined; }
}
