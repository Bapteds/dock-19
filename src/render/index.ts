/** Propriétaire : dev-rendu. Version de la vague 0 : un sol et un cube éclairés. */
import {
  AmbientLight, BoxGeometry, Color, DirectionalLight, Mesh, MeshStandardMaterial, OrthographicCamera,
  PCFShadowMap, PlaneGeometry, Scene, Vector3, WebGLRenderer,
} from 'three';
import type { Renderer } from '../app/api';

export function createRenderer(canvas: HTMLCanvasElement): Renderer {
  const gl = new WebGLRenderer({ canvas, antialias: true });
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = PCFShadowMap;
  const scene = new Scene();
  scene.background = new Color('#0b0e14');

  const ground = new Mesh(new PlaneGeometry(20, 20), new MeshStandardMaterial({ color: '#3a4150', roughness: 0.6 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  const cube = new Mesh(new BoxGeometry(2, 2, 2), new MeshStandardMaterial({ color: '#ff8a3d', roughness: 0.5 }));
  cube.position.y = 1;
  cube.castShadow = true;
  const sun = new DirectionalLight('#ffd9b0', 3);
  sun.position.set(4, 9, 6);
  sun.castShadow = true;
  scene.add(ground, cube, sun, new AmbientLight('#6f8fc0', 1.2));

  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  camera.position.set(20, 20, 20);
  camera.lookAt(0, 0, 0);
  const viewHeight = 16;

  return {
    async load(onProgress) {
      onProgress(1);
    },
    render() {
      gl.render(scene, camera);
    },
    resize(width, height, pixelRatio) {
      gl.setPixelRatio(pixelRatio);
      gl.setSize(width, height, false);
      const halfH = viewHeight / 2;
      const halfW = (halfH * width) / height;
      Object.assign(camera, { left: -halfW, right: halfW, top: halfH, bottom: -halfH });
      camera.updateProjectionMatrix();
    },
    pick: () => ({ unitId: null, containerId: null, ground: null }),
    pickBox: () => [],
    project(pos, height) {
      const p = new Vector3(pos.x, height, pos.z).project(camera);
      if (Math.abs(p.x) > 1 || Math.abs(p.y) > 1) return null;
      return { x: ((p.x + 1) / 2) * canvas.clientWidth, y: ((1 - p.y) / 2) * canvas.clientHeight };
    },
    rotateCamera() {},
    zoomCamera() {},
    panCamera() {},
    focusOn() {},
    cameraTarget: () => ({ x: 0, z: 0 }),
    dispose() {
      gl.dispose();
    },
  };
}
