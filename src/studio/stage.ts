import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { DRACOLoader, DRACO_GLTF_CONFIG } from 'three/addons/loaders/DRACOLoader.js';
import { SEGMENT_MS } from '../schedule.ts';

/** A product scaled to the turntable, standing on it, with its size for framing. */
type Product = T.Group & { userData: { height: number; width: number } };

function fit(scene: T.Object3D): Product {
  scene.updateWorldMatrix(true, true);
  const box = new T.Box3().setFromObject(scene);
  const size = box.getSize(new T.Vector3());
  const center = box.getCenter(new T.Vector3());
  const span = Math.hypot(size.x, size.z);
  const scale = Math.min(1.96 / size.y, 2.96 / span);
  if (!Number.isFinite(scale) || box.isEmpty()) throw Error('Empty model');
  scene.position.sub(new T.Vector3(center.x, box.min.y, center.z));
  scene.traverse((part) => {
    if ((part as T.Mesh).isMesh) part.castShadow = part.receiveShadow = true;
  });
  const item = new T.Group() as Product;
  item.add(scene);
  item.scale.setScalar(scale);
  item.userData.height = size.y * scale;
  item.userData.width = span * scale;
  return item;
}

// GPU resources are owned by a single loaded product, shared across shots.
function dispose(root: T.Object3D): void {
  const resources = new Set<{ dispose(): void }>();
  root.traverse((part) => {
    const mesh = part as T.Mesh;
    if (mesh.geometry) resources.add(mesh.geometry);
    for (const mat of [mesh.material].flat()) {
      if (!mat) continue;
      resources.add(mat);
      for (const value of Object.values(mat)) if ((value as T.Texture | null)?.isTexture) resources.add(value);
    }
  });
  for (const resource of resources) {
    resource.dispose();
    if (resource instanceof T.Texture) (resource.image as ImageBitmap | null)?.close?.();
  }
}

/** The lit turntable. `glow` takes the channel's color; `contact` is the soft shadow under the product. */
function turntable() {
  const group = new T.Group();
  const satin = new T.MeshStandardMaterial({ color: '#f9efff', roughness: 0.37, metalness: 0.1 });
  const nickel = new T.MeshStandardMaterial({ color: '#ddd9fe', roughness: 0.19, metalness: 0.93 });
  const ink = new T.MeshStandardMaterial({ color: '#251754', roughness: 0.21, metalness: 0.64 });
  const strip = new T.MeshBasicMaterial({ color: '#fffcde' });
  const glow = new T.MeshStandardMaterial({ roughness: 0.24, metalness: 0.22, emissiveIntensity: 0.55 });
  function layer(top: number, bottom: number, from: number, to: number, mat: T.Material) {
    const ring = new T.Mesh(new T.CylinderGeometry(top, bottom, from - to, 160), mat);
    ring.position.y = (from + to) / 2;
    ring.receiveShadow = true;
    group.add(ring);
  }
  layer(1.59, 1.62, 0, -0.026, satin);
  layer(1.62, 1.62, -0.026, -0.06, nickel);
  layer(1.62, 1.62, -0.06, -0.081, strip);
  layer(1.62, 1.62, -0.081, -0.2, glow);
  layer(1.62, 1.6, -0.2, -0.24, nickel);
  layer(1.59, 1.59, -0.24, -0.33, ink);
  layer(1.7, 1.76, -0.33, -0.39, nickel);
  layer(1.76, 1.76, -0.39, -0.42, strip);
  layer(1.76, 1.76, -0.42, -0.53, ink);
  layer(1.76, 1.74, -0.53, -0.56, nickel);
  for (const r of [1.47, 1.5]) {
    const ring = new T.Mesh(new T.TorusGeometry(r, 0.006, 6, 160), nickel);
    ring.rotation.x = Math.PI / 2;
    group.add(ring);
  }
  // Soft contact shadow in addition to the model's own projected shadow.
  const shade = document.createElement('canvas');
  shade.width = shade.height = 128;
  const ctx = shade.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, '#20153eaa');
    grad.addColorStop(1, '#20153e00');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const contact = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({ map: new T.CanvasTexture(shade), depthWrite: false, transparent: true }),
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = 0.004;
  group.add(contact);
  return { group, glow, contact };
}

interface Loaded {
  promise: Promise<Product>;
  mesh?: Product;
}

