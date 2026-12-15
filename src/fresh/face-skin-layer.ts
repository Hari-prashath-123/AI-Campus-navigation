import * as THREE from 'three';
import { MercatorCoordinate, type CustomLayerInterface, type CustomRenderMethodInput, type Map } from 'maplibre-gl';
import { buildingFaces } from './building-faces';
import type { Building } from './model';

type Entry = { signature:string; scene:THREE.Scene; position:[number,number] };

/** Textured wall overlays leave the extrusion's roof and unselected faces intact. */
export class FaceSkinLayer implements CustomLayerInterface {
  id = 'face-skins'; type = 'custom' as const; renderingMode = '3d' as const;
  private map?: Map; private renderer?: THREE.WebGLRenderer; private camera = new THREE.Camera();
  private entries = new globalThis.Map<string, Entry>();
  onAdd(map:Map, gl:WebGL2RenderingContext) { this.map=map; this.renderer=new THREE.WebGLRenderer({canvas:map.getCanvas(),context:gl}); this.renderer.autoClear=false; }
  update(buildings:Building[]) {
    const active = new Set(buildings.filter(b => b.faceSkins?.length && !b.model).map(b => b.id));
    for (const [id, entry] of this.entries) if (!active.has(id)) { this.dispose(entry); this.entries.delete(id); }
    for (const building of buildings) {
      if (!active.has(building.id)) continue;
      const faces=buildingFaces(building), signature=JSON.stringify([faces,building.faceSkins]);
      const old=this.entries.get(building.id); if (old?.signature===signature) continue;
      if (old) this.dispose(old);
      const center=building.footprint[0]; if (!center) continue;
      const scene=new THREE.Scene(), scaleX=111195*Math.cos(center[1]*Math.PI/180), scaleY=111195;
      const entry:Entry={signature,scene,position:center}; this.entries.set(building.id,entry);
      for (const skin of building.faceSkins || []) {
        const face=faces.find(f=>f.id===skin.face); if (!face) continue;
        const ax=(face.a[0]-center[0])*scaleX, ay=(face.a[1]-center[1])*scaleY, bx=(face.b[0]-center[0])*scaleX, by=(face.b[1]-center[1])*scaleY;
        const length=Math.hypot(bx-ax,by-ay); if (length < .01) continue;
        const image=new Image(); const texture=new THREE.Texture(image); texture.colorSpace=THREE.SRGBColorSpace; texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
        image.onload=()=>{ if (this.entries.get(building.id)!==entry) return; texture.needsUpdate=true; this.map?.triggerRepaint(); }; image.src=skin.image;
        const material=new THREE.MeshBasicMaterial({map:texture,side:THREE.DoubleSide});
        for (const direction of [-1,1]) {
          const ox=-(by-ay)/length*.08*direction, oy=(bx-ax)/length*.08*direction;
          const vertices=[ax+ox,ay+oy,0,bx+ox,by+oy,0,bx+ox,by+oy,face.height, ax+ox,ay+oy,0,bx+ox,by+oy,face.height,ax+ox,ay+oy,face.height];
          const geometry=new THREE.BufferGeometry(); geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
          geometry.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,length/5,0,length/5,face.height/5,0,0,length/5,face.height/5,0,face.height/5],2));
          scene.add(new THREE.Mesh(geometry,material));
        }
      }
    }
    this.map?.triggerRepaint();
  }
  render(_gl:WebGL2RenderingContext,args:CustomRenderMethodInput) {
    if (!this.renderer) return;
    for (const entry of this.entries.values()) {
      const coord=MercatorCoordinate.fromLngLat(entry.position,0), scale=coord.meterInMercatorCoordinateUnits();
      const transform=new THREE.Matrix4().makeTranslation(coord.x,coord.y,coord.z).scale(new THREE.Vector3(scale,-scale,scale));
      this.camera.projectionMatrix=new THREE.Matrix4().fromArray(args.defaultProjectionData.mainMatrix).multiply(transform);
      this.renderer.resetState(); this.renderer.render(entry.scene,this.camera);
    }
  }
  private dispose(entry:Entry) { entry.scene.traverse(object=>{ if (object instanceof THREE.Mesh) { object.geometry.dispose(); const mat=object.material as THREE.MeshBasicMaterial; mat.map?.dispose(); mat.dispose(); } }); }
  onRemove() { for (const entry of this.entries.values()) this.dispose(entry); this.entries.clear(); this.renderer?.dispose(); this.renderer=undefined; this.map=undefined; }
}
