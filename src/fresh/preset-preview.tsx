import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { parseModel } from './glb-layer';
import { presetGlb, skinCanvas, SKIN_PRESETS } from './presets';

/** Render the same model that will be placed, rather than an unrelated icon. */
export function PresetPreview({ id, name }: { id: string; name: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let disposed = false, renderer: THREE.WebGLRenderer | undefined, model: THREE.Object3D | undefined;
    presetGlb(id).then(blob => blob.arrayBuffer()).then(bytes => parseModel(new Uint8Array(bytes))).then(result => {
      model = result.scene;
      if (disposed) { model.traverse(object => { if (object instanceof THREE.Mesh) { object.geometry.dispose(); for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose(); } }); return; }
      const center = result.box.getCenter(new THREE.Vector3());
      model.position.sub(center);
      const size = Math.max(result.size.x, result.size.y, result.size.z), scene = new THREE.Scene();
      scene.add(model, new THREE.AmbientLight(0xffffff, 2));
      const light = new THREE.DirectionalLight(0xffffff, 2); light.position.set(2, 4, 3); scene.add(light);
      const camera = new THREE.PerspectiveCamera(40, 1, .01, size * 30);
      camera.position.set(size * 1.5, size * 1.2, size * 1.8); camera.lookAt(0, 0, 0);
      renderer = new THREE.WebGLRenderer({ canvas: element, antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.setSize(72, 72, false);
      renderer.render(scene, camera);
    }).catch(() => { element.setAttribute('aria-label', `${name} preview unavailable`); });
    return () => {
      disposed = true;
      model?.traverse(object => { if (object instanceof THREE.Mesh) { object.geometry.dispose(); for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose(); } });
      renderer?.dispose(); renderer?.forceContextLoss();
    };
  }, [id, name]);
  return <canvas ref={canvas} className="fresh-preset-preview" role="img" aria-label={`${name} 3D preview`} />;
}

export function SkinPreview({ id, name }: { id: typeof SKIN_PRESETS[number]['id']; name: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const ctx = canvas.current?.getContext('2d'); if (ctx) ctx.drawImage(skinCanvas(id), 0, 0); }, [id]);
  return <canvas ref={canvas} width={64} height={64} className="fresh-preset-preview" role="img" aria-label={`${name} skin preview`} />;
}