/** The 3D set: a product turning on a lit turntable, framed so the titles and price have room. */
export class Stage {
  renderer: T.WebGLRenderer;
  camera = new T.OrthographicCamera(-3, 3, 2, -2, 0.1, 40);
  scene = new T.Scene();
  rim = new T.DirectionalLight('#ffd9ff', 3.1);
  glow: T.MeshStandardMaterial;
  contact: T.Mesh;
  loader: GLTFLoader;
  models = new Map<string, Loaded>();
  active: Product | null = null;

  constructor(canvas: HTMLCanvasElement) {
    const renderer = (this.renderer = new T.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    }));
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    const scene = this.scene;
    const room = new RoomEnvironment();
    const pmrem = new T.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(room, 0.035).texture;
    scene.environmentIntensity = 0.87;
    room.dispose();
    pmrem.dispose();
    const key = new T.DirectionalLight('#fff5e5', 2.4);
    key.position.set(-2.4, 6, 4);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -2.2, right: 2.2, top: 2.9, bottom: -1.9, near: 1, far: 14 });
    key.shadow.normalBias = 0.009;
    key.shadow.bias = -0.0003;
    key.shadow.radius = 4;
    const fill = new T.DirectionalLight('#b0d8ff', 1.16);
    fill.position.set(3, 1.6, 2);
    this.rim.position.set(2.4, 3, -3.5);
    const platform = turntable();
    this.glow = platform.glow;
    this.contact = platform.contact;
    scene.add(key, fill, this.rim, platform.group);
    const draco = new DRACOLoader().setDecoderPath(DRACO_GLTF_CONFIG).setWorkerLimit(2);
    this.loader = new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder);
    new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      this.camera.left = (-2 * width) / height;
      this.camera.right = -this.camera.left;
      this.camera.updateProjectionMatrix();
    }).observe(canvas);
  }

  load(url: string): Promise<Product> {
    const known = this.models.get(url);
    if (known) return known.promise;
    const entry: Loaded = {
      promise: this.loader
        .loadAsync(url)
        .then(async ({ scene }) => {
          const mesh = fit(scene);
          await this.renderer.compileAsync(mesh, this.camera, this.scene);
          entry.mesh = mesh;
          // Leave room for the current product, its successor, and channel surfing.
          for (const [key, old] of this.models) {
            if (this.models.size <= 5) break;
            if (!old.mesh || old === entry || old.mesh === this.active) continue;
            this.models.delete(key);
            dispose(old.mesh);
          }
          return mesh;
        })
        .catch((error: unknown) => {
          this.models.delete(url);
          throw error;
        }),
    };
    this.models.set(url, entry);
    return entry.promise;
  }

  show(mesh: Product | null, color?: string): void {
    this.active?.removeFromParent();
    this.active = mesh;
    if (!mesh || !color) return;
    this.glow.color.set(color);
    this.glow.emissive.set(color);
    this.rim.color.set(color).lerp(new T.Color('white'), 0.47);
    this.scene.add(mesh);
    const width = Math.min(mesh.userData.width, 2.8);
    this.contact.scale.set(width, width, 1);
  }

  render(ms: number, reduced: boolean): void {
    if (!this.active) return;
    // Each shot keeps the upper right free for the price and the lower left for the title.
    const s = ms / SEGMENT_MS;
    const h = this.active.userData.height;
    const angle = reduced ? 0.21 : s < 0.34 ? 0.24 - 0.09 * s : s < 0.66 ? 0.115 : 0.33;
    const zoom = reduced
      ? 1
      : s < 0.34
        ? 1 + 0.13 * s
        : s < 0.66
          ? 1.052 + 0.085 * (s - 0.34)
          : 1.05 - 0.13 * (s - 0.66);
    const camera = this.camera;
    camera.zoom = zoom;
    const x = 0.25;
    const y = (0.69 - Math.max(0, 2 - h) * 0.23) / zoom;
    camera.position.set(x, y + 8 * Math.sin(angle), 8 * Math.cos(angle));
    camera.lookAt(x, y, 0);
    camera.updateProjectionMatrix();
    this.active.rotation.y = reduced ? -0.55 : ms * 0.0002618 - 0.6;
    this.renderer.render(this.scene, camera);
  }
}

export type { Product };
